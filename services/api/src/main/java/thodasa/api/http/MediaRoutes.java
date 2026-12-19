package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import thodasa.api.engine.*;
import thodasa.api.engine.MediaRules.Media;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/** Uploads. No consent, no URL. The raw clip is private, expires in 7 days and can be deleted or consent withdrawn at any time. */
final class MediaRoutes {
    private MediaRoutes() {}

    static final int PUT_SECONDS = 600;

    static void register(Router rt, Ctx c) {
        rt.add("POST", "/quests/presign", (r, p) -> presign(c, r));
        rt.add("POST", "/quests/replay-demo", (r, p) -> replayDemo(c, r));
        rt.add("POST", "/quests/{id}/complete", (r, p) -> complete(c, r, p.get(0)));
        rt.add("GET", "/media", (r, p) -> list(c, r));
        rt.add("DELETE", "/media/{id}", (r, p) -> remove(c, r, p.get(0)));
    }

    static String keyOf(String familyId, String mediaId) { return "uploads/" + familyId + "/" + mediaId + ".mp4"; }

    private static Media load(Ctx c, String familyId, String mediaId) {
        var item = c.store.get(Store.family(familyId), "MEDIA#" + mediaId).orElseThrow(() -> new ApiError(404, "clip not found"));
        return Json.read((String) item.get("doc"), Media.class);
    }

    private static Upsert save(String familyId, Media m, Cond cond) {
        return new Upsert(Store.family(familyId), "MEDIA#" + m.id, Ctx.attrs("doc", Json.write(m), "status", m.status), cond);
    }

    private static Http.Response presign(Ctx c, Http.Request r) {
        Caller me = c.memberFromHeader(r);
        String key = r.header("idempotency-key");
        if (key == null || key.length() < 8) throw new ApiError(400, "Send an Idempotency-Key header of at least 8 characters.");
        JsonNode b = FamilyRoutes.body(r);
        // The same Idempotency-Key always maps to the same clip id, so a retry gets the same record, not a second upload slot.
        String mediaId = UUID.nameUUIDFromBytes((me.familyId() + "|" + me.sub() + "|" + key).getBytes(StandardCharsets.UTF_8)).toString();
        var existing = c.store.get(Store.family(me.familyId()), "MEDIA#" + mediaId);
        Media m;
        if (existing.isPresent()) {
            m = Json.read((String) existing.get().get("doc"), Media.class);
            if (!m.status.equals("ready_to_upload")) throw new ApiError(409, "That upload was already used. Start a new one.");
        } else {
            List<String> consent = new ArrayList<>();
            if (b.has("consent")) for (JsonNode n : b.get("consent")) consent.add(n.asText());
            long size = b.path("sizeBytes").asLong(0);
            Double dur = b.hasNonNull("durationSec") && b.get("durationSec").isNumber() ? b.get("durationSec").asDouble() : null;
            try {
                m = MediaRules.register(FamilyRoutes.str(b, "fileName", 120), FamilyRoutes.str(b, "mime", 40), size, dur, me.role(), me.sub(), consent, mediaId, c.now());
            } catch (ApiError e) {
                c.commit(List.of(c.audit(me, "PRESIGN", false, e.getMessage())));
                throw e;
            }
            m.s3Key = keyOf(me.familyId(), mediaId);
            c.commit(List.of(save(me.familyId(), m, new Absent()), c.audit(me, "PRESIGN", true, mediaId)));
        }
        String url = c.uploads.presignPut(m.s3Key, MediaRules.MIME, m.sizeBytes, PUT_SECONDS);
        return Router.ok(Map.of("mediaId", mediaId, "questId", "q-" + mediaId, "key", m.s3Key, "url", url, "method", "PUT",
            "headers", Map.of("content-type", MediaRules.MIME), "expiresInSeconds", PUT_SECONDS, "clipExpiresAt", m.expiresAt));
    }

    private static Http.Response complete(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        String mediaId = id.startsWith("q-") ? id.substring(2) : id;
        Media m = load(c, me.familyId(), mediaId);
        if (!MediaRules.canDelete(m, me.role(), me.sub())) throw new ApiError(404, "clip not found");
        if (m.status.equals("uploaded")) return Router.accepted(Map.of("questId", "q-" + mediaId, "status", "PROCESSING")); // idempotent
        if (!m.status.equals("ready_to_upload")) throw new ApiError(409, "That clip was deleted or has expired.");
        if (!c.uploads.exists(m.s3Key)) throw new ApiError(409, "The file has not arrived yet. Finish the upload first.");
        m.status = "uploaded";
        // EventBridge (S3 Object Created) is what starts the pipeline. This only records that the client finished.
        c.commit(List.of(save(me.familyId(), m, new Any()), c.audit(me, "UPLOAD_COMPLETE", true, mediaId)));
        return Router.accepted(Map.of("questId", "q-" + mediaId, "status", "PROCESSING"));
    }

