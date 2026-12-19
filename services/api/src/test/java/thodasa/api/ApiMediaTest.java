package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;
import static thodasa.api.Harness.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import thodasa.api.http.Http;

class ApiMediaTest {
    static Http.Response presign(Harness h, User u, Map<String, Object> body, String key) {
        return h.call(u, "POST", "/quests/presign", body, "idempotency-key", key);
    }

    @Test void noConsentNoUrl() {
        Harness h = new Harness();
        Map<String, Object> partial = new HashMap<>(ConsentBody.ok());
        partial.put("consent", ConsentBody.ALL.subList(0, 3));
        Http.Response r = presign(h, DADI, partial, "abcdefgh1");
        assertEquals(403, r.status());
        assertEquals("CONSENT_REQUIRED", j(r).at("/error/code").asText());
        assertFalse(r.body().contains("http://fake"), "no URL leaked");
        assertEquals(1, h.auditCount("PRESIGN", false));
        assertEquals(403, presign(h, RIYA, ConsentBody.ok(), "abcdefgh2").status()); // a Learner may not upload
    }

    @Test void limitsAreEnforcedBeforeAnyUrlExists() {
        Harness h = new Harness();
        Map<String, Object> big = new HashMap<>(ConsentBody.ok()); big.put("sizeBytes", 104_857_601L);
        assertEquals(413, presign(h, DADI, big, "abcdefgh1").status());
        Map<String, Object> mov = new HashMap<>(ConsentBody.ok()); mov.put("mime", "video/quicktime");
        assertEquals(400, presign(h, DADI, mov, "abcdefgh2").status());
        Map<String, Object> long1 = new HashMap<>(ConsentBody.ok()); long1.put("durationSec", 181);
        assertEquals(400, presign(h, DADI, long1, "abcdefgh3").status());
        Map<String, Object> nodur = new HashMap<>(ConsentBody.ok()); nodur.remove("durationSec");
        assertEquals(400, presign(h, DADI, nodur, "abcdefgh4").status());
        assertEquals(400, presign(h, DADI, ConsentBody.ok(), "short").status()); // idempotency key too short
        assertEquals(0, h.store.query("FAMILY#demo", "MEDIA#").size(), "refused requests leave nothing behind");
    }

    @Test void theFullUploadFlowKeepsTheContractShape() {
        Harness h = new Harness();
        JsonNode p = h.ok(presign(h, DADI, ConsentBody.ok(), "abcdefgh1"));
        String key = p.get("key").asText();
        assertTrue(key.matches("uploads/demo/[0-9a-f-]{36}\\.mp4"), key);   // the exact layout the Validate Lambda accepts
        assertEquals("PUT", p.get("method").asText());
        assertEquals("video/mp4", p.at("/headers/content-type").asText());
        assertTrue(p.get("url").asText().contains("size=5000000"), "the signature pins the declared size");
        assertEquals(600, p.get("expiresInSeconds").asInt());
        assertEquals("q-" + p.get("mediaId").asText(), p.get("questId").asText());

        assertEquals(409, h.call(DADI, "POST", "/quests/" + p.get("questId").asText() + "/complete", null).status()); // nothing arrived yet
        h.uploads.objects.put(key, 5_000_000L);
        assertEquals(202, h.call(DADI, "POST", "/quests/" + p.get("questId").asText() + "/complete", null).status());
        assertEquals(202, h.call(DADI, "POST", "/quests/" + p.get("questId").asText() + "/complete", null).status()); // idempotent
        JsonNode list = h.ok(h.call(DADI, "GET", "/media", null)).get("media");
        assertEquals("uploaded", list.get(0).get("status").asText());
        assertEquals(403, h.call(RIYA, "GET", "/media", null).status());

        JsonNode play = h.ok(h.call(RIYA, "GET", "/quests/" + p.get("questId").asText() + "/playback", null));
        assertEquals(900, play.get("expiresInSeconds").asInt());
        assertTrue(play.get("url").asText().contains(key));
    }

    @Test void theRecipeListSaysWhenEachClipWasAddedSoRecipesAreToldApartByTimeNotByAnId() {
        Harness h = new Harness();
        JsonNode p = h.ok(presign(h, DADI, ConsentBody.ok(), "list-key-1"));
        String qid = p.get("questId").asText();
        h.uploads.objects.put(p.get("key").asText(), 5_000_000L);
        assertEquals(202, h.call(DADI, "POST", "/quests/" + qid + "/complete", null).status());
        // what the state machine's Persist step writes when the pipeline finishes: the quest record, carrying its own title
        h.store.transact(java.util.List.of(thodasa.api.store.Store.put(thodasa.api.store.Store.family(thodasa.api.local.LocalServer.FAMILY), "QUEST#" + qid,
            thodasa.api.http.Ctx.attrs("title", "Kheer", "status", "needs_review"))));
        JsonNode mine = null;
        for (JsonNode q : h.ok(h.call(RIYA, "GET", "/quests", null)).get("quests")) if (qid.equals(q.get("questId").asText())) mine = q;
        assertNotNull(mine, "a finished recipe is in the list");
        assertEquals("Kheer", mine.get("title").asText(), "named by the title the pipeline stored, not by its id");
        assertEquals(h.now.get().toString(), mine.get("addedAt").asText(), "and stamped with when its clip was added");
    }

