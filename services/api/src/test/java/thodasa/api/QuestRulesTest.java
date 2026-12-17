package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import thodasa.api.engine.*;

/** Runs the publish gate against the REAL quest the Python pipeline generated, the same one the web app uses. */
class QuestRulesTest {
    static JsonNode quest() { return Fixtures.sampleQuest(); }

    static ObjectNode sealAll(JsonNode q) {
        ObjectNode cur = (ObjectNode) q;
        int i = 0;
        for (JsonNode a : q.get("andaaz")) cur = QuestRules.seal(cur, a.get("id").asText(), a.get("ladder").get(i++ % 4).get("id").asText(), "dadi", "t");
        return cur;
    }

    static ObjectNode dismissAll(ObjectNode q) {
        ObjectNode cur = q;
        for (JsonNode c : q.get("candidates")) if (c.get("status").asText().equals("suggested")) cur = QuestRules.dismissCandidate(cur, c.get("id").asText());
        return cur;
    }

    @Test void startsClosedWithEveryAmountNamed() {
        JsonNode q = quest();
        QuestRules.Gate g = QuestRules.canPublish(q);
        assertFalse(g.ok());
        assertEquals(q.get("andaaz").size(), g.reasons().stream().filter(r -> r.contains("not sealed by the Keeper")).count());
    }

    @Test void theModelNeverSealedAnything() {
        for (JsonNode a : quest().get("andaaz")) {
            assertTrue(a.get("aiGuess").isNull(), "aiGuess must stay null");
            assertTrue(a.get("keeperSealed").isNull());
        }
    }

    @Test void opensOnlyAfterEveryAmountIsSealedAndEverySuggestionDecided() {
        ObjectNode sealed = sealAll(quest());
        assertFalse(QuestRules.canPublish(sealed).ok());
        assertTrue(String.join(",", QuestRules.canPublish(sealed).reasons()).contains("might be a vague amount"));
        ObjectNode ready = dismissAll(sealed);
        assertTrue(QuestRules.canPublish(ready).ok());
        assertEquals("ready", ready.get("status").asText());
        for (JsonNode L : ready.get("levels")) assertEquals("ready", L.get("status").asText());
    }

    @Test void inputQuestIsNeverMutated() {
        JsonNode q = quest();
        String before = q.toString();
        QuestRules.seal(q, q.get("andaaz").get(0).get("id").asText(), "r1", "dadi", "t");
        assertEquals(before, q.toString());
    }

    @Test void aRungNotOnTheLadderIsRefused() {
        JsonNode q = quest();
        ApiError e = assertThrows(ApiError.class, () -> QuestRules.seal(q, q.get("andaaz").get(0).get("id").asText(), "r9", "dadi", "t"));
        assertEquals(400, e.status);
    }

    @Test void aRejectedStepLeavesTheGate() {
        ObjectNode ready = dismissAll(sealAll(quest()));
        ObjectNode withoutLast = QuestRules.editLevel(ready, 7, new QuestRules.LevelPatch(null, null, null, null, true));
        assertTrue(QuestRules.canPublish(withoutLast).ok());
    }

    @Test void publishChecksTheGateAndThenLocksEverything() {
        JsonNode q = quest();
        assertEquals(409, assertThrows(ApiError.class, () -> QuestRules.publish(q)).status);
        ObjectNode pub = QuestRules.publish(dismissAll(sealAll(q)));
        assertEquals("published", pub.get("status").asText());
        assertEquals(409, assertThrows(ApiError.class, () -> QuestRules.seal(pub, "a01", "r1", "dadi", "t")).status);
        assertEquals(409, assertThrows(ApiError.class, () -> QuestRules.addManualAmount(pub, "kuch", 1, "spoon", null)).status);
        assertEquals(409, assertThrows(ApiError.class, () -> QuestRules.publish(pub)).status);
    }

    @Test void promotingASuggestionMakesAnUnsealedAmountWithNoAiGuess() {
        JsonNode q = quest();
        assertEquals(1, q.get("candidates").size());
        String cid = q.get("candidates").get(0).get("id").asText();
        ObjectNode p = QuestRules.promoteCandidate(q, cid, "spoon", "kaju");
        JsonNode added = p.get("andaaz").get(p.get("andaaz").size() - 1);
        assertEquals("suggested", added.get("origin").asText());
        assertEquals("needs_seal", added.get("status").asText());
        assertTrue(added.get("aiGuess").isNull());
        assertEquals("kaju", added.get("ingredient").asText());
        assertEquals("added", p.get("candidates").get(0).get("status").asText());
        assertEquals(4, added.get("ladder").size());
        assertFalse(QuestRules.canPublish(p).ok()); // the new amount still needs sealing
        assertEquals(404, assertThrows(ApiError.class, () -> QuestRules.promoteCandidate(p, cid, "spoon", null)).status); // not open any more
    }

    @Test void addingAnAmountByHand() {
        JsonNode q = quest();
        ObjectNode p = QuestRules.addManualAmount(q, "ek aadh chammach", 5, "spoon", "cheeni");
        JsonNode added = p.get("andaaz").get(p.get("andaaz").size() - 1);
        assertEquals("keeper_added", added.get("origin").asText());
        assertEquals("cheeni", added.get("ingredient").asText());
        assertEquals(q.get("revision").asInt() + 1, p.get("revision").asInt());
        assertEquals(400, assertThrows(ApiError.class, () -> QuestRules.addManualAmount(q, "  ", 5, "spoon", null)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> QuestRules.addManualAmount(q, "x", 99, "spoon", null)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> QuestRules.addManualAmount(q, "x", 5, "bucket", null)).status);
    }

    @Test void laddersMatchTheSharedFile() {
        JsonNode file = Fixtures.contract("ladders.json");
        for (String kind : QuestRules.ladderKinds()) {
            var l = QuestRules.ladderOf(kind);
            assertEquals(file.get(kind).size(), l.size());
            for (int i = 0; i < l.size(); i++) {
                assertEquals(file.get(kind).get(i).get("label").asText(), l.get(i).label);
                assertEquals("r" + (i + 1), l.get(i).id);
            }
        }
    }
}
