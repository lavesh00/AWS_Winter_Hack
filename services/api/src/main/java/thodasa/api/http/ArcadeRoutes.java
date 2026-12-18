package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import thodasa.api.engine.*;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/**
 * Rasoi Arcade: the same recipe, played level by level with the right amounts. The player pours an amount for each step and the
 * SERVER scores it against Dadi's amount (hers when she has verified it, otherwise the AI estimate, and every result says which).
 * The target is not sent until the player has answered, and no score is accepted from the client.
 */
final class ArcadeRoutes {
    private ArcadeRoutes() {}

    static void register(Router rt, Ctx c) {
        rt.add("GET", "/quests/{id}/arcade", (r, p) -> get(c, r, p.get(0)));
        rt.add("POST", "/quests/{id}/arcade/answer", (r, p) -> answer(c, r, p.get(0)));
        rt.add("POST", "/quests/{id}/arcade/stir", (r, p) -> stir(c, r, p.get(0)));
        rt.add("POST", "/quests/{id}/arcade/finish", (r, p) -> finish(c, r, p.get(0)));
        rt.add("POST", "/quests/{id}/arcade/restart", (r, p) -> restart(c, r, p.get(0)));
    }

    public static class Answer {
        public String andaazId; public int levelN; public double value; public String unit; public double pouredL;
        public String targetLabel; public double targetValue; public String targetUnit; public String targetSource;
        public String band; public String bandHi; public int points;
    }

    public static class Play {
        public String questId, sub;
        public int run = 1;
        public List<Answer> answers = new ArrayList<>();
        public Map<String, Integer> stirs = new LinkedHashMap<>();
        public boolean finished;
        public int total, max, xp;
    }

    private static String sk(String qid, String sub) { return "ARCADE#" + qid + "#" + sub; }

    private record Loaded(Play play, long v) {}

    private static Loaded load(Ctx c, String f, String qid, String sub) {
        var item = c.store.get(Store.family(f), sk(qid, sub));
        if (item.isEmpty()) { Play p = new Play(); p.questId = qid; p.sub = sub; return new Loaded(p, 0); }
        return new Loaded(Json.read((String) item.get().get("doc"), Play.class), ((Number) item.get().getOrDefault("v", 0L)).longValue());
    }

    private static Upsert save(String f, String qid, Play p, long v) {
        return new Upsert(Store.family(f), sk(qid, p.sub), Ctx.attrs("doc", Json.write(p), "v", v + 1), new Version(v));
    }

    private static JsonNode openQuest(Ctx c, String f, String qid) {
        JsonNode q = c.loadQuest(f, qid).quest();
        if (!q.path("status").asText().equals("published"))
            throw new ApiError(409, "This recipe is not open for play yet. Dadi has to publish it, or the upload has to finish.");
        return q;
    }

    private static JsonNode andaazOf(JsonNode q, String id) {
        for (JsonNode a : q.get("andaaz")) if (a.get("id").asText().equals(id)) return a;
        return null;
    }

    private static JsonNode liveLevel(JsonNode q, int n) {
        for (JsonNode l : q.get("levels")) if (l.get("n").asInt() == n && !l.path("status").asText().equals("rejected")) return l;
        return null;
    }

    /** The scale a pour is made on: the ladder's own unit, up to twice its largest rung, in steps of half its smallest. */
    private static Map<String, Object> scale(JsonNode a) {
        double lo = Double.MAX_VALUE, hi = 0;
        String unit = a.get("ladder").get(0).get("unit").asText();
        for (JsonNode r : a.get("ladder")) {
            if (!r.get("unit").asText().equals(unit)) continue;
            lo = Math.min(lo, r.get("value").asDouble());
            hi = Math.max(hi, r.get("value").asDouble());
        }
        double step = Math.max(0.05, Math.round(lo * 50) / 100.0); // half the smallest rung, to two decimals
        return Ctx.attrs("unit", unit, "max", Math.round(hi * 2 * 100) / 100.0, "step", step);
    }

    private static List<JsonNode> pourStages(JsonNode q) {
        List<JsonNode> out = new ArrayList<>();
        for (JsonNode l : q.get("levels")) {
            if (l.path("status").asText().equals("rejected") || !QuestRules.measurable(l)) continue;
            for (JsonNode ref : l.get("andaazRefs")) {
                JsonNode a = andaazOf(q, ref.asText());
                if (a != null && ArcadeRules.target(a) != null) out.add(a);
            }
        }
        return out;
    }

