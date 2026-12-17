package thodasa.api.engine;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Upload gate, consent record, 7-day expiry and delete/revoke. Port of apps/web/src/engine/media.ts. The limits mirror
 * services/pipeline/thodasa/cost_guard.py. Used by the presign route: no consent, no URL.
 */
public final class MediaRules {
    private MediaRules() {}

    public static final long MAX_BYTES = 104_857_600L;
    public static final double MAX_SECONDS = 180;
    public static final int TTL_DAYS = 7;
    public static final String MIME = "video/mp4";
    public static final String CONSENT_VERSION = "2026-12-consent-v1";
    public static final List<String> CONSENT_IDS = List.of("own_or_permission", "hands_only", "processing", "expiry_delete");

    public static class Media {
        public String id;
        public String fileName;
        public String mime;
        public long sizeBytes;
        public double durationSec;
        public String addedBy;
        public String addedAt;
        public String expiresAt;
        public String consentVersion;
        public List<String> consentIds = new ArrayList<>();
        public String status; // ready_to_upload | uploaded | deleted | expired
        public String endedAt;
        public String s3Key;
    }

    public static boolean canUpload(Role r) { return r == Role.KEEPER || r == Role.FAMILY_ADMIN || r == Role.JUDGE_DEMO; }

    public static boolean consentComplete(List<String> ticked) { return ticked != null && ticked.containsAll(CONSENT_IDS); }

    /** Reasons the clip is refused, empty when it is fine. */
    public static List<String> validate(String mime, long sizeBytes, Double durationSec) {
        List<String> reasons = new ArrayList<>();
        if (!MIME.equals(mime)) reasons.add("Only MP4 video is accepted (this is " + (mime == null || mime.isEmpty() ? "an unknown type" : mime) + ").");
        if (sizeBytes <= 0) reasons.add("The file is empty.");
        if (sizeBytes > MAX_BYTES) reasons.add("The file is " + (sizeBytes / 1_048_576) + " MB. The limit is " + (MAX_BYTES / 1_048_576) + " MB.");
        if (durationSec == null || !Double.isFinite(durationSec) || durationSec <= 0) reasons.add("The clip length could not be read.");
        else if (durationSec > MAX_SECONDS) reasons.add("The clip is " + Math.round(durationSec) + " s. The limit is " + (int) MAX_SECONDS + " s.");
        return reasons;
    }

    public static Media register(String name, String mime, long sizeBytes, Double durationSec, Role role, String sub,
                                 List<String> ticked, String id, String now) {
        if (!canUpload(role)) throw new ApiError(403, role + " may not upload. Ask the Keeper.");
        if (!consentComplete(ticked)) throw new ApiError(403, "CONSENT_REQUIRED", "Every consent box must be ticked before a clip can be added.");
        List<String> reasons = validate(mime, sizeBytes, durationSec);
        if (!reasons.isEmpty()) throw new ApiError(sizeBytes > MAX_BYTES ? 413 : 400, String.join(" ", reasons));
        Media m = new Media();
        m.id = id; m.fileName = name; m.mime = mime; m.sizeBytes = sizeBytes; m.durationSec = durationSec; m.addedBy = sub; m.addedAt = now;
        m.expiresAt = Instant.parse(now).plusSeconds(TTL_DAYS * 86_400L).toString();
        m.consentVersion = CONSENT_VERSION; m.consentIds = new ArrayList<>(ticked); m.status = "ready_to_upload";
        return m;
    }

    /** Delete or revoke consent. The tombstone keeps the id and consent proof but not the file name. Idempotent. */
    public static Media remove(Media m, String now) {
        if (!m.status.equals("ready_to_upload") && !m.status.equals("uploaded")) return m;
        m.fileName = ""; m.status = "deleted"; m.endedAt = now;
        return m;
    }

    public static boolean expired(Media m, String now) {
        return (m.status.equals("ready_to_upload") || m.status.equals("uploaded")) && m.expiresAt.compareTo(now) <= 0;
    }

    public static boolean canDelete(Media m, Role role, String sub) { return m.addedBy.equals(sub) || role == Role.KEEPER || role == Role.FAMILY_ADMIN; }
}
