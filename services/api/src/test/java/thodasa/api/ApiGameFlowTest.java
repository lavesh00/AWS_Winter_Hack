package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;
import static thodasa.api.Harness.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import thodasa.api.http.Http;

class ApiGameFlowTest {
    static final String Q = "q-sample";

    /** The Keeper seals every amount in Review and decides the open suggestion. Returns the quest. */
    static JsonNode readyToPublish(Harness h) {
        JsonNode q = h.ok(h.call(DADI, "GET", "/quests/" + Q, null));
        for (JsonNode a : q.get("andaaz")) h.ok(h.call(DADI, "POST", "/quests/" + Q + "/andaaz/" + a.get("id").asText() + "/seal", Map.of("rungId", "r2")));
        for (JsonNode c : q.get("candidates")) h.ok(h.call(DADI, "POST", "/quests/" + Q + "/candidates/" + c.get("id").asText() + "/dismiss", null));
        return h.ok(h.call(DADI, "GET", "/quests/" + Q, null));
    }

    // ---- reading -------------------------------------------------------------------------------------------

    @Test void questIsReadFromTheGeneratedFileAndListed() {
        Harness h = new Harness();
        JsonNode list = h.ok(h.call(RIYA, "GET", "/quests", null)).get("quests");
        assertEquals(Q, list.get(0).get("questId").asText());
        assertEquals("Gajar ka Halwa", list.get(0).get("title").asText()); // the pipeline stores the title on the record, so the list shows names, not ids
        JsonNode q = h.ok(h.call(DADI, "GET", "/quests/" + Q, null));       // read from the pipeline's output
        assertEquals("thodasa.quest.v1", q.get("schema").asText());
        assertFalse(q.get("title").asText().isEmpty());
        assertEquals(404, h.call(DADI, "GET", "/quests/q-missing", null).status());
    }

    @Test void aClipThatIsStillBeingProcessedIsNotMissing() {
        Harness h = new Harness();
        JsonNode p = h.ok(h.call(DADI, "POST", "/quests/presign", ConsentBody.ok(), "idempotency-key", "abcdefgh1"));
        h.uploads.objects.put(p.get("key").asText(), 1L);
        h.ok(h.call(DADI, "POST", "/quests/" + p.get("questId").asText() + "/complete", null));
        assertEquals("PROCESSING", h.ok(h.call(DADI, "GET", "/quests/" + p.get("questId").asText(), null)).get("status").asText());
    }

    @Test void learnersNeverSeeASealedAmountBeforePublish() {
        Harness h = new Harness();
        String aid = h.ok(h.call(DADI, "GET", "/quests/" + Q, null)).get("andaaz").get(0).get("id").asText();
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/andaaz/" + aid + "/seal", Map.of("rungId", "r3")));
        JsonNode keeperView = h.ok(h.call(DADI, "GET", "/quests/" + Q, null));
        assertEquals("r3", keeperView.get("andaaz").get(0).at("/keeperSealed/rungId").asText());
        JsonNode learnerView = h.ok(h.call(RIYA, "GET", "/quests/" + Q, null));
        assertTrue(learnerView.get("andaaz").get(0).get("keeperSealed").isNull());
        assertFalse(h.call(RIYA, "GET", "/quests/" + Q, null).body().contains("\"sealedBy\""));
    }

    // ---- keeper edits and the publish gate --------------------------------------------------------------------

    @Test void learnersCannotEditAndTheAttemptIsAudited() {
        Harness h = new Harness();
        assertEquals(403, h.call(RIYA, "PATCH", "/quests/" + Q + "/levels/1", Map.of("title", "hacked")).status());
        assertEquals(403, h.call(RIYA, "POST", "/quests/" + Q + "/publish", null).status());
        assertEquals(403, h.call(RIYA, "POST", "/quests/" + Q + "/andaaz/a01/seal", Map.of("rungId", "r1")).status());
        assertEquals(1, h.auditCount("EDIT_LEVEL", false));
        assertEquals(1, h.auditCount("PUBLISH", false));
        assertEquals(1, h.auditCount("SEAL_AMOUNT", false));
        assertNotEquals("hacked", h.ok(h.call(DADI, "GET", "/quests/" + Q, null)).get("levels").get(0).get("title").asText());
    }

