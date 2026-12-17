package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import thodasa.api.engine.*;
import thodasa.api.engine.Room.*;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/** Thoda Sa? rooms. The server is the only place a sealed answer exists before the reveal. */
final class RoomRoutes {
    private RoomRoutes() {}

    static void register(Router rt, Ctx c) {
        rt.add("POST", "/rooms", (r, p) -> create(c, r));
        rt.add("POST", "/rooms/{code}/join", (r, p) -> view(c, r, p.get(0), false));
        rt.add("GET", "/rooms/{code}", (r, p) -> view(c, r, p.get(0), true));
        rt.add("POST", "/rooms/{code}/commands", (r, p) -> command(c, r, p.get(0)));
    }

    private record Loaded(State state, long v) {}

    private static Loaded load(Ctx c, String code) {
        var item = c.store.get("ROOM#" + code.toUpperCase(), "STATE").orElseThrow(() -> new ApiError(404, "room not found"));
        return new Loaded(Json.read((String) item.get("doc"), State.class), ((Number) item.get("v")).longValue());
    }

    private static Http.Response create(Ctx c, Http.Request r) {
        Caller me = c.memberFromHeader(r);
        Ctx.require(me, Role.KEEPER, Role.FAMILY_ADMIN);
        String qid = FamilyRoutes.str(FamilyRoutes.body(r), "questId", 60);
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), qid);
        List<RoundDef> rounds = new ArrayList<>();
        for (JsonNode a : d.quest().get("andaaz")) {
            // An amount that is still an AI estimate is a fair round: the family guesses, Dadi's sealed answer is what gets checked.
            String st = a.path("status").asText();
            if (!st.equals("needs_seal") && !st.equals("ai_estimated")) continue;
            rounds.add(new RoundDef(a.get("id").asText(), a.get("spokenPhrase").asText(),
                Json.M.convertValue(a.get("ladder"), Json.M.getTypeFactory().constructCollectionType(List.class, Rung.class))));
        }
        if (rounds.isEmpty()) throw new ApiError(409, "Every amount is already sealed. There is nothing to guess.");

        for (int attempt = 0; attempt < 5; attempt++) {
            String code = FamilyRoutes.code(c.ids.get());
            State s = Room.newRoom(code, me.familyId(), rounds);
            try {
                c.store.transact(List.of(
                    new Upsert("ROOM#" + code, "STATE", Ctx.attrs("doc", Json.write(s), "v", s.version, "familyId", me.familyId(), "questId", qid), new Absent()),
                    Store.put(Store.family(me.familyId()), "QUEST#" + qid, Ctx.attrs("roomCode", code)),
                    c.audit(me, "CREATE_ROOM", true, code)));
                Tally.bump(c, me.familyId(), me.sub(), "hosted", code);
                return Router.created(Map.of("code", code, "rounds", rounds.size()));
            } catch (ConflictException e) { /* code collision: try another */ }
        }
        throw new ApiError(503, "Could not allocate a room code. Try again.");
    }

    private static Http.Response view(Ctx c, Http.Request r, String code, boolean etag) {
        Loaded l = load(c, code);
        Caller me = c.member(r, l.state().familyId); // another family's room is a 404
        PublicView v = Room.publicView(l.state(), me.sub());
        String tag = "\"" + l.state().version + "-" + Integer.toHexString(me.sub().hashCode()) + "\"";
        if (etag && tag.equals(r.header("if-none-match"))) return new Http.Response(304, "", Map.of("etag", tag));
        Http.Response out = Router.ok(v);
        return new Http.Response(out.status(), out.body(), Map.of("content-type", "application/json", "etag", tag));
    }

    private static CommandType type(String t) {
        try { return CommandType.valueOf(t); } catch (RuntimeException e) { throw new ApiError(400, "Unknown command. Use OPEN_ROUND, SUBMIT_GUESS, SEAL, REVEAL or COMPLETE."); }
    }

    /** 40 grants (80 items) plus the room, the quest and the audit row stay under DynamoDB's 100. */
    static final int INLINE_GRANTS = 40, CHUNK_GRANTS = 45;

    private static Http.Response command(Ctx c, Http.Request r, String code) {
        String key = r.header("idempotency-key");
        if (key == null || key.length() < 8) throw new ApiError(400, "Send an Idempotency-Key header of at least 8 characters.");
        Loaded l = load(c, code);
        Caller me = c.member(r, l.state().familyId);
        JsonNode b = FamilyRoutes.body(r);
        Command cmd = new Command(type(FamilyRoutes.str(b, "type", 20)), b.hasNonNull("rungId") ? b.get("rungId").asText() : null, b.path("double").asBoolean(false));
        Envelope env = new Envelope(me.sub() + ":" + key, me.actor(), cmd, c.now());

        Applied applied;
        try { applied = Room.apply(l.state(), env); }
        catch (ApiError e) {
            if (e.status == 403) c.commit(List.of(c.audit(me, cmd.type().name(), false, e.getMessage()))); // denied attempts are audited too
            throw e;
        }
        if (applied.replay()) return Router.ok(Room.publicView(applied.state(), me.sub()));

        State next = applied.state();
        List<Write> w = new ArrayList<>();
        w.add(new Upsert("ROOM#" + next.code, "STATE", Ctx.attrs("doc", Json.write(next), "v", next.version), new Version(l.v())));
        // New grants from this command. After a round is revealed, OPEN_ROUND and COMPLETE also look for any grant an earlier,
        // interrupted reveal did not finish writing (every grant is idempotent, so settling twice pays once).
        boolean settle = cmd.type() == CommandType.OPEN_ROUND || cmd.type() == CommandType.COMPLETE;
        List<GrantXp> grants = new ArrayList<>();
        for (Ledger.Grant g : next.ledger.grants.values()) {
            if (!settle && l.state().ledger.grants.containsKey(g.actionId())) continue;
            if (c.granted(g.actionId())) continue;
            grants.add(new GrantXp(me.familyId(), g.actionId(), g.sub(), g.amount(), g.reason(), g.at()));
        }
        // One transaction holds at most 100 items and a grant is two of them, so a big room's payout is split: the first part rides
        // with the state change, the rest follows in chunks.
        int inline = Math.min(grants.size(), INLINE_GRANTS);
        w.addAll(grants.subList(0, inline));
        List<GrantXp> rest = grants.subList(inline, grants.size());
        if (cmd.type() == CommandType.REVEAL) {
            // The revealed amount becomes the quest's sealed amount: "the sealed amounts become the recipe".
            int i = next.roundIndex;
            Sealed sealed = next.sealed.get(i);
            String qid = (String) c.store.get("ROOM#" + next.code, "STATE").map(m -> m.get("questId")).orElse(null);
            if (qid != null) {
                Ctx.QuestDoc d = c.loadQuest(me.familyId(), qid);
                if (QuestRules.sealable(d.quest(), next.rounds.get(i).andaazId)) {
                    ObjectNode q = QuestRules.seal(d.quest(), next.rounds.get(i).andaazId, sealed.rungId(), sealed.by(), sealed.at());
                    w.add(c.saveQuest(me.familyId(), qid, d, q));
                }
            }
        }
        w.add(c.audit(me, cmd.type().name(), true, next.audit.get(next.audit.size() - 1).reason()));
        c.commit(w);
        for (int i = 0; i < rest.size(); i += CHUNK_GRANTS) {
            List<Write> chunk = new ArrayList<>();
            for (GrantXp g : rest.subList(i, Math.min(rest.size(), i + CHUNK_GRANTS))) if (!c.granted(g.actionId())) chunk.add(g);
            if (!chunk.isEmpty()) c.commit(chunk);
        }
        if (cmd.type() == CommandType.REVEAL) {
            // An exact guess paid 100 (or 200 doubled). Count each once per round for the Andaaz Sniper badge.
            String stem = "ROOM#" + next.code + "#ROUND#" + next.roundIndex + "#GUESS#";
            for (Ledger.Grant g : next.ledger.grants.values())
                if (g.actionId().startsWith(stem) && g.amount() >= 100) Tally.bump(c, me.familyId(), g.sub(), "exact", g.actionId());
        }
        return Router.ok(Room.publicView(next, me.sub()));
    }
}
