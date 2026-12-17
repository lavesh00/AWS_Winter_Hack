package thodasa.api.engine;

import java.util.ArrayList;
import java.util.List;

/**
 * Dadi Approval: the boss step after the last level. The cook submits a photo, only the Keeper scores it. No model scores
 * anything here: aiStars is always null, and if a Bedrock path is ever added its value must pass {@link Rules#capAiStars}.
 */
public final class BossRules {
    private BossRules() {}

    public record Pending(String name, String at) {}
    public record Review(int stars, String by, String at, int grant) {}

    public static class Boss {
        public Pending pending;
        public int best;
        public List<Review> reviews = new ArrayList<>();
    }

    public static Boss submitPhoto(Boss b, boolean finished, String name, String mime, long sizeBytes, String at) {
        if (!finished) throw new ApiError(409, "Finish every step first. The photo check comes last.");
        if (mime == null || !mime.startsWith("image/")) throw new ApiError(400, "Choose a photo (JPEG or PNG).");
        if (sizeBytes <= 0 || sizeBytes > 10_485_760) throw new ApiError(413, "The photo must be under 10 MB.");
        if (b.pending != null) throw new ApiError(409, "A photo is already waiting for Dadi.");
        Boss out = Json.copy(b, Boss.class);
        out.pending = new Pending(name, at);
        return out;
    }

    /** Returns the new state; the XP to grant is the last review's grant. */
    public static Boss review(Boss b, Role role, String sub, int stars, String at) {
        if (role != Role.KEEPER) throw new ApiError(403, "Only the Keeper can give stars.");
        if (b.pending == null) throw new ApiError(409, "There is no photo waiting.");
        if (stars < 0 || stars > 3) throw new ApiError(400, "Stars are 0, 1, 2 or 3.");
        Boss out = Json.copy(b, Boss.class);
        out.reviews.add(new Review(stars, sub, at, Rules.bossGrant(b.best, stars)));
        out.pending = null;
        out.best = Math.max(b.best, stars);
        return out;
    }
}
