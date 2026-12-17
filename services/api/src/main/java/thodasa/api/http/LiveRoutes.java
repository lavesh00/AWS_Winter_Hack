package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import thodasa.api.engine.*;
import thodasa.api.engine.CookRules.Run;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/**
 * Rasoi Live (Dadi taps a verdict, the cook sees and hears it) and the Cousin Cook-Off (a race the Keeper judges).
 * Verdicts are three fixed phrases, so no free text ever reaches a cook or a voice.
 */
final class LiveRoutes {
    private LiveRoutes() {}

    static void register(Router rt, Ctx c) {
        rt.add("POST", "/runs/{id}/live/verdict", (r, p) -> verdict(c, r, p.get(0)));
        rt.add("GET", "/runs/{id}/live", (r, p) -> feed(c, r, p.get(0)));
        rt.add("POST", "/runs/{id}/live/narration", (r, p) -> narrate(c, r, p.get(0)));
        rt.add("POST", "/cookoffs", (r, p) -> createCookOff(c, r));
        rt.add("GET", "/cookoffs", (r, p) -> listCookOffs(c, r));
        rt.add("GET", "/cookoffs/{id}", (r, p) -> getCookOff(c, r, p.get(0)));
        rt.add("POST", "/cookoffs/{id}/judge", (r, p) -> judge(c, r, p.get(0)));
    }

    // ---- Rasoi Live ----------------------------------------------------------------------------------------

    private static String prefix(String qid, String cook) { return "LIVE#" + qid + "#" + cook + "#"; }

    private static Run runOf(Ctx c, String f, String qid, String sub) {
        var i = c.store.get(Store.family(f), "RUN#" + qid + "#" + sub).orElseThrow(() -> new ApiError(404, "That cook has not started this recipe."));
        return Json.read((String) i.get("doc"), Run.class);
    }

    private static Http.Response verdict(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        if (me.role() != Role.KEEPER) {
            c.commit(List.of(c.audit(me, "LIVE_VERDICT", false, "only the Keeper sends verdicts")));
            throw new ApiError(403, "Only Dadi can send a verdict.");
        }
        JsonNode b = FamilyRoutes.body(r);
        String cook = FamilyRoutes.str(b, "cook", 80);
        Verdicts.Verdict v = Verdicts.find(FamilyRoutes.str(b, "verdict", 30)).orElseThrow(() -> new ApiError(400, "Choose SHABAASH, THODA_AUR_BHUNO or AANCH_KAM_KARO."));
        if (cook.equals(me.sub())) throw new ApiError(400, "Pick the person who is cooking.");
        if (c.memberItem(me.familyId(), cook).isEmpty()) throw new ApiError(404, "That person is not in this family.");
        Run run = runOf(c, me.familyId(), qid, cook);
        if (run.finished) throw new ApiError(409, "That cook has already finished this recipe.");

        long now = Instant.parse(c.now()).toEpochMilli();
        int lastMinute = 0;
        for (Map<String, Object> m : c.store.query(Store.family(me.familyId()), prefix(qid, cook)))
            if (Instant.parse((String) m.get("at")).toEpochMilli() > now - 60_000) lastMinute++;
        if (lastMinute >= Verdicts.PER_MINUTE) throw new ApiError(429, "RATE_LIMITED", "Slow down a little. The cook has just heard several verdicts.");

        String id = c.ids.get().substring(0, 8);
        String at = c.now();
        c.commit(List.of(
            Store.put(Store.family(me.familyId()), prefix(qid, cook) + at + "#" + id,
                Ctx.attrs("id", id, "at", at, "code", v.code(), "by", me.sub(), "ttl", Instant.parse(at).getEpochSecond() + 86_400L)),
            c.audit(me, "LIVE_VERDICT", true, v.code() + " to " + cook)));
        return Router.created(Map.of("id", id, "at", at, "code", v.code(), "hi", v.hi(), "en", v.en()));
    }