    private static Map<String, Object> answerView(Answer a) {
        return Ctx.attrs("andaazId", a.andaazId, "levelN", a.levelN, "poured", Ctx.attrs("value", a.value, "unit", a.unit),
            "target", Ctx.attrs("label", a.targetLabel, "value", a.targetValue, "unit", a.targetUnit, "source", a.targetSource),
            "band", a.band, "bandHi", a.bandHi, "points", a.points);
    }

    private static Map<String, Object> playView(Play p) {
        List<Map<String, Object>> answers = new ArrayList<>();
        for (Answer a : p.answers) answers.add(answerView(a));
        return Ctx.attrs("run", p.run, "answers", answers, "stirs", p.stirs, "finished", p.finished, "total", p.total, "max", p.max, "xp", p.xp);
    }

    private static Http.Response get(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        JsonNode q = openQuest(c, me.familyId(), qid);
        Play play = load(c, me.familyId(), qid, me.sub()).play();
        List<Map<String, Object>> stages = new ArrayList<>();
        for (JsonNode l : q.get("levels")) {
            if (l.path("status").asText().equals("rejected")) continue;
            List<Map<String, Object>> pours = new ArrayList<>();
            String cat = l.path("category").asText("other");
            for (JsonNode ref : QuestRules.measurable(l) ? l.get("andaazRefs") : Json.M.createArrayNode()) { // a step that only stirs or waits is never a pour
                JsonNode a = andaazOf(q, ref.asText());
                if (a == null || ArcadeRules.target(a) == null) continue;
                Map<String, Object> s = scale(a);
                pours.add(Ctx.attrs("andaazId", a.get("id").asText(), "phrase", a.get("spokenPhrase").asText(), "ingredient", a.path("ingredient").asText(null),
                    "unit", s.get("unit"), "max", s.get("max"), "step", s.get("step")));
            }
            String kind = !pours.isEmpty() ? "pour" : cat.equals("stir") || cat.equals("wait") ? "stir" : "watch";
            String text = QuestRules.stepText(l, cat);
            // the look-for cue: what the video showed beats the Hindi cue word
            stages.add(Ctx.attrs("n", l.get("n").asInt(), "title", text, "instruction", text, "category", cat,
                "ingredient", l.path("ingredient").asText(null), "quote", l.path("quote").asText(""), "clip", clipOf(l), "timerSec", l.hasNonNull("timerSec") ? l.get("timerSec").asInt() : null,
                "checkpoint", l.hasNonNull("checkpoint") ? l.get("checkpoint").path("seen").asText(l.get("checkpoint").path("text").asText(null)) : null, "kind", kind, "pours", pours));
        }
        return Router.ok(Ctx.attrs("questId", qid, "title", q.path("title").asText(), "titleHi", q.path("titleHi").asText(null),
            "autoPublished", q.path("autoPublished").asBoolean(false), "stages", stages, "play", playView(play)));
    }

    private static Http.Response answer(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        JsonNode b = FamilyRoutes.body(r);
        JsonNode q = openQuest(c, me.familyId(), qid);
        JsonNode a = andaazOf(q, FamilyRoutes.str(b, "andaazId", 20));
        if (a == null || ArcadeRules.target(a) == null) throw new ApiError(404, "There is no amount to pour for that step.");
        if (!b.hasNonNull("value") || !b.get("value").isNumber()) throw new ApiError(400, "Send value as a number.");
        double value = b.get("value").asDouble();
        Map<String, Object> sc = scale(a);
        double max = ((Number) sc.get("max")).doubleValue();
        if (!Double.isFinite(value) || value < 0 || value > max) throw new ApiError(400, "Pour between 0 and " + max + " " + sc.get("unit") + ".");
        String unit = (String) sc.get("unit");
        double katori = FamilyRoutes.katoriL(c, me.familyId());
        Double pouredL = Measures.toLiters(value, unit, katori);
        ArcadeRules.Target t = ArcadeRules.target(a);
        Double targetL = Measures.toLiters(t.rung().value, t.rung().unit, katori);
        if (pouredL == null || targetL == null) throw new ApiError(409, "This amount cannot be measured.");

        Loaded ld = load(c, me.familyId(), qid, me.sub());
        Play play = ld.play();
        if (play.finished) throw new ApiError(409, "This run is finished. Start a new one.");
        for (Answer prev : play.answers) if (prev.andaazId.equals(a.get("id").asText())) throw new ApiError(409, "You already poured for this step in this run.");
        ArcadeRules.Band band = ArcadeRules.band(pouredL, targetL);
        Answer ans = new Answer();
        ans.andaazId = a.get("id").asText(); ans.levelN = a.get("levelN").asInt(); ans.value = value; ans.unit = unit; ans.pouredL = pouredL;
        ans.targetLabel = t.rung().label; ans.targetValue = t.rung().value; ans.targetUnit = t.rung().unit; ans.targetSource = t.source();
        ans.band = band.id(); ans.bandHi = band.labelHi(); ans.points = band.points();
        play.answers.add(ans);
        c.commit(List.of(save(me.familyId(), qid, play, ld.v())));
        return Router.ok(Ctx.attrs("result", answerView(ans)));
    }