    @Test void theGateStaysClosedUntilEverythingIsDecidedThenPublishPaysOnce() {
        Harness h = new Harness();
        Http.Response closed = h.call(DADI, "POST", "/quests/" + Q + "/publish", null);
        assertEquals(409, closed.status());
        assertEquals("CANNOT_PUBLISH", j(closed).at("/error/code").asText());
        assertTrue(j(closed).at("/error/message").asText().contains("not sealed by the Keeper"));

        readyToPublish(h);
        JsonNode pub = h.ok(h.call(DADI, "POST", "/quests/" + Q + "/publish", null));
        assertEquals("published", pub.at("/quest/status").asText());
        assertEquals(150, pub.get("xpGranted").asInt());
        assertEquals(150, h.xp("dadi"));
        assertEquals(409, h.call(DADI, "POST", "/quests/" + Q + "/publish", null).status());
        assertEquals(150, h.xp("dadi")); // not paid twice
        assertEquals(409, h.call(DADI, "POST", "/quests/" + Q + "/andaaz/a01/seal", Map.of("rungId", "r1")).status()); // locked
    }

    @Test void promotingAndAddingAmountsByHand() {
        Harness h = new Harness();
        JsonNode q = h.ok(h.call(DADI, "GET", "/quests/" + Q, null));
        String cid = q.get("candidates").get(0).get("id").asText();
        JsonNode p = h.ok(h.call(DADI, "POST", "/quests/" + Q + "/candidates/" + cid + "/promote", Map.of("ladderKind", "spoon", "ingredient", "kaju")));
        JsonNode added = p.get("andaaz").get(p.get("andaaz").size() - 1);
        assertEquals("suggested", added.get("origin").asText());
        assertTrue(added.get("aiGuess").isNull());
        assertEquals(404, h.call(DADI, "POST", "/quests/" + Q + "/candidates/" + cid + "/promote", Map.of("ladderKind", "spoon")).status());
        JsonNode m = h.ok(h.call(DADI, "POST", "/quests/" + Q + "/andaaz", Map.of("phrase", "ek aadh chammach", "levelN", 5, "ladderKind", "spoon", "ingredient", "cheeni")));
        assertEquals("keeper_added", m.get("andaaz").get(m.get("andaaz").size() - 1).get("origin").asText());
        assertEquals(400, h.call(DADI, "POST", "/quests/" + Q + "/andaaz", Map.of("phrase", "", "levelN", 5, "ladderKind", "spoon")).status());
    }

    @Test void anEditBasedOnAStaleReadIsRefusedNotSilentlyOverwritten() {
        Harness h = new Harness();
        var stale = h.ctx.loadQuest("demo", Q);              // reader A
        h.ok(h.call(DADI, "PATCH", "/quests/" + Q + "/levels/1", Map.of("title", "first")));   // writer B gets there first
        var err = assertThrows(thodasa.api.engine.ApiError.class,
            () -> h.ctx.commit(List.of(h.ctx.saveQuest("demo", Q, stale, stale.quest()))));       // A tries to save its old copy
        assertEquals(409, err.status);
        assertEquals("STALE", err.code);
        assertEquals("first", h.ok(h.call(DADI, "GET", "/quests/" + Q, null)).get("levels").get(0).get("title").asText());
    }

    // ---- choices --------------------------------------------------------------------------------------------

    @Test void aKeeperAddedChoiceReachesTheQuestAndTheOpenRoom() {
        Harness h = new Harness();
        String code = h.ok(h.call(DADI, "POST", "/rooms", Map.of("questId", Q))).get("code").asText();
        String aid = "a01";
        assertEquals(403, h.call(RIYA, "POST", "/quests/" + Q + "/choices", Map.of("andaazId", aid, "value", 6, "unit", "tbsp")).status());
        JsonNode r = h.ok(h.call(DADI, "POST", "/quests/" + Q + "/choices", Map.of("andaazId", aid, "value", 6, "unit", "tbsp")));
        assertEquals("6 tbsp", r.at("/rung/label").asText());
        h.ok(h.cmd(DADI, code, Map.of("type", "OPEN_ROUND")));
        JsonNode view = h.ok(h.call(RIYA, "GET", "/rooms/" + code, null));
        assertEquals(5, view.at("/round/ladder").size());
        assertEquals(400, h.call(DADI, "POST", "/quests/" + Q + "/choices", Map.of("andaazId", aid, "value", -1, "unit", "tbsp")).status());
        assertEquals(400, h.call(DADI, "POST", "/quests/" + Q + "/choices", Map.of("andaazId", aid, "unit", "tbsp")).status());
    }

