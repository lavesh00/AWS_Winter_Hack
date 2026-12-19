package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;
import static thodasa.api.Harness.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import thodasa.api.http.Api;
import thodasa.api.http.Ports;

/** Calibration, Rasoi Live, Cook-Off, streaks, badges, festival packs and the digest: the whole HTTP surface, over whichever store the run uses. */
class ApiFeaturesTest {
    static final String Q = "q-sample";

    static Harness published() {
        Harness h = new Harness();
        ApiGameFlowTest.readyToPublish(h);
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/publish", null));
        return h;
    }

    /** Cook every step the way the app does: start, wait out the timer, complete. */
    static void cookAll(Harness h, User u) {
        h.ok(h.call(u, "POST", "/runs", Map.of("questId", Q)));
        for (JsonNode L : h.ok(h.call(u, "GET", "/quests/" + Q, null)).get("levels")) {
            if (L.get("status").asText().equals("rejected")) continue;
            int n = L.get("n").asInt();
            h.ok(h.call(u, "POST", "/runs/" + Q + "/levels/" + n + "/start", null));
            if (L.hasNonNull("timerSec")) h.advance((long) Math.ceil(L.get("timerSec").asDouble()));
            h.ok(h.call(u, "POST", "/runs/" + Q + "/levels/" + n + "/complete", null));
        }
    }

    static Map<String, Object> cal(String phrase, String ing, double v, String unit) {
        return Map.of("phrase", phrase, "ingredient", ing, "value", v, "unit", unit);
    }

    // ---- Dadi Units calibration ---------------------------------------------------------------------------

    @Test void onlyTheKeeperCalibratesAndADeniedTryIsAudited() {
        Harness h = new Harness();
        assertEquals(403, h.call(RIYA, "POST", "/families/demo/calibration", cal("mutthi", "atta", 3, "tbsp")).status());
        assertEquals(1, h.auditCount("CALIBRATE", false));
        assertEquals(0, h.xp("riya"));
    }

    @Test void aRoundPaysSixtyOnceAndTheDictionaryKeepsEverySample() {
        Harness h = new Harness();
        JsonNode a = h.ok(h.call(DADI, "POST", "/families/demo/calibration", cal("Mutthi", "Atta", 3, "tbsp")));
        assertEquals(60, a.get("xpGranted").asInt());
        assertEquals(60, h.xp("dadi"));
        assertEquals(0, h.ok(h.call(DADI, "POST", "/families/demo/calibration", cal("mutthi", "atta", 3, "tbsp"))).get("xpGranted").asInt(), "the identical measurement twice in a day pays once");
        h.ok(h.call(DADI, "POST", "/families/demo/calibration", cal("mutthi", "atta", 4, "tbsp")));
        JsonNode dict = h.ok(h.call(RIYA, "GET", "/families/demo/dictionary", null)).get("calibrated");
        assertEquals(1, dict.size());
        assertEquals("mutthi", dict.get(0).get("cueId").asText());
        assertEquals(3, dict.get(0).get("samples").asInt());
        assertEquals(3.33, dict.get(0).get("mean").asDouble(), 0.01);
        assertEquals(0.5, dict.get(0).get("spread").asDouble(), 0.01);
    }

    @Test void theDailyCeilingStopsFarmingButStillRecordsTheMeasurement() {
        Harness h = new Harness();
        int paid = 0;
        for (int i = 1; i <= 8; i++) paid += h.ok(h.call(DADI, "POST", "/families/demo/calibration", cal("chutki", "namak", i, "tsp"))).get("xpGranted").asInt();
        assertEquals(5 * 60, paid);
        assertEquals(8, h.ok(h.call(DADI, "GET", "/families/demo/calibration", null)).get("recent").size());
        h.advance(86_400);
        assertEquals(60, h.ok(h.call(DADI, "POST", "/families/demo/calibration", cal("chutki", "namak", 9, "tsp"))).get("xpGranted").asInt());
    }

