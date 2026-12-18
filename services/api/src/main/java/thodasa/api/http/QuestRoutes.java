package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.UnaryOperator;
import thodasa.api.engine.*;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/** Reading quests, the Keeper's edits and the publish gate. Every edit is Keeper-only, audited, and refused once published. */
final class QuestRoutes {
    private QuestRoutes() {}

    static void register(Router rt, Ctx c) {
        rt.add("GET", "/quests", (r, p) -> list(c, r));
        rt.add("GET", "/quests/{id}", (r, p) -> get(c, r, p.get(0)));
        rt.add("DELETE", "/quests/{id}", (r, p) -> delete(c, r, p.get(0)));
        rt.add("GET", "/quests/{id}/playback", (r, p) -> playback(c, r, p.get(0)));
        rt.add("PATCH", "/quests/{id}/levels/{n}", (r, p) -> editLevel(c, r, p.get(0), p.get(1)));
        rt.add("POST", "/quests/{id}/andaaz/{aid}/seal", (r, p) -> seal(c, r, p.get(0), p.get(1)));
        rt.add("POST", "/quests/{id}/andaaz/{aid}/verify", (r, p) -> verify(c, r, p.get(0), p.get(1)));
        rt.add("POST", "/quests/{id}/verify-all", (r, p) -> verifyAll(c, r, p.get(0)));
        rt.add("GET", "/quests/{id}/estimates", (r, p) -> estimates(c, r, p.get(0)));
        rt.add("POST", "/quests/{id}/andaaz", (r, p) -> manual(c, r, p.get(0)));
        rt.add("POST", "/quests/{id}/candidates/{cid}/promote", (r, p) -> promote(c, r, p.get(0), p.get(1)));
        rt.add("POST", "/quests/{id}/candidates/{cid}/dismiss", (r, p) -> dismiss(c, r, p.get(0), p.get(1)));
        rt.add("POST", "/quests/{id}/choices", (r, p) -> choice(c, r, p.get(0)));
        rt.add("POST", "/quests/{id}/publish", (r, p) -> publish(c, r, p.get(0)));
        rt.add("GET", "/telemetry/{id}", (r, p) -> telemetry(c, r, p.get(0)));
    }

    private static Http.Response list(Ctx c, Http.Request r) {
        Caller me = c.memberFromHeader(r);
        List<Map<String, Object>> out = new ArrayList<>();
        // When each recipe's clip was added, so people can tell recipes apart by name and time instead of by an id.
        Map<String, String> addedAt = new HashMap<>();
        for (Map<String, Object> m : c.store.query(Store.family(me.familyId()), "MEDIA#")) {
            if (m.get("doc") instanceof String d) addedAt.put(((String) m.get("SK")).substring("MEDIA#".length()), Ctx.parse(d).path("addedAt").asText(null));
        }
        for (Map<String, Object> item : c.store.query(Store.family(me.familyId()), "QUEST#")) {
            String id = ((String) item.get("SK")).substring("QUEST#".length());
            // The working copy has the title once Dadi has edited; before that the pipeline stored it on the record itself.
            String title = item.get("title") instanceof String t0 ? t0 : null;
            if (item.get("doc") instanceof String d) title = Ctx.parse(d).path("title").asText(title);
            boolean auto = item.get("doc") instanceof String d2 && Ctx.parse(d2).path("autoPublished").asBoolean(false);
            out.add(Ctx.attrs("questId", id, "title", title, "addedAt", addedAt.get(id.startsWith("q-") ? id.substring(2) : id), "autoPublished", auto, "status", item.get("status"), "visualSource", item.get("visualSource"), "revision", item.get("revision"), "roomCode", item.get("roomCode")));
        }
        return Router.ok(Map.of("quests", out));
    }

    /** What a Learner may see: amounts stay hidden until the quest is published, so no sealed answer leaks before its reveal. */
    static JsonNode redactForLearner(JsonNode quest) {
        if (quest.path("status").asText().equals("published")) return quest;
        ObjectNode q = QuestRules.copy(quest);
        for (JsonNode a : q.get("andaaz")) {
            ObjectNode o = (ObjectNode) a;
            o.putNull("keeperSealed");
            o.putNull("aiGuess");
            o.put("status", "needs_seal");
        }
        return q;
    }