    // ---- rooms ---------------------------------------------------------------------------------------------

    @Test void aFullRoundOverHttp() {
        Harness h = new Harness();
        JsonNode created = h.ok(h.call(DADI, "POST", "/rooms", Map.of("questId", Q)));
        String code = created.get("code").asText();
        assertEquals(code, h.ok(h.call(RIYA, "GET", "/quests", null)).get("quests").get(0).get("roomCode").asText()); // how a Learner finds the room
        JsonNode lobby = h.ok(h.call(RIYA, "GET", "/rooms/" + code, null));
        assertEquals(5, lobby.get("rounds").size());
        assertFalse(lobby.toString().contains("ladder"), "no ladder is shown before a round opens");
        assertEquals(403, h.call(RIYA, "POST", "/rooms", Map.of("questId", Q)).status());
        assertEquals(404, h.call(User.of("eve"), "GET", "/rooms/" + code, null, "x-family-id", "demo").status());
        assertEquals(404, h.call(DADI, "GET", "/rooms/NOPE99", null).status());

        h.ok(h.cmd(DADI, code, Map.of("type", "OPEN_ROUND")));
        h.ok(h.cmd(RIYA, code, Map.of("type", "SUBMIT_GUESS", "rungId", "r2", "double", false)));
        h.ok(h.cmd(KABIR, code, Map.of("type", "SUBMIT_GUESS", "rungId", "r3", "double", false)));
        assertEquals(403, h.cmd(RIYA, code, Map.of("type", "SEAL", "rungId", "r1")).status());
        assertEquals(1, h.auditCount("SEAL", false));
        h.ok(h.cmd(DADI, code, Map.of("type", "SEAL", "rungId", "r2")));

        // sealed but not revealed: nothing on the wire shows the answer or anyone else's guess
        for (User u : List.of(RIYA, KABIR, DADI)) {
            String body = h.call(u, "GET", "/rooms/" + code, null).body();
            JsonNode v = j(h.call(u, "GET", "/rooms/" + code, null));
            assertTrue(v.get("sealedRungId") == null || v.get("sealedRungId").isNull(), body);
            assertTrue(v.get("guessesByPlayer") == null || v.get("guessesByPlayer").isNull(), body);
            assertFalse(body.contains("sealedBy"), body);
        }
        assertEquals(2, h.ok(h.call(KABIR, "GET", "/rooms/" + code, null)).get("guessCount").asInt());

        h.ok(h.cmd(DADI, code, Map.of("type", "REVEAL")));
        JsonNode after = h.ok(h.call(KABIR, "GET", "/rooms/" + code, null));
        assertEquals("r2", after.get("sealedRungId").asText());
        assertEquals(100, h.xp("riya"));
        assertEquals(50, h.xp("kabir"));
        assertEquals(50, h.xp("dadi"));
        // the revealed amount is now the quest's sealed amount
        assertEquals("r2", h.ok(h.call(DADI, "GET", "/quests/" + Q, null)).get("andaaz").get(0).at("/keeperSealed/rungId").asText());
        JsonNode board = h.ok(h.call(RIYA, "GET", "/families/demo/leaderboard", null)).get("leaderboard");
        assertEquals("riya", board.get(0).get("sub").asText());
        assertEquals(1, board.get(0).get("rank").asInt());
    }