    private static Http.Response feed(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        String who = r.query("sub") != null && me.role() == Role.KEEPER ? r.query("sub") : me.sub();
        long since = 0;
        if (r.query("since") != null) {
            try { since = Instant.parse(r.query("since")).toEpochMilli(); } catch (RuntimeException e) { throw new ApiError(400, "since must be a time like 2026-12-16T10:00:00Z."); }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> m : c.store.query(Store.family(me.familyId()), prefix(qid, who))) {
            if (Instant.parse((String) m.get("at")).toEpochMilli() <= since) continue;
            Verdicts.Verdict v = Verdicts.find((String) m.get("code")).orElse(null);
            if (v == null) continue;
            out.add(Ctx.attrs("id", m.get("id"), "at", m.get("at"), "code", v.code(), "hi", v.hi(), "en", v.en(),
                "by", m.get("by"), "byName", c.memberItem(me.familyId(), (String) m.get("by")).map(x -> (String) x.get("name")).orElse("")));
        }
        if (out.size() > 20) out = new ArrayList<>(out.subList(out.size() - 20, out.size()));
        return Router.ok(Map.of("verdicts", out));
    }

    private static Http.Response narrate(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        if (!c.narrator.enabled()) throw new ApiError(503, "UNAVAILABLE", "The Polly voice is switched off for this deployment. The browser voice is used instead.");
        Verdicts.Verdict v = Verdicts.find(FamilyRoutes.str(FamilyRoutes.body(r), "verdict", 30)).orElseThrow(() -> new ApiError(400, "Unknown verdict."));
        Ports.Narrator.Audio a = c.narrator.audio(v.hi(), "hi", 900); // fixed words: cached, never longer than a few characters
        return Router.ok(Map.of("url", a.url(), "expiresInSeconds", 900, "voice", "Amazon Polly, Kajal (neural)", "cached", !a.synthesized()));
    }

    // ---- Cook-Off ------------------------------------------------------------------------------------------

    private static CookOff.State load(Ctx c, String f, String id) {
        var i = c.store.get(Store.family(f), "COOKOFF#" + id).orElseThrow(() -> new ApiError(404, "cook-off not found"));
        return Json.read((String) i.get("doc"), CookOff.State.class);
    }

    private static long version(Ctx c, String f, String id) {
        return c.store.get(Store.family(f), "COOKOFF#" + id).map(m -> ((Number) m.get("v")).longValue()).orElse(0L);
    }

