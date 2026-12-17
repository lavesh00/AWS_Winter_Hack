package thodasa.api.engine;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Rasoi Arcade scoring. Plain code, no model. A player pours an amount for a step; it is compared with Dadi's amount for that
 * step (hers if she has verified it, otherwise the AI estimate, and the result says which). The server holds the targets and
 * works out every score, so a client cannot award itself points. Mirrored in apps/web/src/engine/arcade.ts; both run the cases
 * in contracts/arcade-vectors.json.
 */
public final class ArcadeRules {
    private ArcadeRules() {}

    public static final int BASE_XP = 20, BONUS_XP = 40;
    /** A player's pour is "a pour": more than this many litres is a typo or a cheat, not an amount. */
    public static final double MAX_POUR_L = 1.0;

    public record Band(String id, String labelHi, int points) {}
    private static final Band PERFECT = new Band("Perfect", "एकदम सही", 100), SHABAASH = new Band("Shabaash", "शाबाश", 80),
        CLOSE = new Band("Close", "करीब", 50), ANDAAZ = new Band("Andaaz", "अंदाज़ा", 20), FAR = new Band("Far", "दूर", 0);

    /** Relative error against the target: within 10% perfect, 25% shabaash, 50% close, 100% andaaz, beyond that far. Nothing poured is far. */
    public static Band band(double pouredL, double targetL) {
        if (!(pouredL > 0) || !(targetL > 0)) return FAR;
        double e = Math.abs(pouredL - targetL) / targetL;
        if (e <= 0.10 + 1e-9) return PERFECT;
        if (e <= 0.25 + 1e-9) return SHABAASH;
        if (e <= 0.50 + 1e-9) return CLOSE;
        if (e <= 1.00 + 1e-9) return ANDAAZ;
        return FAR;
    }

    /** XP for finishing a recipe: 20 for completing it plus up to 40 for accuracy. Paid once per quest per person. */
    public static int xp(int points, int maxPoints) {
        if (maxPoints <= 0) return BASE_XP;
        return BASE_XP + (int) Math.floor((double) BONUS_XP * Math.max(0, Math.min(points, maxPoints)) / maxPoints);
    }

    /** What an amount is being played against: her sealed rung, else the AI estimate; null when neither exists. */
    public record Target(Rung rung, String source) {}

    public static Target target(JsonNode andaaz) {
        JsonNode sealed = QuestRules.sealedRung(andaaz);
        if (sealed != null) return new Target(Json.M.convertValue(sealed, Rung.class), "dadi");
        if (andaaz.hasNonNull("aiGuess")) {
            String id = andaaz.get("aiGuess").path("rungId").asText("");
            for (JsonNode r : andaaz.get("ladder")) if (r.get("id").asText().equals(id)) return new Target(Json.M.convertValue(r, Rung.class), "ai_estimate");
        }
        return null;
    }
}