    private static Http.Response get(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        var item = c.store.get(Store.family(me.familyId()), "QUEST#" + id);
        if (item.isEmpty()) {
            // The pipeline writes the quest at the end. A clip that is uploaded but not finished is "processing", not "missing".
            String mediaId = id.startsWith("q-") ? id.substring(2) : id;
            boolean processing = c.store.get(Store.family(me.familyId()), "MEDIA#" + mediaId)
                .map(m -> "uploaded".equals(m.get("status"))).orElse(false);
            if (processing) return Router.ok(Map.of("questId", id, "status", "PROCESSING"));
            throw new ApiError(404, "quest not found");
        }
        Ctx.QuestDoc d;
        try { d = c.loadQuest(me.familyId(), id); }
        catch (ApiError e) { if (e.status == 409) return Router.ok(Map.of("questId", id, "status", item.get().getOrDefault("status", "PROCESSING"), "manualPath", "/manual")); throw e; }
        JsonNode out = me.role() == Role.LEARNER ? redactForLearner(d.quest()) : d.quest();
        return Router.ok(out);
    }

    private static Http.Response delete(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        Ctx.require(me, Role.KEEPER, Role.FAMILY_ADMIN);
        if (c.store.get(Store.family(me.familyId()), "QUEST#" + id).isEmpty()) throw new ApiError(404, "quest not found");
        String mediaId = id.startsWith("q-") ? id.substring(2) : id;
        List<Write> w = new ArrayList<>();
        w.add(new Store.Delete(Store.family(me.familyId()), "QUEST#" + id));
        c.store.get(Store.family(me.familyId()), "MEDIA#" + mediaId).ifPresent(m -> {
            MediaRules.Media media = Json.read((String) m.get("doc"), MediaRules.Media.class);
            MediaRules.remove(media, c.now());
            w.add(Store.put(Store.family(me.familyId()), "MEDIA#" + mediaId, Ctx.attrs("doc", Json.write(media), "status", media.status)));
            if (media.s3Key != null) c.uploads.delete(media.s3Key);
        });
        w.add(c.audit(me, "DELETE_QUEST", true, id));
        c.commit(w);
        return Router.noContent();
    }

    private static Http.Response playback(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        String mediaId = id.startsWith("q-") ? id.substring(2) : id;
        var m = c.store.get(Store.family(me.familyId()), "MEDIA#" + mediaId).orElseThrow(() -> new ApiError(404, "clip not found"));
        MediaRules.Media media = Json.read((String) m.get("doc"), MediaRules.Media.class);
        if (!"uploaded".equals(media.status) || MediaRules.expired(media, c.now())) throw new ApiError(404, "clip not found");
        return Router.ok(Map.of("url", c.uploads.presignGet(media.s3Key, 900), "expiresInSeconds", 900));
    }

    // ---- keeper edits -------------------------------------------------------------------------------------

    private static Caller keeper(Ctx c, Http.Request r, String command) {
        Caller me = c.memberFromHeader(r);
        if (me.role() != Role.KEEPER) {
            c.commit(List.of(c.audit(me, command, false, me.role() + " may not " + command)));
            throw new ApiError(403, "Only the Keeper can do this.");
        }
        return me;
    }

