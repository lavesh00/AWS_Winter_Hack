package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import thodasa.api.engine.*;

/** The same golden vectors the TypeScript engine passes. The Java API may not award XP unless this is green. */
class RulesVectorsTest {
    static final JsonNode V = Fixtures.contract("engine-vectors.json");

    @Test void ranks() {
        for (JsonNode v : V.get("ranks")) assertEquals(v.get("rank").asText(), Rules.rankFor(v.get("xp").asInt()).name(), "xp " + v.get("xp"));
    }

    @Test void nextRank() {
        assertEquals("Chai Intern", Rules.rankFor(0).nextName());
        assertEquals(300, Rules.rankFor(0).nextAt());
        assertNull(Rules.rankFor(99999).nextName());
    }

    @Test void guessXp() {
        for (JsonNode v : V.get("guessXp")) assertEquals(v.get("xp").asInt(), Rules.guessXp(v.get("distance").asInt(), v.get("double").asBoolean()));
    }

    @Test void combo() {
        for (JsonNode v : V.get("combo")) {
            assertEquals(v.get("combo").asDouble(), Rules.combo(v.get("onPaceStreak").asInt()), 1e-9);
            assertEquals(v.get("levelXp").asInt(), Rules.levelXp(v.get("onPaceStreak").asInt()));
        }
    }

    @Test void boss() {
        for (JsonNode v : V.get("boss")) assertEquals(v.get("xp").asInt(), Rules.bossXp(v.get("stars").asInt()));
        for (JsonNode v : V.get("bossImprovement")) assertEquals(v.get("grant").asInt(), Rules.bossGrant(v.get("bestStarsBefore").asInt(), v.get("stars").asInt()));
    }

    @Test void flatAwardsMatchTheSpec() {
        JsonNode f = V.get("flat");
        assertEquals(f.get("createFamilyQuest").asInt(), Rules.CREATE_FAMILY_QUEST);
        assertEquals(f.get("finishQuest").asInt(), Rules.FINISH_QUEST);
        assertEquals(f.get("cookOffWin").asInt(), Rules.COOK_OFF_WIN);
        assertEquals(f.get("keeperStamp").asInt(), Rules.KEEPER_STAMP);
        assertEquals(f.get("calibrationRound").asInt(), Rules.CALIBRATION_ROUND);
    }

    @Test void aiNeverAwardsTheThirdStar() {
        List<Integer> got = new ArrayList<>();
        for (int s : new int[] {0, 1, 2, 3, 4, 99}) got.add(Rules.capAiStars(s));
        assertEquals(List.of(0, 1, 2, 2, 2, 2), got);
    }

    @Test void actionIdsMatchTheTypeScriptEngine() {
        assertEquals("ROOM#R#ROUND#0#GUESS#riya", Rules.ActionId.guess("R", 0, "riya"));
        assertEquals("ROOM#R#ROUND#0#STAMP", Rules.ActionId.stamp("R", 0));
        assertEquals("QUEST#q#LEVEL#2#RUN#1#riya", Rules.ActionId.level("q", 2, 1, "riya"));
        assertEquals("QUEST#q#BOSS#7#RUN#1#STARS#3#riya", Rules.ActionId.boss("q", 7, 1, 3, "riya"));
        assertEquals("QUEST#q#FINISH#RUN#1#riya", Rules.ActionId.finish("q", 1, "riya"));
        assertEquals("QUEST#q#CREATE", Rules.ActionId.createQuest("q"));
    }

    @Test void ledgerReplayGrantsNothing() {
        Ledger l = new Ledger();
        assertEquals(40, l.grant("A", "riya", 40, "level", "t").granted());
        Ledger.Result again = l.grant("A", "riya", 40, "level", "t");
        assertEquals(0, again.granted());
        assertTrue(again.duplicate());
        assertEquals(40, l.xpOf("riya"));
    }

    @Test void twoHundredReplaysAwardOnce() {
        Ledger l = new Ledger();
        int total = 0;
        for (int i = 0; i < 200; i++) total += l.grant("A", "s", 100, "x", "t").granted();
        assertEquals(100, total);
    }
}