    @Test void theSameIdempotencyKeyIsTheSameClip() {
        Harness h = new Harness();
        JsonNode a = h.ok(presign(h, DADI, ConsentBody.ok(), "same-key-1"));
        JsonNode b = h.ok(presign(h, DADI, ConsentBody.ok(), "same-key-1"));
        assertEquals(a.get("mediaId").asText(), b.get("mediaId").asText());
        assertEquals(1, h.store.query("FAMILY#demo", "MEDIA#").size());
        JsonNode c = h.ok(presign(h, DADI, ConsentBody.ok(), "other-key-1"));
        assertNotEquals(a.get("mediaId").asText(), c.get("mediaId").asText());
    }

    @Test void deleteAndWithdrawRemoveTheFileAndKeepConsentProof() {
        Harness h = new Harness();
        JsonNode p = h.ok(presign(h, DADI, ConsentBody.ok(), "abcdefgh1"));
        String key = p.get("key").asText(), id = p.get("mediaId").asText();
        h.uploads.objects.put(key, 1L);
        h.ok(h.call(DADI, "POST", "/quests/q-" + id + "/complete", null));
        assertEquals(404, h.call(User.of("eve"), "DELETE", "/media/" + id, null).status());
        assertEquals(404, h.call(RIYA, "DELETE", "/media/" + id, null).status()); // not hers to delete: looks like it doesn't exist

        JsonNode r = h.ok(h.call(DADI, "DELETE", "/media/" + id + "?reason=revoke", null));
        assertEquals("deleted", r.get("status").asText());
        assertTrue(h.uploads.deleted.contains(key));
        assertFalse(h.uploads.exists(key));
        assertEquals(1, h.auditCount("REVOKE_CONSENT", true));
        var stored = h.store.get("FAMILY#demo", "MEDIA#" + id).orElseThrow();
        assertTrue(((String) stored.get("doc")).contains("\"fileName\":\"\""), "file name gone");
        assertTrue(((String) stored.get("doc")).contains("own_or_permission"), "consent proof kept");
        assertEquals(200, h.call(DADI, "DELETE", "/media/" + id, null).status()); // idempotent
        assertEquals(404, h.call(DADI, "GET", "/quests/q-" + id + "/playback", null).status());
        assertEquals(409, h.call(DADI, "POST", "/quests/q-" + id + "/complete", null).status());
    }

    @Test void aClipPastSevenDaysIsReportedExpired() {
        Harness h = new Harness();
        JsonNode p = h.ok(presign(h, DADI, ConsentBody.ok(), "abcdefgh1"));
        h.advance(7 * 86_400L + 1);
        JsonNode m = h.ok(h.call(DADI, "GET", "/media", null)).get("media").get(0);
        assertEquals("expired", m.get("status").asText());
        assertTrue(m.get("fileName").asText().isEmpty());
        assertNotNull(p);
    }

    @Test void deletingAQuestRemovesItsClipToo() {
        Harness h = new Harness();
        JsonNode p = h.ok(presign(h, DADI, ConsentBody.ok(), "abcdefgh1"));
        String key = p.get("key").asText(), qid = p.get("questId").asText();
        h.uploads.objects.put(key, 1L);
        h.ok(h.call(DADI, "POST", "/quests/" + qid + "/complete", null));
        h.store.transact(List.of(thodasa.api.store.Store.put("FAMILY#demo", "QUEST#" + qid, Map.of("status", "needs_review", "questUri", "s3://local/x"))));
        assertEquals(403, h.call(RIYA, "DELETE", "/quests/" + qid, null).status());
        assertEquals(204, h.call(DADI, "DELETE", "/quests/" + qid, null).status());
        assertFalse(h.uploads.exists(key));
        assertTrue(h.store.get("FAMILY#demo", "QUEST#" + qid).isEmpty());
        assertEquals(404, h.call(DADI, "DELETE", "/quests/" + qid, null).status());
    }

    @Test void theDemoRunsOnlyAFewTimesADayBecauseEachRunCostsMoney() {
        Harness h = new Harness();
        for (int i = 0; i < 3; i++) { h.ok(h.call(DADI, "POST", "/quests/replay-demo", null)); h.advance(60); }
        assertEquals(429, h.call(DADI, "POST", "/quests/replay-demo", null).status());
        h.advance(24 * 3600);
        h.ok(h.call(DADI, "POST", "/quests/replay-demo", null));   // a day later it works again
    }

    @Test void replayDemoNeedsTheBundledClip() {
        Harness h = new Harness();
        assertEquals(403, h.call(RIYA, "POST", "/quests/replay-demo", null).status());
        JsonNode r = h.ok(h.call(DADI, "POST", "/quests/replay-demo", null));
        assertEquals("PROCESSING", r.get("status").asText());
        String key = h.uploads.objects.keySet().stream().filter(k -> k.startsWith("uploads/demo/")).findFirst().orElseThrow();
        assertTrue(key.endsWith(".mp4"));   // the copy under uploads/ is what triggers the real execution
        h.uploads.demoClipPresent = false;
        Http.Response none = h.call(DADI, "POST", "/quests/replay-demo", null);
        assertEquals(503, none.status());
        assertEquals("/manual", j(none).at("/error/manualPath").asText());
        assertTrue(j(none).at("/error/retryable").asBoolean());
    }
}