    /** Runs the REAL pipeline on the team's own bundled clip: copying it under uploads/ is the same trigger as a live upload. */
    static final String DEMO_NAME = "demo clip (team-owned)";
    static final int DEMO_RUNS_PER_DAY = 3;

    private static Http.Response replayDemo(Ctx c, Http.Request r) {
        Caller me = c.memberFromHeader(r);
        Ctx.require(me, Role.KEEPER, Role.FAMILY_ADMIN, Role.JUDGE_DEMO);
        // Every demo run is a real pipeline run that costs a few cents, so a family gets only a few a day. The result stays on screen after that.
        String since = java.time.Instant.parse(c.now()).minusSeconds(86_400L).toString();
        int today = 0;
        for (Map<String, Object> item : c.store.query(Store.family(me.familyId()), "MEDIA#")) {
            Media prev = Json.read((String) item.get("doc"), Media.class);
            if (DEMO_NAME.equals(prev.fileName) && prev.addedAt != null && prev.addedAt.compareTo(since) > 0) today++;
        }
        if (today >= DEMO_RUNS_PER_DAY) throw new ApiError(429, "RATE_LIMITED", "The demo has already run " + DEMO_RUNS_PER_DAY + " times in the last day. Open the recipe it made, or try again tomorrow.");
        String mediaId = UUID.nameUUIDFromBytes(("demo|" + me.familyId() + "|" + c.ids.get()).getBytes(StandardCharsets.UTF_8)).toString();
        String key = keyOf(me.familyId(), mediaId);
        if (!c.uploads.copyDemo(key)) throw new ApiError(503, "UNAVAILABLE", "No demo clip has been uploaded to this deployment yet.");
        Media m = new Media();
        m.id = mediaId; m.fileName = DEMO_NAME; m.mime = MediaRules.MIME; m.addedBy = me.sub(); m.addedAt = c.now();
        m.expiresAt = java.time.Instant.parse(m.addedAt).plusSeconds(MediaRules.TTL_DAYS * 86_400L).toString();
        m.consentVersion = MediaRules.CONSENT_VERSION; m.consentIds = new ArrayList<>(MediaRules.CONSENT_IDS);
        m.status = "uploaded"; m.s3Key = key;
        c.commit(List.of(save(me.familyId(), m, new Absent()), c.audit(me, "REPLAY_DEMO", true, mediaId)));
        return Router.accepted(Map.of("questId", "q-" + mediaId, "status", "PROCESSING"));
    }

    private static Http.Response list(Ctx c, Http.Request r) {
        Caller me = c.memberFromHeader(r);
        Ctx.require(me, Role.KEEPER, Role.FAMILY_ADMIN, Role.JUDGE_DEMO);
        List<Map<String, Object>> out = new ArrayList<>();
        String now = c.now();
        for (Map<String, Object> item : c.store.query(Store.family(me.familyId()), "MEDIA#")) {
            Media m = Json.read((String) item.get("doc"), Media.class);
            if (MediaRules.expired(m, now)) { m.fileName = ""; m.status = "expired"; m.endedAt = m.expiresAt; }
            out.add(Ctx.attrs("id", m.id, "questId", "q-" + m.id, "fileName", m.fileName, "status", m.status, "sizeBytes", m.sizeBytes,
                "durationSec", m.durationSec, "addedAt", m.addedAt, "expiresAt", m.expiresAt, "consentVersion", m.consentVersion, "endedAt", m.endedAt));
        }
        return Router.ok(Map.of("media", out));
    }

    /** DELETE /media/{id}?reason=revoke withdraws consent. Both remove the file now and keep a tombstone with the consent proof. */
    private static Http.Response remove(Ctx c, Http.Request r, String id) {
        Caller me = c.memberFromHeader(r);
        Media m = load(c, me.familyId(), id);
        if (!MediaRules.canDelete(m, me.role(), me.sub())) throw new ApiError(404, "clip not found");
        boolean revoke = "revoke".equals(r.query("reason"));
        String key = m.s3Key;
        MediaRules.remove(m, c.now());
        c.commit(List.of(save(me.familyId(), m, new Any()), c.audit(me, revoke ? "REVOKE_CONSENT" : "DELETE_MEDIA", true, id)));
        if (key != null) c.uploads.delete(key);
        return Router.ok(Map.of("id", id, "status", m.status));
    }
}
