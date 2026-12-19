package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import thodasa.api.engine.*;
import thodasa.api.engine.CookRules.Run;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.Absent;
import thodasa.api.store.Store.ConflictException;
import thodasa.api.store.Store.Upsert;

/** Streak and nudge, badges and the Sardi Pass, festival packs, and the family digest. */
final class ProgressRoutes {
    private ProgressRoutes() {}

    /** "Jan", not "1": 10/1 reads as October 1st to half the family and January 10th to the rest. */
    private static String monthName(int month) {
        return java.time.Month.of(month).getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.ENGLISH);
    }

    static void register(Router rt, Ctx c) {
        rt.add("GET", "/families/{f}/me/streak", (r, p) -> streak(c, r, p.get(0)));
        rt.add("GET", "/families/{f}/me/badges", (r, p) -> badges(c, r, p.get(0)));
        rt.add("GET", "/festival", (r, p) -> festival(c, r));
        rt.add("PUT", "/quests/{id}/pack", (r, p) -> pack(c, r, p.get(0)));
        rt.add("GET", "/families/{f}/digest", (r, p) -> digest(c, r, p.get(0)));
        rt.add("POST", "/families/{f}/digest/send", (r, p) -> send(c, r, p.get(0)));
    }

    static Set<LocalDate> cookedDays(Ctx c, String f, String sub) {
        Set<LocalDate> days = new HashSet<>();
        for (Map<String, Object> m : c.store.query(Store.family(f), "DAY#" + sub + "#")) days.add(LocalDate.parse(((String) m.get("SK")).substring(("DAY#" + sub + "#").length())));
        return days;
    }

    private static Http.Response streak(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        LocalDate today = Streaks.istDay(c.now());
        Streaks.Result s = Streaks.compute(cookedDays(c, f, me.sub()), today);
        Streaks.Nudge n = Streaks.nudge(s);
        return Router.ok(Ctx.attrs("current", (long) s.current(), "best", (long) s.best(), "cookedToday", s.cookedToday(), "freezeAvailable", s.freezeAvailable(),
            "freezeUsedThisWeek", s.freezeUsedThisWeek(), "today", today.toString(), "nudge", n == null ? null : Map.of("en", n.en(), "hi", n.hi())));
    }

    private static Http.Response badges(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        int xp = c.store.get(Store.family(f), "XP#" + me.sub()).map(m -> ((Number) m.get("xp")).intValue()).orElse(0);
        List<Badges.Status> list = Badges.evaluate(Tally.read(c, f, me.sub()), xp);
        int tier = Badges.sardiTier(xp);
        Badges.Tier next = Badges.SARDI.stream().filter(t -> t.n() > tier).findFirst().orElse(null);
        return Router.ok(Ctx.attrs("badges", list, "earned", (long) list.stream().filter(Badges.Status::earned).count(),
            "sardiPass", Ctx.attrs("tier", (long) tier, "tiers", Badges.SARDI, "xp", (long) xp, "next", next)));
    }

    private static Http.Response festival(Ctx c, Http.Request r) {
        c.claims(r);
        LocalDate today = Streaks.istDay(c.now());
        List<Map<String, Object>> out = new ArrayList<>();
        for (Festival.Pack p : Festival.PACKS)
            out.add(Ctx.attrs("id", p.id(), "name", p.name(), "nameHi", p.nameHi(), "active", Festival.active(p, today), "ideas", p.ideas(),
                "window", p.window().fromDay() + " " + monthName(p.window().fromMonth()) + " to " + p.window().toDay() + " " + monthName(p.window().toMonth())));
        return Router.ok(Map.of("today", today.toString(), "packs", out));
    }

    private static Http.Response pack(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        Ctx.require(me, Role.KEEPER);
        String id = FamilyRoutes.str(FamilyRoutes.body(r), "pack", 20);
        if (!id.isEmpty() && Festival.find(id).isEmpty()) throw new ApiError(400, "Unknown pack. Use lohri, sankranti or christmas, or send an empty pack to remove it.");
        if (c.store.get(Store.family(me.familyId()), "QUEST#" + qid).isEmpty()) throw new ApiError(404, "quest not found");
        c.commit(List.of(Store.put(Store.family(me.familyId()), "QUEST#" + qid, Ctx.attrs("pack", id)), c.audit(me, "TAG_PACK", true, qid + " " + id)));
        return Router.ok(Map.of("questId", qid, "pack", id));
    }

    // ---- digest ---------------------------------------------------------------------------------------------

    private static Digest.Message compose(Ctx c, String f) {
        String fname = c.store.get(Store.family(f), "META").map(m -> (String) m.get("name")).orElse("your family");
        String keeper = "Dadi";
        List<Map<String, Object>> members = c.store.query(Store.family(f), "MEMBER#");
        for (Map<String, Object> m : members) if ("KEEPER".equals(m.get("role"))) { keeper = (String) m.get("name"); break; }
        long weekAgo = Instant.parse(c.now()).toEpochMilli() - 7L * 86_400_000L;
        List<Digest.Done> done = new ArrayList<>();
        for (Map<String, Object> m : c.store.query(Store.family(f), "RUN#")) {
            Run run = Json.read((String) m.get("doc"), Run.class);
            if (!run.finished || run.finishedAt == null || run.finishedAt < weekAgo) continue;
            String[] sk = ((String) m.get("SK")).split("#"); // RUN#<quest>#<sub>
            String qid = sk[1], sub = sk[2];
            JsonNode q = c.loadQuest(f, qid).quest();
            done.add(new Digest.Done(c.memberItem(f, sub).map(x -> (String) x.get("name")).orElse(sub), q.path("title").asText(), q.hasNonNull("titleHi") ? q.get("titleHi").asText() : null));
            if (done.size() >= 20) break;
        }
        List<Digest.Top> top = new ArrayList<>();
        for (Map<String, Object> m : c.store.topByXp(Store.xpPk(f), 1))
            top.add(new Digest.Top(c.memberItem(f, (String) m.get("sub")).map(x -> (String) x.get("name")).orElse(""), ((Number) m.get("xp")).intValue()));
        LocalDate today = Streaks.istDay(c.now());
        List<Digest.Streak> streaks = new ArrayList<>();
        for (Map<String, Object> m : members) {
            if ("KEEPER".equals(m.get("role"))) continue;
            streaks.add(new Digest.Streak((String) m.get("name"), Streaks.compute(cookedDays(c, f, (String) m.get("sub")), today).current()));
        }
        return Digest.compose(fname, keeper, done, top, streaks);
    }

    private static Http.Response digest(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        Ctx.require(me, Role.KEEPER, Role.FAMILY_ADMIN);
        Digest.Message m = compose(c, f);
        return Router.ok(Map.of("subject", m.subject(), "en", m.en(), "hi", m.hi(), "lines", m.lines(), "canSend", c.notifier.enabled()));
    }

    private static Http.Response send(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        Ctx.require(me, Role.KEEPER, Role.FAMILY_ADMIN);
        if (!c.notifier.enabled()) throw new ApiError(503, "UNAVAILABLE", "Digest email is switched off for this deployment. You can still read it here and copy it.");
        Digest.Message m = compose(c, f);
        String day = Streaks.istDay(c.now()).toString();
        try {
            c.store.transact(List.of(new Upsert(Store.family(f), "DIGEST#" + day, Ctx.attrs("at", c.now(), "by", me.sub()), new Absent()), c.audit(me, "SEND_DIGEST", true, day)));
        } catch (ConflictException e) { throw new ApiError(409, "ALREADY_SENT", "Today's digest was already sent."); }
        c.notifier.publish(m.subject(), m.en() + "\n\n" + m.hi());
        return Router.ok(Map.of("sent", true, "subject", m.subject()));
    }
}
