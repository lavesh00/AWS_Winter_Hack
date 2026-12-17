package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import thodasa.api.engine.*;
import thodasa.api.engine.BossRules.Boss;
import thodasa.api.engine.CookRules.Run;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/** Cook-along runs and the Dadi Approval step. Level timing is measured by the server, never reported by the client. */
final class CookRoutes {
    private CookRoutes() {}

    static void register(Router rt, Ctx c) {
        rt.add("POST", "/runs", (r, p) -> start(c, r));
        rt.add("GET", "/runs/{id}", (r, p) -> get(c, r, p.get(0)));
        rt.add("POST", "/runs/{id}/levels/{n}/start", (r, p) -> startLevel(c, r, p.get(0), p.get(1)));
        rt.add("POST", "/runs/{id}/levels/{n}/complete", (r, p) -> complete(c, r, p.get(0), p.get(1)));
        rt.add("POST", "/runs/{id}/boss/photo", (r, p) -> photo(c, r, p.get(0)));
        rt.add("POST", "/runs/{id}/boss/review", (r, p) -> review(c, r, p.get(0)));
        rt.add("GET", "/runs/{id}/boss", (r, p) -> boss(c, r, p.get(0)));
    }

    private record Loaded(Run run, long v) {}

    private static String runKey(String qid, String sub) { return "RUN#" + qid + "#" + sub; }
    private static String bossKey(String qid, String sub) { return "BOSS#" + qid + "#" + sub; }

    private static Loaded loadRun(Ctx c, String f, String qid, String sub) {
        var i = c.store.get(Store.family(f), runKey(qid, sub)).orElseThrow(() -> new ApiError(404, "Start a cook-along run first."));
        return new Loaded(Json.read((String) i.get("doc"), Run.class), ((Number) i.get("v")).longValue());
    }

    private static Upsert saveRun(String f, String qid, String sub, Run run, Cond cond, long newV) {
        return new Upsert(Store.family(f), runKey(qid, sub), Ctx.attrs("doc", Json.write(run), "v", newV), cond);
    }