    @Test void badMeasurementsAreRefusedWithAReason() {
        Harness h = new Harness();
        for (Map<String, Object> bad : List.<Map<String, Object>>of(cal("", "x", 1, "tsp"), cal("mutthi", "x", 0, "tsp"), cal("mutthi", "x", -2, "tsp"),
            cal("mutthi", "x", 1.234, "tsp"), cal("mutthi", "x", 1, "katori"), cal("mutthi", "x", 600, "ml"), cal("mutthi", "x", 40, "tbsp")))
            assertEquals(400, h.call(DADI, "POST", "/families/demo/calibration", bad).status(), bad.toString());
        assertEquals(400, h.call(DADI, "POST", "/families/demo/calibration", Map.of("phrase", "mutthi", "unit", "tsp")).status());
        assertEquals(0, h.xp("dadi"));
    }

    @Test void tenCalibratedUnitsEarnUnitWhispererAndTheKatoriEarnsZeroWaste() {
        Harness h = new Harness();
        for (int i = 0; i < 9; i++) h.ok(h.call(DADI, "POST", "/families/demo/calibration", cal("word" + i, "x", 1, "tsp")));
        assertFalse(badge(h, DADI, "unit_whisperer").get("earned").asBoolean());
        assertEquals(9, badge(h, DADI, "unit_whisperer").get("have").asInt());
        h.ok(h.call(DADI, "POST", "/families/demo/calibration", cal("katori", "water", 150, "ml")));
        assertTrue(badge(h, DADI, "unit_whisperer").get("earned").asBoolean());
        assertTrue(badge(h, DADI, "zero_waste_katori").get("earned").asBoolean());
    }

    static JsonNode badge(Harness h, User u, String id) {
        for (JsonNode b : h.ok(h.call(u, "GET", "/families/demo/me/badges", null)).get("badges")) if (b.get("id").asText().equals(id)) return b;
        throw new AssertionError("no badge " + id);
    }

    // ---- Rasoi Live ---------------------------------------------------------------------------------------

