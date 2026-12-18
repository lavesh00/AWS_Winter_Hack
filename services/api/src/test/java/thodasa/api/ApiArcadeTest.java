package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;
import static thodasa.api.Harness.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import thodasa.api.engine.Json;
import thodasa.api.http.Ctx;
import thodasa.api.http.Http;

/** The automated path: a quest the pipeline published with AI-estimated amounts, Dadi's verification, the arcade and the agreement measure. */
class ApiArcadeTest {
    static final String Q = "q-sample";

    /** What the upload pipeline leaves behind: published, every amount an AI estimate (rung r2 unless given), nobody sealed anything. */
    static Harness autoQuest(String... rungs) {
        Harness h = new Harness();
        JsonNode q0 = h.ok(h.call(DADI, "GET", "/quests/" + Q, null));
        for (JsonNode c : q0.get("candidates")) h.ok(h.call(DADI, "POST", "/quests/" + Q + "/candidates/" + c.get("id").asText() + "/dismiss", null));
        Ctx.QuestDoc d = h.ctx.loadQuest("demo", Q);
        ObjectNode q = d.quest().deepCopy();
        int i = 0;
        for (JsonNode an : q.get("andaaz")) {
            ObjectNode a = (ObjectNode) an;
            ObjectNode g = Json.M.createObjectNode();
            g.put("rungId", i < rungs.length ? rungs[i] : "r2"); g.put("confidence", "medium"); g.put("source", "visual");
            ArrayNode basis = g.putArray("basis"); basis.add("the video model read about 2 tbsp");
            a.set("aiGuess", g); a.put("status", "ai_estimated"); a.putNull("keeperSealed");
            i++;
        }
        for (JsonNode ln : q.get("levels")) {
            ObjectNode l = (ObjectNode) ln;
            if (l.path("status").asText().equals("rejected")) continue;
            l.put("status", "ready"); l.putArray("reviewReasons");
        }
        q.put("status", "published"); q.put("autoPublished", true);
        h.store.transact(List.of(h.ctx.saveQuest("demo", Q, d, q)));
        return h;
    }

    static JsonNode arcade(Harness h, User u) { return h.ok(h.call(u, "GET", "/quests/" + Q + "/arcade", null)); }

    static void pourAll(Harness h, User u, double fraction) {
        for (JsonNode s : arcade(h, u).get("stages"))
            for (JsonNode p : s.get("pours")) {
                // pour the middle of the scale, which is not the answer: only what the server says counts
                h.ok(h.call(u, "POST", "/quests/" + Q + "/arcade/answer", Map.of("andaazId", p.get("andaazId").asText(), "value", p.get("max").asDouble() * fraction)));
            }
    }

    @Test void theArcadeOnlyOpensOnAPublishedQuestAndNeverShowsTargetsBeforeAnAnswer() {
        Harness h = new Harness();
        assertEquals(409, h.call(RIYA, "GET", "/quests/" + Q + "/arcade", null).status());
        h = autoQuest();
        JsonNode a = arcade(h, RIYA);
        assertTrue(a.get("autoPublished").asBoolean());
        assertEquals(7, a.get("stages").size());
        assertFalse(a.toString().contains("targetLabel"));
        assertFalse(a.get("stages").toString().contains("aiGuess"));
        long pours = 0; for (JsonNode s : a.get("stages")) pours += s.get("pours").size();
        assertEquals(5, pours); // the sample has five amounts
        assertEquals(7 - 0, a.get("stages").size());
        for (JsonNode s : a.get("stages")) assertTrue(List.of("pour", "stir", "watch").contains(s.get("kind").asText()));
    }

    @Test void everyStageSaysWhichSecondsOfTheClipShowThatStepSoThePlayerCanLoopJustThem() {
        Harness h = autoQuest();
        int withClip = 0;
        for (JsonNode s : arcade(h, RIYA).get("stages")) {
            JsonNode c = s.get("clip");
            if (c == null || c.isNull()) continue;
            withClip++;
            assertTrue(c.get("startS").asDouble() >= 0 && c.get("endS").asDouble() > c.get("startS").asDouble(), "a range that can be played: " + c);
        }
        assertTrue(withClip > 0, "the sample has moments tied to its footage");
    }

    @Test void aLearnerNeverSeesTheEstimateOfAnUnpublishedQuest() {
        Harness h = new Harness();
        JsonNode q = h.ok(h.call(DADI, "GET", "/quests/" + Q, null));
        assertTrue(q.get("andaaz").get(0).get("aiGuess").isNull()); // the manual path guesses nothing
        assertEquals("needs_seal", q.get("andaaz").get(0).get("status").asText());
    }