    @Test void aRetriedCommandChangesNothingAndPaysNothingTwice() {
        Harness h = new Harness();
        String code = h.ok(h.call(DADI, "POST", "/rooms", Map.of("questId", Q))).get("code").asText();
        h.ok(h.cmd(DADI, code, Map.of("type", "OPEN_ROUND")));
        h.ok(h.cmd(RIYA, code, Map.of("type", "SUBMIT_GUESS", "rungId", "r2", "double", false)));
        h.ok(h.cmd(DADI, code, Map.of("type", "SEAL", "rungId", "r2")));
        Map<String, String> same = Map.of("idempotency-key", "reveal-key-1", "x-family-id", "demo");
        long v1 = h.ok(h.call(DADI, "POST", "/rooms/" + code + "/commands", Map.of("type", "REVEAL"), same)).get("version").asLong();
        long v2 = h.ok(h.call(DADI, "POST", "/rooms/" + code + "/commands", Map.of("type", "REVEAL"), same)).get("version").asLong();
        assertEquals(v1, v2);
        assertEquals(100, h.xp("riya"));
        assertEquals(400, h.call(DADI, "POST", "/rooms/" + code + "/commands", Map.of("type", "REVEAL")).status()); // no key
        assertEquals(400, h.cmd(DADI, code, Map.of("type", "TELEPORT")).status());
        assertEquals(409, h.cmd(RIYA, code, Map.of("type", "SUBMIT_GUESS", "rungId", "r1", "double", false)).status()); // guesses are closed after the reveal
    }

    @Test void pollingWithAnEtagGetsA304UntilSomethingChanges() {
        Harness h = new Harness();
        String code = h.ok(h.call(DADI, "POST", "/rooms", Map.of("questId", Q))).get("code").asText();
        Http.Response first = h.call(RIYA, "GET", "/rooms/" + code, null);
        String tag = first.headers().get("etag");
        assertNotNull(tag);
        assertEquals(304, h.call(RIYA, "GET", "/rooms/" + code, null, "if-none-match", tag).status());
        h.ok(h.cmd(DADI, code, Map.of("type", "OPEN_ROUND")));
        assertEquals(200, h.call(RIYA, "GET", "/rooms/" + code, null, "if-none-match", tag).status());
    }

    @Test void aSealedRoundCannotBeOverwrittenByTheKeeperAfterPublish() {
        Harness h = new Harness();
        String code = h.ok(h.call(DADI, "POST", "/rooms", Map.of("questId", Q))).get("code").asText();
        h.ok(h.cmd(DADI, code, Map.of("type", "OPEN_ROUND")));
        h.ok(h.cmd(DADI, code, Map.of("type", "SEAL", "rungId", "r1")));
        readyToPublish(h);
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/publish", null));
        // revealing after publish still works for the game, and does not try to change the locked quest
        h.ok(h.cmd(DADI, code, Map.of("type", "REVEAL")));
        assertEquals("r2", h.ok(h.call(DADI, "GET", "/quests/" + Q, null)).get("andaaz").get(0).at("/keeperSealed/rungId").asText());
    }

    // ---- cook-along ---------------------------------------------------------------------------------------