    private static Http.Response stir(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        JsonNode b = FamilyRoutes.body(r);
        JsonNode q = openQuest(c, me.familyId(), qid);
        int n = b.path("levelN").asInt(-1);
        JsonNode l = liveLevel(q, n);
        if (l == null) throw new ApiError(404, "No such step.");
        if (!b.hasNonNull("zonePct") || !b.get("zonePct").isNumber()) throw new ApiError(400, "Send zonePct as a number from 0 to 100.");
        int pct = (int) Math.max(0, Math.min(100, Math.round(b.get("zonePct").asDouble())));
        Loaded ld = load(c, me.familyId(), qid, me.sub());
        if (ld.play().finished) throw new ApiError(409, "This run is finished. Start a new one.");
        if (ld.play().stirs.containsKey(String.valueOf(n))) throw new ApiError(409, "You already stirred that step in this run.");
        ld.play().stirs.put(String.valueOf(n), pct); // flame control is shown to the player but not paid: the server cannot watch the flame
        c.commit(List.of(save(me.familyId(), qid, ld.play(), ld.v())));
        return Router.ok(Ctx.attrs("levelN", n, "zonePct", pct));
    }

    private static Http.Response finish(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        JsonNode q = openQuest(c, me.familyId(), qid);
        Loaded ld = load(c, me.familyId(), qid, me.sub());
        Play play = ld.play();
        if (play.finished) return Router.ok(Ctx.attrs("play", playView(play), "xpGranted", 0));
        List<JsonNode> stages = pourStages(q);
        for (JsonNode a : stages) {
            boolean done = false;
            for (Answer x : play.answers) if (x.andaazId.equals(a.get("id").asText())) done = true;
            if (!done) throw new ApiError(409, "Pour for every step before you finish: \"" + a.path("spokenPhrase").asText() + "\" is still open.");
        }
        int total = 0;
        for (Answer x : play.answers) total += x.points;
        play.total = total; play.max = stages.size() * 100; play.xp = ArcadeRules.xp(total, play.max); play.finished = true;
        List<Write> w = new ArrayList<>();
        w.add(save(me.familyId(), qid, play, ld.v()));
        String action = "QUEST#" + qid + "#ARCADE#" + me.sub();
        int xp = 0;
        if (!c.granted(action)) { w.add(new GrantXp(me.familyId(), action, me.sub(), play.xp, "Rasoi Arcade", c.now())); xp = play.xp; }
        c.commit(w);
        return Router.ok(Ctx.attrs("play", playView(play), "xpGranted", xp,
            "note", xp == 0 ? "XP for this recipe was already paid on your first finish. Replays are for fun." : "Paid once per recipe."));
    }

    private static Http.Response restart(Ctx c, Http.Request r, String qid) {
        Caller me = c.memberFromHeader(r);
        openQuest(c, me.familyId(), qid);
        Loaded ld = load(c, me.familyId(), qid, me.sub());
        Play fresh = new Play();
        fresh.questId = qid; fresh.sub = me.sub(); fresh.run = ld.play().run + (ld.play().answers.isEmpty() && ld.play().stirs.isEmpty() ? 0 : 1);
        c.commit(List.of(save(me.familyId(), qid, fresh, ld.v())));
        return Router.ok(Ctx.attrs("play", playView(fresh)));
    }

    /** Where in the clip this step happens, so the game can show Dadi's hands for it. Null when no range was found. */
    static Map<String, Object> clipOf(JsonNode l) {
        JsonNode r = l.hasNonNull("clip") ? l.get("clip") : l.path("visualRange");
        if (!r.hasNonNull("startS") || !r.hasNonNull("endS")) return null;
        return Ctx.attrs("startS", r.get("startS").asDouble(), "endS", r.get("endS").asDouble());
    }
}