    @Test void dadiSendsAVerdictAndTheCookSeesIt_nobodyElseCanSendOne() {
        Harness h = published();
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        assertEquals(403, h.call(RIYA, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "SHABAASH")).status());
        assertEquals(403, h.call(KABIR, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "SHABAASH")).status());
        assertEquals(400, h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "SELL_EVERYTHING")).status(), "only the three fixed verdicts exist");
        assertEquals(404, h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "kabir", "verdict", "SHABAASH")).status(), "kabir has not started");
        assertEquals(404, h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "nobody", "verdict", "SHABAASH")).status());
        JsonNode v = h.ok(h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "AANCH_KAM_KARO")));
        assertEquals("आँच कम करो।", v.get("hi").asText());
        JsonNode feed = h.ok(h.call(RIYA, "GET", "/runs/" + Q + "/live", null)).get("verdicts");
        assertEquals(1, feed.size());
        assertEquals("AANCH_KAM_KARO", feed.get(0).get("code").asText());
        assertEquals("Dadi", feed.get(0).get("byName").asText());
        assertEquals(0, h.ok(h.call(RIYA, "GET", "/runs/" + Q + "/live?since=" + feed.get(0).get("at").asText(), null)).get("verdicts").size());
        assertEquals(0, h.ok(h.call(KABIR, "GET", "/runs/" + Q + "/live", null)).get("verdicts").size(), "another cook never sees Riya's");
        assertEquals(0, h.ok(h.call(KABIR, "GET", "/runs/" + Q + "/live?sub=riya", null)).get("verdicts").size(), "only the Keeper may look at someone else's");
        assertEquals(1, h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live?sub=riya", null)).get("verdicts").size());
        assertEquals(2, h.auditCount("LIVE_VERDICT", false)); // riya and kabir were refused
    }

    @Test void dadiSeesWhereEachCookIsAndWhetherHerWordLanded() {
        Harness h = published();
        assertEquals(0, h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/board", null)).get("cooks").size(), "nobody is cooking yet");
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/1/start", null));
        h.advance(20);
        assertEquals(403, h.call(RIYA, "GET", "/runs/" + Q + "/live/board", null).status(), "only Dadi sees the board");
        JsonNode c = h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/board", null)).get("cooks").get(0);
        assertEquals("riya", c.get("sub").asText());
        assertEquals(1, c.get("step").asInt());
        assertEquals(20, c.get("secondsOnStep").asInt(), "measured by the server's clock");
        assertEquals(0, c.get("done").asInt());
        assertFalse(c.has("last"), "no word sent yet");

        JsonNode v = h.ok(h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "CHALATE_RAHO")));
        assertEquals(1, v.get("levelN").asInt(), "the verdict remembers which step it was said on");
        String id = v.get("id").asText();
        JsonNode last = h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/board", null)).get("cooks").get(0).get("last");
        assertEquals("CHALATE_RAHO", last.get("code").asText());
        assertFalse(last.has("ackedAt"), "sent, not yet seen");

        assertEquals(404, h.call(KABIR, "POST", "/runs/" + Q + "/live/ack", Map.of("id", id)).status(), "only the cook it was sent to can say got it");
        h.advance(5);
        String at = h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/live/ack", Map.of("id", id))).get("ackedAt").asText();
        assertEquals(at, h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/live/ack", Map.of("id", id))).get("ackedAt").asText(), "saying it twice changes nothing");
        assertEquals(at, h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/board", null)).get("cooks").get(0).get("last").get("ackedAt").asText());
        assertEquals(at, h.ok(h.call(RIYA, "GET", "/runs/" + Q + "/live", null)).get("verdicts").get(0).get("ackedAt").asText());
        assertEquals(404, h.call(RIYA, "POST", "/runs/" + Q + "/live/ack", Map.of("id", "nope")).status());
    }

    @Test void aCookTellsDadiWhatTheySeeWithFixedStatusesAndItStopsApplyingWhenTheyMoveOn() {
        Harness h = published();
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        assertEquals(403, h.call(DADI, "POST", "/runs/" + Q + "/live/status", Map.of("status", "SMOKING")).status(), "Dadi sends verdicts, not statuses");
        assertEquals(400, h.call(RIYA, "POST", "/runs/" + Q + "/live/status", Map.of("status", "IT_IS_PERFECT")).status(), "only the fixed statuses exist");
        assertEquals(404, h.call(KABIR, "POST", "/runs/" + Q + "/live/status", Map.of("status", "SMOKING")).status(), "kabir has not started");
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/1/start", null));
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/live/status", Map.of("status", "COLOUR_CHANGING")));
        h.advance(3);
        JsonNode s = h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/live/status", Map.of("status", "SMOKING")));
        assertEquals(1, s.get("levelN").asInt());
        JsonNode st = h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/board", null)).get("cooks").get(0).get("status");
        assertEquals("SMOKING", st.get("code").asText(), "only the latest is kept");
        assertTrue(st.get("needsDadi").asBoolean());
        // she finishes step 1 and moves to step 2: a status about step 1 must not follow her
        JsonNode first = h.ok(h.call(RIYA, "GET", "/quests/" + Q, null)).get("levels").get(0);
        if (first.hasNonNull("timerSec")) h.advance((long) Math.ceil(first.get("timerSec").asDouble()));
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/1/complete", null));
        assertFalse(h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/board", null)).get("cooks").get(0).has("status"));
    }

    @Test void aCookAsksDadiAQuestionAndShePutsItRight() {
        Harness h = published();
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/1/start", null));
        assertEquals(403, h.call(DADI, "POST", "/runs/" + Q + "/live/doubt", Map.of("text", "hello")).status(), "Dadi answers, she does not ask");
        assertEquals(400, h.call(RIYA, "POST", "/runs/" + Q + "/live/doubt", Map.of("text", "  ")).status());
        assertEquals(404, h.call(KABIR, "POST", "/runs/" + Q + "/live/doubt", Map.of("text", "kya karun?")).status(), "kabir has not started");
        JsonNode d = h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/live/doubt", Map.of("text", "  Kitna   ghee\n daalun?  ")));
        assertEquals("Kitna ghee daalun?", d.get("text").asText(), "tidied to one line");
        assertEquals(1, d.get("levelN").asInt());
        String id = d.get("id").asText();
        assertEquals(1, h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/board", null)).get("cooks").get(0).get("openDoubts").asInt());
        assertEquals(0, h.ok(h.call(KABIR, "GET", "/runs/" + Q + "/live/doubts", null)).get("doubts").size(), "another cook never sees Riya's questions");
        assertEquals(1, h.ok(h.call(RIYA, "GET", "/runs/" + Q + "/live/doubts", null)).get("doubts").size());
        assertFalse(h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/doubts", null)).get("doubts").get(0).has("answer"));

        assertEquals(403, h.call(RIYA, "POST", "/runs/" + Q + "/live/doubts/" + id + "/answer", Map.of("answer", "do it yourself")).status());
        assertEquals(404, h.call(DADI, "POST", "/runs/" + Q + "/live/doubts/nope/answer", Map.of("answer", "ok")).status());
        h.advance(30);
        h.ok(h.call(DADI, "POST", "/runs/" + Q + "/live/doubts/" + id + "/answer", Map.of("answer", "Do chammach, beta. Dekho video ka step 1.")));
        assertEquals(409, h.call(DADI, "POST", "/runs/" + Q + "/live/doubts/" + id + "/answer", Map.of("answer", "again")).status(), "one answer each");
        JsonNode mine = h.ok(h.call(RIYA, "GET", "/runs/" + Q + "/live/doubts", null)).get("doubts").get(0);
        assertEquals("Do chammach, beta. Dekho video ka step 1.", mine.get("answer").asText());
        assertEquals(0, h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/board", null)).get("cooks").get(0).get("openDoubts").asInt());
    }

    @Test void aCookCannotPileUpQuestionsAndAnUnsafeOneIsRefused() {
        Harness h = published();
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        for (int i = 0; i < 3; i++) { h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/live/doubt", Map.of("text", "question " + i))); h.advance(1); }
        assertEquals(429, h.call(RIYA, "POST", "/runs/" + Q + "/live/doubt", Map.of("text", "a fourth")).status(), "three unanswered at a time");
        String id = h.ok(h.call(DADI, "GET", "/runs/" + Q + "/live/doubts", null)).get("doubts").get(0).get("id").asText();
        h.ok(h.call(DADI, "POST", "/runs/" + Q + "/live/doubts/" + id + "/answer", Map.of("answer", "yes")));
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/live/doubt", Map.of("text", "now there is room")));
        Harness g = published();
        g.useApi(new Api(new thodasa.api.http.Ctx(g.ctx.store, g.uploads, g.blobs, g.dir, g.ctx.narrator, t -> java.util.Optional.of("blocked"), g.ctx.notifier, () -> g.now.get().toString(), () -> java.util.UUID.randomUUID().toString())));
        g.ok(g.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        assertEquals(422, g.call(RIYA, "POST", "/runs/" + Q + "/live/doubt", Map.of("text", "anything")).status(), "the text screen can refuse a question");
    }

    @Test void everyFixedVerdictCanBeSentAndNothingElse() {
        Harness h = published();
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        for (String code : List.of("SHABAASH", "THODA_AUR_BHUNO", "AANCH_KAM_KARO", "CHALATE_RAHO", "RUKO_DHYAN_SE", "AGLA_STEP"))
            assertEquals("hi", h.ok(h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", code))).has("hi") ? "hi" : "none", code);
        assertEquals(400, h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "IT_IS_DONE")).status());
    }

    @Test void verdictsAreRateLimitedAndStopWhenTheCookHasFinished() {
        Harness h = published();
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        for (int i = 0; i < 12; i++) { h.ok(h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "SHABAASH"))); h.advance(1); }
        assertEquals(429, h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "SHABAASH")).status());
        h.advance(120);
        cookAll(h, RIYA);
        assertEquals(409, h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "SHABAASH")).status());
    }

    @Test void theVerdictVoiceIsOffByDefaultAndSaysOnlyTheFixedWordsWhenOn() {
        Harness h = published();
        assertEquals(503, h.call(RIYA, "POST", "/runs/" + Q + "/live/narration", Map.of("verdict", "SHABAASH")).status());
        FakeNarrator v = new FakeNarrator();
        h.useApi(new Api(h.ctx.withNarration(v, Ports.TextGuard.NONE)));
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/live/narration", Map.of("verdict", "SHABAASH", "text", "anything else")));
        assertEquals(List.of("hi: शाबाश!"), v.spoken);
        assertEquals(400, h.call(RIYA, "POST", "/runs/" + Q + "/live/narration", Map.of("verdict", "x")).status());
    }

    @Test void guidedCookAndGuideBothEarnRasoiLiveDuoOnceTheCookKeepsGoing() {
        Harness h = published();
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        h.ok(h.call(DADI, "POST", "/runs/" + Q + "/live/verdict", Map.of("cook", "riya", "verdict", "THODA_AUR_BHUNO")));
        assertFalse(badge(h, RIYA, "rasoi_live_duo").get("earned").asBoolean());
        cookAll(h, RIYA);
        assertTrue(badge(h, RIYA, "rasoi_live_duo").get("earned").asBoolean());
        assertTrue(badge(h, DADI, "rasoi_live_duo").get("earned").asBoolean());
    }

    // ---- Cook-Off -----------------------------------------------------------------------------------------

    @Test void aCookOffNeedsTwoToSixLearnersOnAPublishedQuestAndOnlyTheKeeperStartsIt() {
        Harness h = new Harness();
        assertEquals(409, h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya", "kabir"))).status(), "not published");
        h = published();
        assertEquals(403, h.call(RIYA, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya", "kabir"))).status());
        assertEquals(400, h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya"))).status());
        assertEquals(400, h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya", "riya"))).status());
        assertEquals(400, h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya", "dadi"))).status(), "the judge does not race");
        assertEquals(404, h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya", "ghost"))).status());
        List<String> seven = new ArrayList<>(List.of("riya", "kabir", "a", "b", "c", "d", "e"));
        assertEquals(400, h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", seven)).status());
        cookAll(h, RIYA);
        assertEquals(409, h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya", "kabir"))).status(), "riya already finished: not a fair race");
    }

    @Test void theRaceOrderIsAFactAndTheWinnerIsDadisCall_paidOnceAndStampsToFinishers() {
        Harness h = published();
        String id = h.ok(h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya", "kabir")))).get("id").asText();
        assertEquals(409, h.call(DADI, "POST", "/cookoffs/" + id + "/judge", Map.of("winner", "riya")).status(), "nobody has finished");
        cookAll(h, KABIR);
        h.advance(60);
        cookAll(h, RIYA);
        JsonNode view = h.ok(h.call(RIYA, "GET", "/cookoffs/" + id, null));
        assertEquals("kabir", view.get("entrants").get(0).get("sub").asText());
        assertEquals(1, view.get("entrants").get(0).get("place").asInt());
        assertEquals(2, view.get("entrants").get(1).get("place").asInt());
        assertEquals("OPEN", view.get("status").asText());

        assertEquals(403, h.call(RIYA, "POST", "/cookoffs/" + id + "/judge", Map.of("winner", "riya")).status());
        assertEquals(400, h.call(DADI, "POST", "/cookoffs/" + id + "/judge", Map.of("winner", "dadi")).status());
        int riyaBefore = h.xp("riya"), kabirBefore = h.xp("kabir");
        // Dadi may pick the slower cook: taste, not the clock, decides.
        JsonNode done = h.ok(h.call(DADI, "POST", "/cookoffs/" + id + "/judge", Map.of("winner", "riya", "stamps", List.of("riya", "kabir"))));
        assertEquals("JUDGED", done.get("status").asText());
        assertEquals(riyaBefore + 200 + 50, h.xp("riya"));
        assertEquals(kabirBefore + 50, h.xp("kabir"));
        assertEquals(409, h.call(DADI, "POST", "/cookoffs/" + id + "/judge", Map.of("winner", "kabir")).status(), "judged once");
        assertEquals(riyaBefore + 250, h.xp("riya"));
        assertEquals(1, h.ok(h.call(KABIR, "GET", "/cookoffs", null)).get("cookoffs").size());
    }

    @Test void aStampOrWinnerMustHaveFinished() {
        Harness h = published();
        String id = h.ok(h.call(DADI, "POST", "/cookoffs", Map.of("questId", Q, "entrants", List.of("riya", "kabir")))).get("id").asText();
        cookAll(h, RIYA);
        assertEquals(409, h.call(DADI, "POST", "/cookoffs/" + id + "/judge", Map.of("winner", "riya", "stamps", List.of("kabir"))).status());
        assertEquals(409, h.call(DADI, "POST", "/cookoffs/" + id + "/judge", Map.of("winner", "kabir")).status());
        assertEquals(0, h.xp("kabir"));
        assertEquals(404, h.call(DADI, "GET", "/cookoffs/co-nope", null).status());
    }

    // ---- streaks, badges, Sardi Pass ----------------------------------------------------------------------

    @Test void cookingAStepStartsTheStreakAndMissingADayOnlyProducesAKindNudge() {
        Harness h = published();
        JsonNode s0 = h.ok(h.call(RIYA, "GET", "/families/demo/me/streak", null));
        assertEquals(0, s0.get("current").asInt());
        assertFalse(s0.get("cookedToday").asBoolean());
        assertNotNull(s0.get("nudge"));
        cookAll(h, RIYA);
        JsonNode s1 = h.ok(h.call(RIYA, "GET", "/families/demo/me/streak", null));
        assertEquals(1, s1.get("current").asInt());
        assertTrue(s1.get("cookedToday").asBoolean());
        assertTrue(s1.path("nudge").isMissingNode() || s1.path("nudge").isNull(), "nothing to say once you have cooked today");
        h.advance(86_400);
        JsonNode s2 = h.ok(h.call(RIYA, "GET", "/families/demo/me/streak", null));
        assertEquals(1, s2.get("current").asInt(), "yesterday's cooking still counts until today ends");
        assertFalse(s2.get("cookedToday").asBoolean());
        assertEquals(0, h.ok(h.call(KABIR, "GET", "/families/demo/me/streak", null)).get("current").asInt(), "streaks are personal");
    }

    @Test void badgesAreCountedFromRealEventsAndNeverTwice() {
        Harness h = published();
        assertFalse(badge(h, RIYA, "first_tadka").get("earned").asBoolean());
        cookAll(h, RIYA);
        assertTrue(badge(h, RIYA, "first_tadka").get("earned").asBoolean());
        assertTrue(badge(h, RIYA, "halwa_champion").get("earned").asBoolean());
        assertTrue(badge(h, DADI, "recipe_saved").get("earned").asBoolean());
        assertFalse(badge(h, KABIR, "first_tadka").get("earned").asBoolean());
        assertFalse(badge(h, RIYA, "dadi_approved").get("earned").asBoolean());
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/boss/photo", Map.of("name", "p.jpg", "mime", "image/jpeg", "sizeBytes", 1000)));
        h.ok(h.call(DADI, "POST", "/runs/" + Q + "/boss/review", Map.of("sub", "riya", "stars", 3)));
        assertTrue(badge(h, RIYA, "dadi_approved").get("earned").asBoolean());
        assertTrue(badge(h, RIYA, "perfectionist").get("earned").asBoolean());
        assertEquals(16, h.ok(h.call(RIYA, "GET", "/families/demo/me/badges", null)).get("badges").size());
    }

    @Test void guessingExactlyThreeTimesEarnsAndaazSniperAndHostingEarnsPartyHost() {
        Harness h = new Harness();
        String code = h.ok(h.call(DADI, "POST", "/rooms", Map.of("questId", Q))).get("code").asText();
        assertTrue(badge(h, DADI, "party_host").get("earned").asBoolean());
        for (int round = 0; round < 3; round++) {
            h.ok(h.cmd(DADI, code, Map.of("type", "OPEN_ROUND")));
            h.ok(h.cmd(RIYA, code, Map.of("type", "SUBMIT_GUESS", "rungId", "r2")));
            h.ok(h.cmd(DADI, code, Map.of("type", "SEAL", "rungId", "r2")));
            h.ok(h.cmd(DADI, code, Map.of("type", "REVEAL")));
        }
        assertTrue(badge(h, RIYA, "andaaz_sniper").get("earned").asBoolean());
        assertFalse(badge(h, KABIR, "andaaz_sniper").get("earned").asBoolean());
    }

    @Test void theSardiPassFollowsXpAndTier3IsABadge() {
        Harness h = new Harness();
        JsonNode p = h.ok(h.call(RIYA, "GET", "/families/demo/me/badges", null)).get("sardiPass");
        assertEquals(0, p.get("tier").asInt());
        assertEquals(300, p.get("next").get("xp").asInt());
        for (int i = 0; i < 30; i++) {
            h.advance(86_400);
            for (int k = 0; k < 5; k++) h.call(DADI, "POST", "/families/demo/calibration", cal("w" + k + "-" + i, "x", 1, "tsp"));
        }
        assertEquals(3, h.ok(h.call(DADI, "GET", "/families/demo/me/badges", null)).get("sardiPass").get("tier").asInt());
        assertTrue(badge(h, DADI, "sardi_tier3").get("earned").asBoolean());
        assertEquals(0, h.ok(h.call(RIYA, "GET", "/families/demo/me/badges", null)).get("sardiPass").get("tier").asInt());
    }

    // ---- festival packs -----------------------------------------------------------------------------------

    @Test void packsAreTaggedByTheKeeperAndTheBadgeNeedsTheFestivalWindow() {
        Harness h = published();
        JsonNode f = h.ok(h.call(RIYA, "GET", "/festival", null));
        assertEquals(3, f.get("packs").size());
        for (JsonNode p : f.get("packs")) assertFalse(p.get("active").asBoolean(), "16 December is no festival here");
        assertEquals(403, h.call(RIYA, "PUT", "/quests/" + Q + "/pack", Map.of("pack", "christmas")).status());
        assertEquals(400, h.call(DADI, "PUT", "/quests/" + Q + "/pack", Map.of("pack", "diwali")).status());
        h.ok(h.call(DADI, "PUT", "/quests/" + Q + "/pack", Map.of("pack", "christmas")));

        h.advance(5 * 86_400); // 21 December
        assertTrue(h.ok(h.call(RIYA, "GET", "/festival", null)).get("packs").get(2).get("active").asBoolean());
        cookAll(h, RIYA);
        assertTrue(h.ok(h.call(RIYA, "GET", "/families/demo/me/badges", null)).get("badges").size() == 16);
    }

    @Test void finishingATaggedQuestOutsideItsWindowEarnsNoSeasonalBadge() {
        Harness h = published();
        h.ok(h.call(DADI, "PUT", "/quests/" + Q + "/pack", Map.of("pack", "lohri")));
        cookAll(h, RIYA); // 16 December: not Lohri
        assertFalse(badge(h, RIYA, "lohri_legend").get("earned").asBoolean());
        assertFalse(badge(h, RIYA, "sankranti_sweet_tooth").get("earned").asBoolean());
    }

    @Test void finishingALohriQuestDuringLohriEarnsLohriLegend() {
        Harness h = published();
        h.ok(h.call(DADI, "PUT", "/quests/" + Q + "/pack", Map.of("pack", "lohri")));
        h.advance(28 * 86_400L); // 13 January
        cookAll(h, RIYA);
        assertTrue(badge(h, RIYA, "lohri_legend").get("earned").asBoolean());
        assertFalse(badge(h, RIYA, "sankranti_sweet_tooth").get("earned").asBoolean());
    }

    // ---- digest -------------------------------------------------------------------------------------------

    @Test void theDigestNamesWhoFinishedAndOnlyAKeeperOrAdminCanReadOrSendIt() {
        Harness h = published();
        assertEquals(403, h.call(RIYA, "GET", "/families/demo/digest", null).status());
        assertTrue(h.ok(h.call(DADI, "GET", "/families/demo/digest", null)).get("en").asText().contains("No recipe was finished"));
        cookAll(h, RIYA);
        cookAll(h, KABIR);
        JsonNode d = h.ok(h.call(DADI, "GET", "/families/demo/digest", null));
        assertTrue(d.get("en").asText().contains("Dadi! Kabir and Riya finished your"), d.get("en").asText());
        assertTrue(d.get("hi").asText().contains("Kabir और Riya ने"), d.get("hi").asText());
        assertFalse(d.get("canSend").asBoolean());
        assertEquals(503, h.call(DADI, "POST", "/families/demo/digest/send", null).status());
        assertFalse(d.toString().contains("http"), "no links, no media");
    }

    @Test void sendingIsOncePerDayAndGoesOnlyToTheOptedInTopic() {
        Harness h = published();
        List<String> sent = new ArrayList<>();
        h.useApi(new Api(h.ctx.withNotifier(new Ports.Notifier() {
            public boolean enabled() { return true; }
            public void publish(String subject, String body) { sent.add(subject + "|" + body); }
        })));
        assertEquals(403, h.call(RIYA, "POST", "/families/demo/digest/send", null).status());
        h.ok(h.call(DADI, "POST", "/families/demo/digest/send", null));
        assertEquals(409, h.call(DADI, "POST", "/families/demo/digest/send", null).status());
        assertEquals(1, sent.size());
        h.advance(86_400);
        h.ok(h.call(DADI, "POST", "/families/demo/digest/send", null));
        assertEquals(2, sent.size());
    }
}
