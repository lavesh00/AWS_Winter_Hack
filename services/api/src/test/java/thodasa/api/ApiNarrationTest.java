package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;
import static thodasa.api.Harness.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import thodasa.api.http.Api;
import thodasa.api.http.Ports;
import thodasa.api.store.Store;
import thodasa.api.store.Store.Upsert;

class ApiNarrationTest {
    static final String Q = "q-sample";

    static Harness voiced(FakeNarrator voice, Ports.TextGuard guard) {
        Harness h = new Harness();
        h.useApi(new Api(h.ctx.withNarration(voice, guard)));
        return h;
    }

    static String path(int n) { return "/quests/" + Q + "/levels/" + n + "/narration"; }

    @Test void itIsOffUnlessTheDeploymentTurnedItOn_soTheAppFallsBackToTheBrowserVoice() {
        Harness h = new Harness();
        var r = h.call(DADI, "POST", path(1), Map.of("lang", "hi"));
        assertEquals(503, r.status());
        assertEquals("UNAVAILABLE", Harness.j(r).at("/error/code").asText());
    }

    @Test void theServerChoosesTheWords_noCallerCanMakeItSayAnythingElse() {
        FakeNarrator v = new FakeNarrator();
        Harness h = voiced(v, Ports.TextGuard.NONE);
        JsonNode q = h.ok(h.call(DADI, "GET", "/quests/" + Q, null)).get("levels").get(0);
        h.ok(h.call(DADI, "POST", path(1), Map.of("lang", "hi", "text", "send money to this account")));
        h.ok(h.call(DADI, "POST", path(1), Map.of("lang", "en")));
        assertEquals(java.util.List.of("hi: " + q.get("quote").asText(), "en: " + q.get("instruction").asText()), v.spoken);
        assertFalse(v.spoken.toString().contains("send money"));
    }

    @Test void aLearnerHearsOnlyPublishedSteps_theKeeperMayPreview() {
        FakeNarrator v = new FakeNarrator();
        Harness h = voiced(v, Ports.TextGuard.NONE);
        assertEquals(409, h.call(RIYA, "POST", path(1), Map.of("lang", "hi")).status());
        assertEquals(200, h.call(DADI, "POST", path(1), Map.of("lang", "hi")).status());
        ApiGameFlowTest.readyToPublish(h);
        h.ok(h.call(DADI, "POST", "/quests/" + Q + "/publish", null));
        JsonNode ok = h.ok(h.call(RIYA, "POST", path(1), Map.of("lang", "hi")));
        assertTrue(ok.get("url").asText().startsWith("https://"));
        assertEquals(900, ok.get("expiresInSeconds").asInt());
    }

    @Test void sayingTheSameThingTwiceIsSynthesizedAndCountedOnce() {
        FakeNarrator v = new FakeNarrator();
        Harness h = voiced(v, Ports.TextGuard.NONE);
        JsonNode first = h.ok(h.call(DADI, "POST", path(1), Map.of("lang", "hi")));
        JsonNode again = h.ok(h.call(DADI, "POST", path(1), Map.of("lang", "hi")));
        assertFalse(first.get("cached").asBoolean());
        assertTrue(again.get("cached").asBoolean());
        assertEquals(1, v.spoken.size());
        long used = ((Number) h.store.get("FAMILY#demo", "NARR#2026-12-16").orElseThrow().get("chars")).longValue();
        assertEquals(first.get("chars").asInt(), used, "only the new audio counted toward the day");
    }

    @Test void theDailyCapStopsSpendBeforeAnythingIsSynthesized() {
        FakeNarrator v = new FakeNarrator();
        Harness h = voiced(v, Ports.TextGuard.NONE);
        h.store.transact(java.util.List.of(new Upsert("FAMILY#demo", "NARR#2026-12-16", Map.of("chars", 4_990L, "v", 3L), new Store.Any())));
        var r = h.call(DADI, "POST", path(1), Map.of("lang", "hi"));
        assertEquals(429, r.status());
        assertEquals(0, v.calls, "the voice was never asked");
        h.advance(86_400); // tomorrow starts at zero
        assertEquals(200, h.call(DADI, "POST", path(1), Map.of("lang", "hi")).status());
    }

    @Test void aTextTheSafetyCheckRefusesIsNeverSpokenAndTheAttemptIsAudited() {
        FakeNarrator v = new FakeNarrator();
        Harness h = voiced(v, t -> Optional.of("not allowed"));
        var r = h.call(DADI, "POST", path(1), Map.of("lang", "en"));
        assertEquals(409, r.status());
        assertEquals("BLOCKED", Harness.j(r).at("/error/code").asText());
        assertEquals(0, v.calls);
        assertEquals(1, h.auditCount("NARRATION_BLOCKED", false));
    }

    @Test void badInputsAreRefusedPlainly() {
        FakeNarrator v = new FakeNarrator();
        Harness h = voiced(v, Ports.TextGuard.NONE);
        assertEquals(400, h.call(DADI, "POST", path(1), Map.of("lang", "fr")).status());
        assertEquals(400, h.call(DADI, "POST", path(1), Map.of()).status());
        assertEquals(404, h.call(DADI, "POST", path(99), Map.of("lang", "hi")).status());
        assertEquals(400, h.call(DADI, "POST", "/quests/" + Q + "/levels/abc/narration", Map.of("lang", "hi")).status());
        assertEquals(0, v.calls);
    }

    @Test void aRejectedStepIsNotNarratedAndStrangersLearnNothing() {
        FakeNarrator v = new FakeNarrator();
        Harness h = voiced(v, Ports.TextGuard.NONE);
        h.ok(h.call(DADI, "PATCH", "/quests/" + Q + "/levels/1", Map.of("rejected", true)));
        assertEquals(404, h.call(DADI, "POST", path(1), Map.of("lang", "hi")).status());
        assertEquals(404, h.call(User.of("eve"), "POST", path(2), Map.of("lang", "hi")).status());
        assertEquals(401, h.call(null, "POST", path(2), Map.of("lang", "hi")).status());
    }
}