    private static Http.Response start(Ctx c, Http.Request r) {
        Caller me = c.memberFromHeader(r);
        String qid = FamilyRoutes.str(FamilyRoutes.body(r), "questId", 60);
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), qid);
        if (!d.quest().path("status").asText().equals("published")) throw new ApiError(409, "Dadi has not published this quest yet.");
        var existing = c.store.get(Store.family(me.familyId()), runKey(qid, me.sub()));
        if (existing.isPresent()) return Router.ok(Json.read((String) existing.get().get("doc"), Run.class));
        Run run = new Run();
        c.commit(List.of(saveRun(me.familyId(), qid, me.sub(), run, new Absent(), 1)));
        return Router.created(run);
    }

    private static Http.Response get(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        return Router.ok(loadRun(c, me.familyId(), qid, me.sub()).run());
    }

    private static int level(String n) {
        try { return Integer.parseInt(n); } catch (NumberFormatException e) { throw new ApiError(400, "Step number must be a number."); }
    }

    private static Http.Response startLevel(Ctx c, Http.Request r, String qid, String n) {
        Caller me = c.memberFromHeader(r);
        Loaded l = loadRun(c, me.familyId(), qid, me.sub());
        int lv = level(n);
        boolean exists = false;
        for (JsonNode L : c.loadQuest(me.familyId(), qid).quest().get("levels")) if (L.get("n").asInt() == lv && !L.path("status").asText().equals("rejected")) exists = true;
        if (!exists) throw new ApiError(404, "No such step.");
        if (l.run().startedAt.containsKey(lv)) return Router.ok(l.run()); // idempotent: the first start time stands
        Run run = Json.copy(l.run(), Run.class);
        run.startedAt.put(lv, Instant.parse(c.now()).toEpochMilli());
        c.commit(List.of(saveRun(me.familyId(), qid, me.sub(), run, new Version(l.v()), l.v() + 1)));
        return Router.ok(run);
    }

    private static Http.Response complete(Ctx c, Http.Request r, String qid, String n) {
        Caller me = c.memberFromHeader(r);
        int lv = level(n);
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), qid);
        Loaded l = loadRun(c, me.familyId(), qid, me.sub());
        Long started = l.run().startedAt.get(lv);
        if (started == null) throw new ApiError(409, "Start this step first so the timer can run.");
        double elapsed = (Instant.parse(c.now()).toEpochMilli() - started) / 1000.0; // the server's clock, not the client's claim

        Ledger ledger = new Ledger();
        List<String> seeded = List.of(Rules.ActionId.level(qid, lv, l.run().n, me.sub()), Rules.ActionId.finish(qid, l.run().n, me.sub()));
        for (String id : seeded) if (c.granted(id)) ledger.grants.put(id, new Ledger.Grant(id, me.sub(), 0, "earlier", c.now()));
        CookRules.Outcome out = CookRules.complete(d.quest(), l.run(), ledger, qid, me.sub(), lv, elapsed, c.now());

        List<Write> w = new ArrayList<>();
        w.add(saveRun(me.familyId(), qid, me.sub(), out.run(), new Version(l.v()), l.v() + 1));
        for (Ledger.Grant g : ledger.grants.values()) if (g.amount() > 0) w.add(new GrantXp(me.familyId(), g.actionId(), g.sub(), g.amount(), g.reason(), g.at()));
        // Cooking today (India time) feeds the streak. One item per person per day, so repeats change nothing.
        w.add(Store.put(Store.family(me.familyId()), "DAY#" + me.sub() + "#" + Streaks.istDay(c.now()), Ctx.attrs("at", c.now())));
        c.commit(w);
        countBadges(c, me, d, qid, lv, out.run().finished);
        return Router.ok(Map.of("xpGranted", out.granted(), "run", out.run()));
    }

    /** Badge counters for this step. Best effort and cosmetic: see Tally. */
    private static void countBadges(Ctx c, Caller me, Ctx.QuestDoc d, String qid, int lv, boolean finished) {
        Map<String, String> ev = new java.util.LinkedHashMap<>();
        String step = qid + "#" + lv;
        ev.put("levels", step);
        int hour = Streaks.istHour(c.now());
        if (hour < 4) ev.put("midnight", step);
        else if (hour < 8) ev.put("early", step);
        // Rasoi Live Duo: Dadi guided this cook, and the cook kept going afterwards.
        java.util.Set<String> guides = new java.util.LinkedHashSet<>();
        for (Map<String, Object> m : c.store.query(Store.family(me.familyId()), "LIVE#" + qid + "#" + me.sub() + "#")) guides.add((String) m.get("by"));
        if (!guides.isEmpty()) {
            ev.put("duo", qid);
            for (String g : guides) Tally.bump(c, me.familyId(), g, "duo", qid + "#" + me.sub());
        }
        if (finished) {
            String title = (d.quest().path("title").asText() + " " + d.quest().path("titleHi").asText()).toLowerCase();
            if (title.contains("halwa") || title.contains("हलवा")) ev.put("halwa", qid);
            Object pack = d.item().get("pack");
            if (pack instanceof String id && !id.isEmpty()) {
                Festival.find(id).ifPresent(p -> { if (Festival.active(p, Streaks.istDay(c.now()))) ev.put(p.badgeKey(), qid); });
            }
            String mediaId = qid.startsWith("q-") ? qid.substring(2) : qid;
            c.store.get(Store.family(me.familyId()), "MEDIA#" + mediaId).ifPresent(m -> {
                MediaRules.Media media = Json.read((String) m.get("doc"), MediaRules.Media.class);
                if (media.addedBy != null && !media.addedBy.equals(me.sub())) ev.put("saathi", qid);
            });
        }
        Tally.bump(c, me.familyId(), me.sub(), ev);
    }

    // ---- Dadi Approval -------------------------------------------------------------------------------------

    private static Boss loadBoss(Ctx c, String f, String qid, String sub) {
        return c.store.get(Store.family(f), bossKey(qid, sub)).map(i -> Json.read((String) i.get("doc"), Boss.class)).orElseGet(Boss::new);
    }

    private static Upsert saveBoss(String f, String qid, String sub, Boss b) {
        return Store.put(Store.family(f), bossKey(qid, sub), Ctx.attrs("doc", Json.write(b), "best", (long) b.best));
    }

    private static Http.Response photo(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        Loaded l = loadRun(c, me.familyId(), qid, me.sub());
        JsonNode b = FamilyRoutes.body(r);
        Boss next = BossRules.submitPhoto(loadBoss(c, me.familyId(), qid, me.sub()), l.run().finished, FamilyRoutes.str(b, "name", 120),
            FamilyRoutes.str(b, "mime", 30), b.path("sizeBytes").asLong(0), c.now());
        String key = "boss/" + me.familyId() + "/" + qid + "/" + me.sub() + ".jpg";
        c.commit(List.of(saveBoss(me.familyId(), qid, me.sub(), next), c.audit(me, "BOSS_PHOTO", true, qid)));
        return Router.ok(Map.of("url", c.uploads.presignPut(key, FamilyRoutes.str(b, "mime", 30), b.path("sizeBytes").asLong(0), MediaRoutes.PUT_SECONDS),
            "method", "PUT", "key", key));
    }

    /** Only the Keeper scores the photo. XP is the improvement over the cook's best, granted once. No model awards a star. */
    private static Http.Response review(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        JsonNode b = FamilyRoutes.body(r);
        String cook = FamilyRoutes.str(b, "sub", 80);
        int stars = b.path("stars").asInt(-1);
        Boss before = loadBoss(c, me.familyId(), qid, cook);
        Boss next;
        try { next = BossRules.review(before, me.role(), me.sub(), stars, c.now()); }
        catch (ApiError e) {
            if (e.status == 403) c.commit(List.of(c.audit(me, "BOSS_REVIEW", false, e.getMessage())));
            throw e;
        }
        int grant = next.reviews.get(next.reviews.size() - 1).grant();
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), qid);
        int lastLevel = d.quest().get("levels").size();
        Run run = loadRun(c, me.familyId(), qid, cook).run();
        List<Write> w = new ArrayList<>();
        w.add(saveBoss(me.familyId(), qid, cook, next));
        String action = Rules.ActionId.boss(qid, lastLevel, run.n, stars, cook);
        if (grant > 0 && !c.granted(action)) w.add(new GrantXp(me.familyId(), action, cook, grant, "Dadi Approval", c.now()));
        w.add(c.audit(me, "BOSS_REVIEW", true, qid + " " + stars + " stars"));
        c.commit(w);
        Map<String, String> ev = new java.util.LinkedHashMap<>();
        if (stars == 3) ev.put("boss3", qid);
        if (next.reviews.size() == 1 && stars >= 2) ev.put("perfect", qid); // passed on the first photo
        if (!ev.isEmpty()) Tally.bump(c, me.familyId(), cook, ev);
        return Router.ok(Map.of("stars", stars, "xpGranted", grant, "best", next.best));
    }

    private static Http.Response boss(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        String who = r.query("sub") != null && me.role() == Role.KEEPER ? r.query("sub") : me.sub();
        Boss b = loadBoss(c, me.familyId(), qid, who);
        Map<String, Object> out = Ctx.attrs("best", (long) b.best, "pending", b.pending, "reviews", b.reviews);
        if (b.pending != null && me.role() == Role.KEEPER)
            out.put("photoUrl", c.uploads.presignGet("boss/" + me.familyId() + "/" + qid + "/" + who + ".jpg", 900));
        return Router.ok(out);
    }
}