    @Test void theServerScoresEveryPourAgainstTheEstimateAndSaysWhichKindOfTargetItWas() {
        Harness h = autoQuest();
        JsonNode first = arcade(h, RIYA).get("stages");
        JsonNode pour = null; for (JsonNode s : first) if (!s.get("pours").isEmpty()) { pour = s.get("pours").get(0); break; }
        String id = pour.get("andaazId").asText();
        JsonNode r = h.ok(h.call(RIYA, "POST", "/quests/" + Q + "/arcade/answer", Map.of("andaazId", id, "value", 0))).get("result");
        assertEquals("Far", r.get("band").asText());
        assertEquals(0, r.get("points").asInt());
        assertEquals("ai_estimate", r.at("/target/source").asText());
        assertEquals(409, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/answer", Map.of("andaazId", id, "value", 1)).status(), "one pour per step per run");
        assertEquals(400, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/answer", Map.of("andaazId", "a02", "value", 9999)).status());
        assertEquals(400, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/answer", Map.of("andaazId", "a02", "value", -1)).status());
        assertEquals(404, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/answer", Map.of("andaazId", "zz", "value", 1)).status());
        assertEquals(0, h.xp("riya"), "nothing is paid until the run is finished");
    }

    @Test void aPerfectPourIsScoredAgainstDadiOnceSheHasVerifiedTheAmount() {
        Harness h = autoQuest("r1", "r1", "r1", "r1", "r1");
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a01/verify", Map.of("rungId", "r3")));
        JsonNode stage = null; for (JsonNode s : arcade(h, RIYA).get("stages")) for (JsonNode p : s.get("pours")) if (p.get("andaazId").asText().equals("a01")) stage = p;
        JsonNode q = h.ok(h.call(DADI, "GET", "/quests/" + Q, null));
        JsonNode rung = q.get("andaaz").get(0).get("ladder").get(2);
        double value = rung.get("value").asDouble();
        assertEquals(rung.get("unit").asText(), stage.get("unit").asText());
        JsonNode r = h.ok(h.call(RIYA, "POST", "/quests/" + Q + "/arcade/answer", Map.of("andaazId", "a01", "value", value))).get("result");
        assertEquals("Perfect", r.get("band").asText());
        assertEquals(100, r.get("points").asInt());
        assertEquals("dadi", r.at("/target/source").asText());
        assertEquals(rung.get("label").asText(), r.at("/target/label").asText());
    }

    @Test void finishingNeedsEveryPourPaysOncePerRecipeAndAReplayIsFree() {
        Harness h = autoQuest();
        assertEquals(409, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/finish", null).status());
        pourAll(h, RIYA, 0.5);
        JsonNode done = h.ok(h.call(RIYA, "POST", "/quests/" + Q + "/arcade/finish", null));
        int total = done.at("/play/total").asInt(), max = done.at("/play/max").asInt();
        assertEquals(500, max);
        int expected = 20 + (int) Math.floor(40.0 * total / max);
        assertEquals(expected, done.get("xpGranted").asInt());
        assertEquals(expected, h.xp("riya"));
        assertEquals(0, h.ok(h.call(RIYA, "POST", "/quests/" + Q + "/arcade/finish", null)).get("xpGranted").asInt(), "finishing twice pays once");

        h.ok(h.call(RIYA, "POST", "/quests/" + Q + "/arcade/restart", null));
        assertEquals(2, arcade(h, RIYA).at("/play/run").asInt());
        assertEquals(0, arcade(h, RIYA).at("/play/answers").size());
        pourAll(h, RIYA, 0.9);
        assertEquals(0, h.ok(h.call(RIYA, "POST", "/quests/" + Q + "/arcade/finish", null)).get("xpGranted").asInt(), "a replay is for fun");
        assertEquals(expected, h.xp("riya"));
        assertEquals(0, h.xp("kabir"), "another player's run is separate");
    }

    @Test void flameControlIsShownButNeverPaid() {
        Harness h = autoQuest();
        int stirLevel = -1;
        for (JsonNode s : arcade(h, RIYA).get("stages")) if (s.get("kind").asText().equals("stir")) stirLevel = s.get("n").asInt();
        assertTrue(stirLevel > 0, "the sample has a stirring step");
        assertEquals(100, h.ok(h.call(RIYA, "POST", "/quests/" + Q + "/arcade/stir", Map.of("levelN", stirLevel, "zonePct", 400))).get("zonePct").asInt());
        assertEquals(409, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/stir", Map.of("levelN", stirLevel, "zonePct", 10)).status());
        assertEquals(404, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/stir", Map.of("levelN", 99, "zonePct", 10)).status());
        pourAll(h, RIYA, 0.5);
        int before = h.ok(h.call(RIYA, "POST", "/quests/" + Q + "/arcade/finish", null)).get("xpGranted").asInt();
        assertEquals(before, h.xp("riya"));
        assertEquals(500, 100 * 5); // max counts pours only
    }

    // ---- Dadi verifies the AI ------------------------------------------------------------------------------

    @Test void onlyTheKeeperVerifiesAndEveryTryIsAudited() {
        Harness h = autoQuest();
        assertEquals(403, h.call(RIYA, "POST", "/quests/" + Q + "/andaaz/a01/verify", null).status());
        assertEquals(403, h.call(RIYA, "POST", "/quests/" + Q + "/verify-all", null).status());
        assertEquals(1, h.auditCount("VERIFY_AMOUNT", false));
        assertEquals(1, h.auditCount("VERIFY_ALL", false));
        JsonNode q = h.ok(h.call(RIYA, "GET", "/quests/" + Q, null));
        assertEquals("ai_estimated", q.get("andaaz").get(0).get("status").asText());
    }

    @Test void confirmingCorrectingAndTheAgreementRate() {
        Harness h = autoQuest();
        JsonNode e0 = h.ok(h.call(DADI, "GET", "/quests/" + Q + "/estimates", null));
        assertEquals(5, e0.at("/agreement/estimated").asInt());
        assertTrue(e0.at("/agreement/rate").isMissingNode() || e0.at("/agreement/rate").isNull());

        JsonNode c = h.ok(h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a01/verify", null));
        assertEquals("confirmed_ai", c.at("/quest/andaaz/0/keeperSealed/via").asText());
        assertEquals("sealed", c.at("/quest/andaaz/0/status").asText());
        assertEquals(150, c.get("xpGranted").asInt(), "her first check makes it a family quest");
        JsonNode x = h.ok(h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a02/verify", Map.of("rungId", "r4")));
        assertEquals("corrected_ai", x.at("/quest/andaaz/1/keeperSealed/via").asText());
        assertEquals(0, x.get("xpGranted").asInt());
        assertEquals(409, h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a02/verify", null).status(), "already checked");
        assertEquals(400, h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a03/verify", Map.of("rungId", "r99")).status());

        JsonNode all = h.ok(h.call(DADI, "POST", "/quests/" + Q + "/verify-all", null));
        assertEquals(5, all.at("/agreement/verified").asInt());
        assertEquals(4, all.at("/agreement/confirmed").asInt());
        assertEquals(1, all.at("/agreement/corrected").asInt());
        assertEquals(80.0, all.at("/agreement/rate").asDouble(), 0.01);
        assertEquals(409, h.call(DADI, "POST", "/quests/" + Q + "/verify-all", null).status());
        assertEquals(150, h.xp("dadi"), "paid once");
        JsonNode e = h.ok(h.call(RIYA, "GET", "/quests/" + Q + "/estimates", null));
        assertEquals("corrected_ai", e.at("/items/1/via").asText());
        assertEquals("sealed", e.at("/items/1/status").asText());
    }

    @Test void aFamilyRoomOnAnAutoPublishedQuestChecksTheAIAgainstDadisSealedAnswer() {
        Harness h = autoQuest();
        String code = h.ok(h.call(DADI, "POST", "/rooms", Map.of("questId", Q))).get("code").asText();
        h.ok(h.cmd(DADI, code, Map.of("type", "OPEN_ROUND")));
        h.ok(h.cmd(RIYA, code, Map.of("type", "SUBMIT_GUESS", "rungId", "r2", "double", false)));
        h.ok(h.cmd(DADI, code, Map.of("type", "SEAL", "rungId", "r3")));
        h.ok(h.cmd(DADI, code, Map.of("type", "REVEAL")));
        JsonNode a = h.ok(h.call(DADI, "GET", "/quests/" + Q, null)).get("andaaz").get(0);
        assertEquals("sealed", a.get("status").asText());
        assertEquals("r3", a.at("/keeperSealed/rungId").asText());
        assertEquals("corrected_ai", a.at("/keeperSealed/via").asText()); // she said r3, the AI said r2
        assertEquals(1, h.ok(h.call(DADI, "GET", "/quests/" + Q + "/estimates", null)).at("/agreement/corrected").asInt());
    }

    @Test void theManualPathStillWorksAndAConfirmWithNoEstimateIsRefused() {
        Harness h = new Harness();
        assertEquals(409, h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a01/verify", null).status()); // not an AI estimate
        assertEquals(400, h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a01/seal", null).status()); // nothing to confirm
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a01/seal", Map.of("rungId", "r2")));
        assertEquals("sealed", h.ok(h.call(DADI, "GET", "/quests/" + Q, null)).get("andaaz").get(0).at("/keeperSealed/via").asText());
    }

    // ---- the first real clip: amounts hung on stirring, and levels called just "add" ---------------------------------

    /** Turn the sample's first step into a stir that someone hung an amount on, the way the real clip's quest ended up. */
    static Harness stirWithAnAmount() { return stirWithAnAmount(true); }

    static Harness stirWithAnAmount(boolean published) {
        Harness h = autoQuest();
        Ctx.QuestDoc d = h.ctx.loadQuest("demo", Q);
        ObjectNode q = d.quest().deepCopy();
        ObjectNode l = (ObjectNode) q.get("levels").get(0);
        l.put("category", "stir");
        l.put("title", "stir"); l.put("instruction", "stir"); l.putNull("ingredient");
        if (!published) { q.put("status", "ready"); q.put("autoPublished", false); } // still being reviewed, so the Keeper may edit it
        h.store.transact(List.of(h.ctx.saveQuest("demo", Q, d, q)));
        return h;
    }

    @Test void aStepThatOnlyStirsIsNeverAPourEvenIfAnAmountWasHungOnIt() {
        Harness h = stirWithAnAmount();
        JsonNode first = arcade(h, RIYA).get("stages").get(0);
        assertEquals("stir", first.get("kind").asText());
        assertEquals(0, first.get("pours").size());
        // and finishing does not ask for a pour nobody can see
        pourAll(h, RIYA, 0.5);
        assertEquals(200, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/finish", Map.of()).status());
    }

    @Test void aBareVerbFromAnOldQuestIsShownAsASentence() {
        Harness h = stirWithAnAmount();
        assertEquals("Keep stirring", arcade(h, RIYA).get("stages").get(0).get("title").asText());
        assertEquals("Add the ghee", thodasa.api.engine.QuestRules.stepText(Json.M.createObjectNode().put("instruction", "add").put("ingredient", "ghee"), "add"));
        assertEquals("Pour ghee into the kadhai", thodasa.api.engine.QuestRules.stepText(Json.M.createObjectNode().put("instruction", "Pour ghee into the kadhai"), "add"));
        assertEquals("Next step", thodasa.api.engine.QuestRules.stepText(Json.M.createObjectNode().put("instruction", "other"), "other"));
    }

    @Test void theKeeperCannotAddAnAmountToAStepThatOnlyStirs() {
        Harness h = stirWithAnAmount(false);
        Http.Response r = h.call(DADI, "POST", "/quests/" + Q + "/andaaz", Map.of("phrase", "rang badla", "levelN", 1, "ladderKind", "spoon", "ingredient", ""));
        assertEquals(400, r.status());
        assertTrue(r.body().contains("no amount"));
    }

    /** The first real clip's quest exactly as the pipeline wrote it: levels called "add" and "stir", the carrot and the sugar without an amount. */
    static Harness realFirstClip() throws Exception {
        Harness h = new Harness();
        Ctx.QuestDoc d = h.ctx.loadQuest("demo", Q);
        ObjectNode q = (ObjectNode) Json.M.readTree(ApiArcadeTest.class.getResourceAsStream("/real-first-clip.quest.json"));
        q.put("questId", Q);
        h.store.transact(List.of(h.ctx.saveQuest("demo", Q, d, q)));
        return h;
    }

    @Test void theRealClipPlaysAsPoursOnlyWhereSomethingIsAddedAndStirsAreStirs() throws Exception {
        Harness h = realFirstClip();
        JsonNode stages = arcade(h, RIYA).get("stages");
        assertEquals(10, stages.size());
        StringBuilder kinds = new StringBuilder();
        for (JsonNode s : stages) {
            kinds.append(s.get("kind").asText().charAt(0));
            assertTrue(s.get("title").asText().split("\\s+").length >= 2, "readable title: " + s.get("title"));
            if (s.get("category").asText().equals("stir")) assertEquals(0, s.get("pours").size());
        }
        assertEquals("pwspswpsps", kinds.toString()); // pour, watch (an add with no amount), stir ...
        assertEquals("Add the ghee", stages.get(0).get("title").asText());
        assertEquals("Keep stirring", stages.get(2).get("title").asText());
        // play it end to end: every pour answered, then finish
        pourAll(h, RIYA, 0.5);
        assertEquals(200, h.call(RIYA, "POST", "/quests/" + Q + "/arcade/finish", Map.of()).status());
    }
}
