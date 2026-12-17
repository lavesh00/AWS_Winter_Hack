package thodasa.api.engine;

import java.util.List;
import java.util.Locale;

/**
 * Dadi Units calibration: the Keeper measures what one of her words really is, using real spoons, and the family dictionary
 * keeps every sample. The numbers come from her measuring, never from a model. A round pays XP once, with a daily ceiling so
 * a script cannot farm it.
 */
public final class Calibration {
    private Calibration() {}

    public static final int PAID_ROUNDS_PER_DAY = 5;
    public static final List<String> UNITS = List.of("tsp", "tbsp", "ml");
    public static final double MAX_ML = 500;

    /** Words worth calibrating first. The Keeper can type any other word she uses. */
    public static final List<String> SUGGESTED = List.of("mutthi", "chutki", "katori", "ek chammach", "thoda sa", "zara sa", "ek pinch", "ek glass");

    public record Clean(String phrase, String ingredient, double value, String unit) {}

    public static String normalizePhrase(String s) { return s == null ? "" : s.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " "); }

    public static Clean validate(String phrase, String ingredient, Double value, String unit) {
        String p = normalizePhrase(phrase);
        if (p.isEmpty() || p.length() > 40) throw new ApiError(400, "Name the word you are measuring (up to 40 letters), for example \"mutthi\".");
        if (value == null || value <= 0) throw new ApiError(400, "Enter how much it really was, more than zero.");
        if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-9) throw new ApiError(400, "Use at most 2 decimals.");
        if (unit == null || !UNITS.contains(unit)) throw new ApiError(400, "Measure with real spoons or a jug: tsp, tbsp or ml.");
        double ml = value * (unit.equals("tbsp") ? 15 : unit.equals("tsp") ? 5 : 1);
        if (ml > MAX_ML) throw new ApiError(400, "That is more than 500 ml. Calibrate a smaller handful.");
        String ing = ingredient == null ? "" : normalizePhrase(ingredient);
        if (ing.length() > 40) throw new ApiError(400, "Ingredient name is too long.");
        return new Clean(p, ing.isEmpty() ? null : ing, value, unit);
    }

    /** XP for this round: paid while under the daily ceiling and not an exact repeat of a sample already taken today. */
    public static boolean paid(int paidToday, boolean repeatToday) { return !repeatToday && paidToday < PAID_ROUNDS_PER_DAY; }
}
