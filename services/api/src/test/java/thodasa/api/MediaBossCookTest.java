package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import org.junit.jupiter.api.Test;
import thodasa.api.engine.*;

class MediaBossCookTest {
    static final List<String> ALL = MediaRules.CONSENT_IDS;
    static final String NOW = "2026-12-16T00:00:00Z";

    @Test void uploadNeedsEveryConsentAndAnAllowedRole() {
        assertEquals("CONSENT_REQUIRED", assertThrows(ApiError.class, () ->
            MediaRules.register("a.mp4", "video/mp4", 1000, 30.0, Role.KEEPER, "dadi", ALL.subList(0, 3), "m1", NOW)).code);
        assertEquals(403, assertThrows(ApiError.class, () ->
            MediaRules.register("a.mp4", "video/mp4", 1000, 30.0, Role.LEARNER, "riya", ALL, "m1", NOW)).status);
        MediaRules.Media m = MediaRules.register("a.mp4", "video/mp4", 1000, 30.0, Role.KEEPER, "dadi", ALL, "m1", NOW);
        assertEquals("ready_to_upload", m.status);
        assertEquals("2026-12-23T00:00:00Z", m.expiresAt);
        assertEquals(MediaRules.CONSENT_VERSION, m.consentVersion);
    }

    @Test void clipLimits() {
        assertEquals(413, assertThrows(ApiError.class, () -> MediaRules.register("a.mp4", "video/mp4", MediaRules.MAX_BYTES + 1, 30.0, Role.KEEPER, "d", ALL, "m", NOW)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> MediaRules.register("a.mov", "video/quicktime", 1000, 30.0, Role.KEEPER, "d", ALL, "m", NOW)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> MediaRules.register("a.mp4", "video/mp4", 1000, 181.0, Role.KEEPER, "d", ALL, "m", NOW)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> MediaRules.register("a.mp4", "video/mp4", 1000, null, Role.KEEPER, "d", ALL, "m", NOW)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> MediaRules.register("a.mp4", "video/mp4", 0, 30.0, Role.KEEPER, "d", ALL, "m", NOW)).status);
        assertNotNull(MediaRules.register("a.mp4", "video/mp4", MediaRules.MAX_BYTES, 180.0, Role.KEEPER, "d", ALL, "m", NOW));
    }

    @Test void deleteLeavesATombstoneWithConsentProofAndIsIdempotent() {
        MediaRules.Media m = MediaRules.register("secret.mp4", "video/mp4", 1000, 30.0, Role.KEEPER, "dadi", ALL, "m1", NOW);
        MediaRules.remove(m, "t2");
        assertEquals("deleted", m.status);
        assertEquals("", m.fileName);
        assertEquals(4, m.consentIds.size());
        String snap = Json.write(m);
        MediaRules.remove(m, "t3");
        assertEquals(snap, Json.write(m));
        assertTrue(MediaRules.canDelete(m, Role.KEEPER, "x"));
        assertTrue(MediaRules.canDelete(m, Role.LEARNER, "dadi"));
        assertFalse(MediaRules.canDelete(m, Role.LEARNER, "riya"));
    }

    @Test void expiry() {
        MediaRules.Media m = MediaRules.register("a.mp4", "video/mp4", 1000, 30.0, Role.KEEPER, "d", ALL, "m", NOW);
        assertFalse(MediaRules.expired(m, "2026-12-22T23:59:59Z"));
        assertTrue(MediaRules.expired(m, "2026-12-23T00:00:00Z"));
    }

    // ---- boss ---------------------------------------------------------------------------------------------