    private static Http.Response edit(Ctx c, Http.Request r, String id, String command, String reason, UnaryOperator<JsonNode> fn) {
        Caller me = keeper(c, r, command);
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), id);
        ObjectNode next = (ObjectNode) fn.apply(d.quest());
        c.commit(List.of(c.saveQuest(me.familyId(), id, d, next), c.audit(me, command, true, reason)));
        return Router.ok(next);
    }

    private static Http.Response editLevel(Ctx c, Http.Request r, String id, String n) {
        JsonNode b = FamilyRoutes.body(r);
        int level;
        try { level = Integer.parseInt(n); } catch (NumberFormatException e) { throw new ApiError(400, "Step number must be a number."); }
        QuestRules.LevelPatch patch = new QuestRules.LevelPatch(
            b.hasNonNull("title") ? b.get("title").asText() : null, b.hasNonNull("instruction") ? b.get("instruction").asText() : null,
            b.hasNonNull("ingredient") ? b.get("ingredient").asText() : null, b.hasNonNull("confirmClip") ? b.get("confirmClip").asBoolean() : null,
            b.hasNonNull("rejected") ? b.get("rejected").asBoolean() : null);
        return edit(c, r, id, "EDIT_LEVEL", "step " + level, q -> QuestRules.editLevel(q, level, patch));
    }

    private static Http.Response seal(Ctx c, Http.Request r, String id, String aid) {
        String rung = FamilyRoutes.str(FamilyRoutes.body(r), "rungId", 20);
        String sub = c.claims(r).sub();
        return edit(c, r, id, "SEAL_AMOUNT", aid + " -> " + rung, q -> QuestRules.seal(q, aid, rung.isEmpty() ? null : rung, sub, c.now()));
    }

    /** Dadi checks an AI estimate: no rungId = "yes, that is right"; a rungId = "no, it is this". Works on a published quest. */
    private static Http.Response verify(Ctx c, Http.Request r, String id, String aid) {
        Caller me = keeper(c, r, "VERIFY_AMOUNT");
        String rung = FamilyRoutes.str(FamilyRoutes.body(r), "rungId", 20);
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), id);
        JsonNode a = null;
        for (JsonNode x : d.quest().get("andaaz")) if (x.get("id").asText().equals(aid)) a = x;
        if (a == null) throw new ApiError(404, "unknown amount");
        if (!a.path("status").asText().equals("ai_estimated")) throw new ApiError(409, "That amount is not waiting for a check.");
        ObjectNode next = QuestRules.seal(d.quest(), aid, rung.isEmpty() ? null : rung, me.sub(), c.now());
        return saveVerified(c, me, id, d, next, "VERIFY_AMOUNT", aid + (rung.isEmpty() ? " confirmed" : " corrected to " + rung));
    }

    private static Http.Response verifyAll(Ctx c, Http.Request r, String id) {
        Caller me = keeper(c, r, "VERIFY_ALL");
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), id);
        ObjectNode next = QuestRules.confirmAll(d.quest(), me.sub(), c.now());
        return saveVerified(c, me, id, d, next, "VERIFY_ALL", "every remaining AI estimate confirmed");
    }

    private static Http.Response saveVerified(Ctx c, Caller me, String id, Ctx.QuestDoc d, ObjectNode next, String command, String reason) {
        List<Write> w = new ArrayList<>();
        w.add(c.saveQuest(me.familyId(), id, d, next));
        String action = Rules.ActionId.createQuest(id);
        int xp = 0;
        // An uploaded quest is published by the pipeline, so nobody pressed Publish. Dadi's first check is what makes it a family quest.
        boolean done = QuestRules.agreement(next).estimated() > 0 && QuestRules.agreement(next).verified() > 0;
        if (done && !c.granted(action)) { w.add(new GrantXp(me.familyId(), action, me.sub(), Rules.CREATE_FAMILY_QUEST, "Verified a family quest", c.now())); xp = Rules.CREATE_FAMILY_QUEST; }
        w.add(c.audit(me, command, true, reason));
        c.commit(w);
        if (xp > 0) Tally.bump(c, me.familyId(), me.sub(), "saved", id);
        return Router.ok(Map.of("quest", next, "agreement", QuestRules.agreement(next), "xpGranted", xp));
    }

    /** How the AI's amounts and Dadi's answers compare: the honest accuracy of the estimator on this family's own recipe. */
    private static Http.Response estimates(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        JsonNode q = c.loadQuest(me.familyId(), id).quest();
        if (me.role() == Role.LEARNER && !q.path("status").asText().equals("published")) throw new ApiError(404, "quest not found");
        List<Map<String, Object>> items = new ArrayList<>();
        for (JsonNode a : q.get("andaaz")) {
            if (!a.hasNonNull("aiGuess")) continue;
            JsonNode rung = null, dadi = QuestRules.sealedRung(a);
            for (JsonNode x : a.get("ladder")) if (x.get("id").asText().equals(a.get("aiGuess").path("rungId").asText())) rung = x;
            items.add(Ctx.attrs("andaazId", a.get("id").asText(), "phrase", a.path("spokenPhrase").asText(), "ingredient", a.path("ingredient").asText(null),
                "ai", rung == null ? null : rung.get("label").asText(), "confidence", a.get("aiGuess").path("confidence").asText(), "source", a.get("aiGuess").path("source").asText(),
                "basis", a.get("aiGuess").get("basis"), "dadi", dadi == null ? null : dadi.get("label").asText(),
                "via", a.hasNonNull("keeperSealed") ? a.get("keeperSealed").path("via").asText(null) : null, "status", a.path("status").asText()));
        }
        return Router.ok(Map.of("questId", id, "autoPublished", q.path("autoPublished").asBoolean(false), "agreement", QuestRules.agreement(q), "items", items));
    }

    private static Http.Response manual(Ctx c, Http.Request r, String id) {
        JsonNode b = FamilyRoutes.body(r);
        String phrase = FamilyRoutes.str(b, "phrase", 80);
        int level = b.path("levelN").asInt(-1);
        String kind = FamilyRoutes.str(b, "ladderKind", 20);
        String ingredient = FamilyRoutes.str(b, "ingredient", 40);
        return edit(c, r, id, "ADD_AMOUNT_BY_HAND", "\"" + phrase + "\" added to step " + level, q -> QuestRules.addManualAmount(q, phrase, level, kind, ingredient.isEmpty() ? null : ingredient));
    }

    private static Http.Response promote(Ctx c, Http.Request r, String id, String cid) {
        JsonNode b = FamilyRoutes.body(r);
        String kind = FamilyRoutes.str(b, "ladderKind", 20);
        String ingredient = FamilyRoutes.str(b, "ingredient", 40);
        return edit(c, r, id, "ADD_SUGGESTED_AMOUNT", "suggestion " + cid + " added", q -> QuestRules.promoteCandidate(q, cid, kind, ingredient.isEmpty() ? null : ingredient));
    }

    private static Http.Response dismiss(Ctx c, Http.Request r, String id, String cid) {
        return edit(c, r, id, "DISMISS_SUGGESTION", "suggestion " + cid + " dismissed", q -> QuestRules.dismissCandidate(q, cid));
    }

    /** A new choice goes into the quest AND the open room together, or into neither. */
    private static Http.Response choice(Ctx c, Http.Request r, String id) {
        Caller me = keeper(c, r, "ADD_CHOICE");
        JsonNode b = FamilyRoutes.body(r);
        if (!b.hasNonNull("value") || !b.get("value").isNumber()) throw new ApiError(400, "Send value as a number.");
        String aid = FamilyRoutes.str(b, "andaazId", 20);
        double value = b.get("value").asDouble();
        String unit = FamilyRoutes.str(b, "unit", 10);
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), id);

        Room.State room = null;
        long roomV = 0;
        String code = d.item().get("roomCode") instanceof String s ? s : null;
        if (code != null) {
            var ri = c.store.get("ROOM#" + code, "STATE");
            if (ri.isPresent()) { room = Json.read((String) ri.get().get("doc"), Room.State.class); roomV = ((Number) ri.get().get("v")).longValue(); }
        }
        Choices.Result res = Choices.add(d.quest(), room, aid, value, unit, FamilyRoutes.katoriL(c, me.familyId()));
        List<Write> w = new ArrayList<>();
        w.add(c.saveQuest(me.familyId(), id, d, res.quest()));
        if (room != null) w.add(new Upsert("ROOM#" + code, "STATE", Ctx.attrs("doc", Json.write(res.room()), "v", res.room().version), new Version(roomV)));
        w.add(c.audit(me, "ADD_CHOICE", true, res.rung().label + " added to " + aid));
        c.commit(w);
        return Router.ok(Map.of("quest", res.quest(), "rung", res.rung()));
    }

    private static Http.Response publish(Ctx c, Http.Request r, String id) {
        Caller me = keeper(c, r, "PUBLISH");
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), id);
        ObjectNode pub = QuestRules.publish(d.quest()); // 409 with every reason when the gate is closed
        List<Write> w = new ArrayList<>();
        w.add(c.saveQuest(me.familyId(), id, d, pub));
        String action = Rules.ActionId.createQuest(id);
        int xp = 0;
        if (!c.granted(action)) { w.add(new GrantXp(me.familyId(), action, me.sub(), Rules.CREATE_FAMILY_QUEST, "Created family quest", c.now())); xp = Rules.CREATE_FAMILY_QUEST; }
        w.add(c.audit(me, "PUBLISH", true, id));
        c.commit(w);
        Tally.bump(c, me.familyId(), me.sub(), "saved", id);
        return Router.ok(Map.of("quest", pub, "xpGranted", xp));
    }

    private static Http.Response telemetry(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        var item = c.store.get(Store.family(me.familyId()), "QUEST#" + id).orElseThrow(() -> new ApiError(404, "quest not found"));
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("questId", id);
        out.put("executionArn", item.get("executionArn"));
        out.put("visualSource", item.get("visualSource"));
        out.put("status", item.get("status"));
        if (item.get("doc") instanceof String d) {
            JsonNode q = Ctx.parse(d);
            out.put("provenance", q.get("provenance"));
            out.put("warnings", q.get("warnings"));
            out.put("revision", q.get("revision"));
        }
        List<Map<String, Object>> rows = new ArrayList<>();
        List<Map<String, Object>> audit = c.store.query(Store.family(me.familyId()), "AUDIT#");
        for (int i = Math.max(0, audit.size() - 25); i < audit.size(); i++) {
            Map<String, Object> a = audit.get(i);
            rows.add(Ctx.attrs("at", a.get("at"), "role", a.get("role"), "command", a.get("command"), "allowed", a.get("allowed"), "reason", a.get("reason")));
        }
        out.put("authorizationLog", rows);
        return Router.ok(out);
    }
}