    @Test void cookingNeedsAPublishedQuestAndTheServerTimesEveryStep() {
        Harness h = new Harness();
        assertEquals(409, h.call(RIYA, "POST", "/runs", Map.of("questId", Q)).status());
        readyToPublish(h);
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/publish", null));
        assertEquals(201, h.call(RIYA, "POST", "/runs", Map.of("questId", Q)).status());
        assertEquals(200, h.call(RIYA, "POST", "/runs", Map.of("questId", Q)).status()); // already started

        JsonNode q = h.ok(h.call(RIYA, "GET", "/quests/" + Q, null));
        JsonNode first = q.get("levels").get(0);
        int n = first.get("n").asInt();
        double timer = first.hasNonNull("timerSec") ? first.get("timerSec").asDouble() : 0;
        assertEquals(409, h.call(RIYA, "POST", "/runs/" + Q + "/levels/" + n + "/complete", null).status()); // never started
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/" + n + "/start", null));
        if (timer > 0) {
            assertEquals(409, h.call(RIYA, "POST", "/runs/" + Q + "/levels/" + n + "/complete", null).status()); // no time has passed
            h.advance((long) Math.ceil(timer));
        }
        JsonNode done = h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/" + n + "/complete", null));
        assertEquals(40, done.get("xpGranted").asInt());
        assertEquals(40, h.xp("riya"));
        // a replay pays nothing
        assertEquals(0, h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/" + n + "/complete", null)).get("xpGranted").asInt());
        assertEquals(40, h.xp("riya"));
        assertEquals(404, h.call(RIYA, "POST", "/runs/" + Q + "/levels/99/start", null).status()); // no such step
    }

    @Test void finishingEveryStepThenDadiApprovalPaysOnlyImprovements() {
        Harness h = new Harness();
        readyToPublish(h);
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/publish", null));
        h.ok(h.call(RIYA, "POST", "/runs", Map.of("questId", Q)));
        assertEquals(409, h.call(RIYA, "POST", "/runs/" + Q + "/boss/photo", Map.of("name", "p.jpg", "mime", "image/jpeg", "sizeBytes", 1000)).status()); // not finished
        for (JsonNode L : h.ok(h.call(RIYA, "GET", "/quests/" + Q, null)).get("levels")) {
            if (L.get("status").asText().equals("rejected")) continue;
            int n = L.get("n").asInt();
            h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/" + n + "/start", null));
            if (L.hasNonNull("timerSec")) h.advance((long) Math.ceil(L.get("timerSec").asDouble()));
            h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/levels/" + n + "/complete", null));
        }
        assertTrue(h.ok(h.call(RIYA, "GET", "/runs/" + Q, null)).get("finished").asBoolean());
        int afterCooking = h.xp("riya");
        assertTrue(afterCooking >= 300, "includes the finish bonus");

        assertEquals(400, h.call(RIYA, "POST", "/runs/" + Q + "/boss/photo", Map.of("name", "p.txt", "mime", "text/plain", "sizeBytes", 10)).status());
        assertEquals(200, h.call(RIYA, "POST", "/runs/" + Q + "/boss/photo", Map.of("name", "p.jpg", "mime", "image/jpeg", "sizeBytes", 1000)).status());
        assertEquals(409, h.call(RIYA, "POST", "/runs/" + Q + "/boss/photo", Map.of("name", "q.jpg", "mime", "image/jpeg", "sizeBytes", 1000)).status()); // one waiting
        assertEquals(403, h.call(RIYA, "POST", "/runs/" + Q + "/boss/review", Map.of("sub", "riya", "stars", 3)).status()); // cooks cannot score themselves
        assertEquals(1, h.auditCount("BOSS_REVIEW", false));

        assertEquals(100, h.ok(h.call(DADI, "POST", "/runs/" + Q + "/boss/review", Map.of("sub", "riya", "stars", 2))).get("xpGranted").asInt());
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/boss/photo", Map.of("name", "p2.jpg", "mime", "image/jpeg", "sizeBytes", 1000)));
        assertEquals(0, h.ok(h.call(DADI, "POST", "/runs/" + Q + "/boss/review", Map.of("sub", "riya", "stars", 1))).get("xpGranted").asInt());
        h.ok(h.call(RIYA, "POST", "/runs/" + Q + "/boss/photo", Map.of("name", "p3.jpg", "mime", "image/jpeg", "sizeBytes", 1000)));
        assertEquals(50, h.ok(h.call(DADI, "POST", "/runs/" + Q + "/boss/review", Map.of("sub", "riya", "stars", 3))).get("xpGranted").asInt());
        assertEquals(afterCooking + 150, h.xp("riya"));
        assertEquals(409, h.call(DADI, "POST", "/runs/" + Q + "/boss/review", Map.of("sub", "riya", "stars", 3)).status()); // no photo is waiting
    }

    @Test void cookbookDictionaryAndTelemetry() {
        Harness h = new Harness();
        assertEquals(0, h.ok(h.call(RIYA, "GET", "/families/demo/cookbook", null)).get("cards").size());
        readyToPublish(h);
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/publish", null));
        JsonNode cards = h.ok(h.call(RIYA, "GET", "/families/demo/cookbook", null)).get("cards");
        assertEquals(1, cards.size());
        assertFalse(cards.get(0).get("finished").asBoolean());
        JsonNode dict = h.ok(h.call(RIYA, "GET", "/families/demo/dictionary", null)).get("entries");
        assertTrue(dict.size() > 0);
        JsonNode t = h.ok(h.call(RIYA, "GET", "/telemetry/" + Q, null));
        assertEquals(Q, t.get("questId").asText());
        assertTrue(t.get("authorizationLog").size() > 0);
        assertFalse(h.call(RIYA, "GET", "/telemetry/" + Q, null).body().contains("\"sub\""), "no user ids in the log");
    }
}