    @Test void bossFlowGrantsOnlyImprovements() {
        BossRules.Boss b = new BossRules.Boss();
        assertEquals(409, assertThrows(ApiError.class, () -> BossRules.submitPhoto(b, false, "p.jpg", "image/jpeg", 100, NOW)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> BossRules.submitPhoto(b, true, "p.txt", "text/plain", 100, NOW)).status);
        assertEquals(413, assertThrows(ApiError.class, () -> BossRules.submitPhoto(b, true, "p.jpg", "image/jpeg", 10_485_761, NOW)).status);
        BossRules.Boss s1 = BossRules.submitPhoto(b, true, "p.jpg", "image/jpeg", 100, NOW);
        assertEquals(409, assertThrows(ApiError.class, () -> BossRules.submitPhoto(s1, true, "q.jpg", "image/jpeg", 100, NOW)).status);
        assertEquals(403, assertThrows(ApiError.class, () -> BossRules.review(s1, Role.LEARNER, "riya", 3, NOW)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> BossRules.review(s1, Role.KEEPER, "dadi", 4, NOW)).status);
        BossRules.Boss r1 = BossRules.review(s1, Role.KEEPER, "dadi", 2, NOW);
        assertEquals(100, r1.reviews.get(0).grant());
        BossRules.Boss r2 = BossRules.review(BossRules.submitPhoto(r1, true, "p2.jpg", "image/jpeg", 100, NOW), Role.KEEPER, "dadi", 1, NOW);
        assertEquals(0, r2.reviews.get(1).grant());
        BossRules.Boss r3 = BossRules.review(BossRules.submitPhoto(r2, true, "p3.jpg", "image/jpeg", 100, NOW), Role.KEEPER, "dadi", 3, NOW);
        assertEquals(50, r3.reviews.get(2).grant());
        assertEquals(3, r3.best);
        assertEquals(409, assertThrows(ApiError.class, () -> BossRules.review(r3, Role.KEEPER, "dadi", 3, NOW)).status);
    }

    // ---- cook-along ---------------------------------------------------------------------------------------

    static ObjectNode published() {
        ObjectNode q = QuestRulesTest.sealAll(Fixtures.sampleQuest());
        return QuestRules.publish(QuestRulesTest.dismissAll(q));
    }

    @Test void cookingNeedsAPublishedQuest() {
        assertEquals(409, assertThrows(ApiError.class, () ->
            CookRules.complete(Fixtures.sampleQuest(), new CookRules.Run(), new Ledger(), "q", "riya", 1, 999, NOW)).status);
    }

    @Test void theTimerMustFinishButSlowCooksStillGetBaseXp() {
        ObjectNode q = published();
        JsonNode L = null;
        for (JsonNode l : q.get("levels")) if (l.hasNonNull("timerSec") && l.get("timerSec").asDouble() > 0) { L = l; break; }
        assertNotNull(L, "the sample has a timed step");
        int n = L.get("n").asInt();
        double t = L.get("timerSec").asDouble();
        assertEquals(409, assertThrows(ApiError.class, () -> CookRules.complete(q, new CookRules.Run(), new Ledger(), "q", "riya", n, t * 0.5, NOW)).status);
        Ledger ledger = new Ledger();
        CookRules.Outcome slow = CookRules.complete(q, new CookRules.Run(), ledger, "q", "riya", n, t * 3, NOW); // way over 2x: no combo
        assertEquals(40, slow.granted());
        assertEquals(0, slow.run().onPaceStreak);
    }

    @Test void replayingALevelGrantsNothingTwice() {
        ObjectNode q = published();
        int n = q.get("levels").get(0).get("n").asInt();
        Ledger ledger = new Ledger();
        CookRules.Run run = new CookRules.Run();
        double t = q.get("levels").get(0).hasNonNull("timerSec") ? q.get("levels").get(0).get("timerSec").asDouble() : 0;
        CookRules.Outcome a = CookRules.complete(q, run, ledger, "q", "riya", n, t, NOW);
        CookRules.Outcome b = CookRules.complete(q, a.run(), ledger, "q", "riya", n, t, NOW);
        assertTrue(a.granted() > 0);
        assertEquals(0, b.granted());
        assertEquals(1, b.run().done.size());
    }

    @Test void finishingEveryLevelPaysTheFinishBonusOnce() {
        ObjectNode q = published();
        Ledger ledger = new Ledger();
        CookRules.Run run = new CookRules.Run();
        int total = 0;
        int live = 0;
        for (JsonNode L : q.get("levels")) {
            if (L.get("status").asText().equals("rejected")) continue;
            live++;
            double t = L.hasNonNull("timerSec") ? L.get("timerSec").asDouble() : 0;
            CookRules.Outcome o = CookRules.complete(q, run, ledger, "q", "riya", L.get("n").asInt(), t, NOW);
            run = o.run();
            total += o.granted();
        }
        assertTrue(run.finished);
        assertEquals(live, run.done.size());
        assertEquals(total, ledger.xpOf("riya"));
        assertTrue(ledger.grants.containsKey(Rules.ActionId.finish("q", 1, "riya")));
        assertEquals(Rules.FINISH_QUEST, ledger.grants.get(Rules.ActionId.finish("q", 1, "riya")).amount());
    }
}