    private static Http.Response createCookOff(Ctx c, Http.Request r) {
        Caller me = c.memberFromHeader(r);
        if (me.role() != Role.KEEPER) {
            c.commit(List.of(c.audit(me, "CREATE_COOKOFF", false, "only the Keeper judges a cook-off")));
            throw new ApiError(403, "Only Dadi can start a cook-off.");
        }
        JsonNode b = FamilyRoutes.body(r);
        String qid = FamilyRoutes.str(b, "questId", 60);
        List<String> entrants = new ArrayList<>();
        if (b.path("entrants").isArray()) for (JsonNode e : b.get("entrants")) entrants.add(e.asText());
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), qid);
        if (!d.quest().path("status").asText().equals("published")) throw new ApiError(409, "Publish the quest before a cook-off.");
        CookOff.State s = CookOff.create("co-" + c.ids.get().substring(0, 8), qid, me.sub(), entrants, c.now());
        for (String sub : entrants) {
            Map<String, Object> m = c.memberItem(me.familyId(), sub).orElseThrow(() -> new ApiError(404, "One of the cooks is not in this family."));
            if (!"LEARNER".equals(m.get("role"))) throw new ApiError(400, "Cooks in a cook-off are learners. The Keeper judges.");
            var run = c.store.get(Store.family(me.familyId()), "RUN#" + qid + "#" + sub);
            if (run.isPresent() && Json.read((String) run.get().get("doc"), Run.class).finished)
                throw new ApiError(409, m.getOrDefault("name", sub) + " already finished this recipe, so a race on it would not be fair.");
        }
        c.commit(List.of(new Upsert(Store.family(me.familyId()), "COOKOFF#" + s.id, Ctx.attrs("doc", Json.write(s), "v", 1L, "at", s.createdAt, "status", s.status), new Absent()),
            c.audit(me, "CREATE_COOKOFF", true, s.id)));
        return Router.created(Map.of("id", s.id, "entrants", s.entrants.size()));
    }

    private static Map<String, Object> view(Ctx c, String f, CookOff.State s) {
        JsonNode q = c.loadQuest(f, s.questId).quest();
        int total = 0;
        for (JsonNode l : q.get("levels")) if (!l.path("status").asText().equals("rejected")) total++;
        long start = Instant.parse(s.createdAt).toEpochMilli();
        List<Map<String, Object>> rows = new ArrayList<>();
        for (String sub : s.entrants) {
            var run = c.store.get(Store.family(f), "RUN#" + s.questId + "#" + sub).map(i -> Json.read((String) i.get("doc"), Run.class)).orElse(new Run());
            rows.add(Ctx.attrs("sub", sub, "name", c.memberItem(f, sub).map(m -> (String) m.get("name")).orElse(""), "levelsDone", (long) run.done.size(), "levelsTotal", (long) total,
                "finished", run.finished, "finishedAt", run.finishedAt == null ? null : Instant.ofEpochMilli(run.finishedAt).toString(),
                "seconds", run.finishedAt == null ? null : (run.finishedAt - start) / 1000));
        }
        rows.sort(Comparator.comparing((Map<String, Object> m) -> m.get("seconds") == null ? Long.MAX_VALUE : ((Number) m.get("seconds")).longValue()));
        int place = 0;
        for (Map<String, Object> m : rows) if (Boolean.TRUE.equals(m.get("finished"))) m.put("place", (long) ++place);
        return Ctx.attrs("id", s.id, "questId", s.questId, "title", q.path("title").asText(), "status", s.status, "createdAt", s.createdAt, "winner", s.winner,
            "stamped", s.stamped, "entrants", rows,
            "note", "The order shows who finished first. Dadi picks the winner by taste.");
    }

    private static Http.Response getCookOff(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        return Router.ok(view(c, me.familyId(), load(c, me.familyId(), id)));
    }

    private static Http.Response listCookOffs(Ctx c, Http.Request r) {
        Caller me = c.memberFromHeader(r);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> m : c.store.query(Store.family(me.familyId()), "COOKOFF#")) {
            CookOff.State s = Json.read((String) m.get("doc"), CookOff.State.class);
            out.add(Ctx.attrs("id", s.id, "questId", s.questId, "status", s.status, "createdAt", s.createdAt, "entrants", (long) s.entrants.size(), "winner", s.winner));
        }
        java.util.Collections.reverse(out);
        return Router.ok(Map.of("cookoffs", out));
    }

    private static Http.Response judge(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        if (me.role() != Role.KEEPER) {
            c.commit(List.of(c.audit(me, "JUDGE_COOKOFF", false, "only the Keeper judges")));
            throw new ApiError(403, "Only Dadi can judge.");
        }
        CookOff.State before = load(c, me.familyId(), id);
        long v = version(c, me.familyId(), id);
        JsonNode b = FamilyRoutes.body(r);
        String winner = FamilyRoutes.str(b, "winner", 80);
        List<String> stamps = new ArrayList<>();
        if (b.path("stamps").isArray()) for (JsonNode e : b.get("stamps")) stamps.add(e.asText());
        List<String> finished = new ArrayList<>();
        for (String sub : before.entrants)
            c.store.get(Store.family(me.familyId()), "RUN#" + before.questId + "#" + sub).ifPresent(i -> { if (Json.read((String) i.get("doc"), Run.class).finished) finished.add(sub); });

        CookOff.State next = CookOff.judge(before, winner, stamps, finished, c.now());
        List<Write> w = new ArrayList<>();
        w.add(new Upsert(Store.family(me.familyId()), "COOKOFF#" + id, Ctx.attrs("doc", Json.write(next), "v", v + 1, "status", next.status), new Version(v)));
        Map<String, String> ids = CookOff.actionIds(next);
        w.add(new GrantXp(me.familyId(), ids.get("win"), winner, CookOff.WIN_XP, "Cook-off win", c.now()));
        for (String s : next.stamped) w.add(new GrantXp(me.familyId(), ids.get("stamp:" + s), s, CookOff.STAMP_XP, "Shabaash stamp", c.now()));
        w.add(c.audit(me, "JUDGE_COOKOFF", true, id + " winner " + winner));
        c.commit(w);
        return Router.ok(view(c, me.familyId(), next));
    }
}
