package thodasa.api.engine;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Real-world measures and Keeper-added choices. Port of apps/web/src/engine/measures.ts, run against the same
 * contracts/measures-vectors.json. These sizes are DEFAULTS, not measurements of Dadi's kitchen: a katori is not
 * standardised, so 0.15 L is a typical guess the Keeper overrides with her own.
 */
public final class Measures {
    private Measures() {}

    public static final double DEFAULT_KATORI_L = 0.15;
    public static final double KATORI_MIN_L = 0.05;
    public static final double KATORI_MAX_L = 0.5;
    public static final Set<String> CUSTOM_UNITS = Set.of("tbsp", "tsp", "katori", "ml", "L");
    public static final int MAX_RUNGS = 8;
    private static final double MAX_LITRES = 5;

    public static boolean validKatori(double l) { return Double.isFinite(l) && l >= KATORI_MIN_L && l <= KATORI_MAX_L; }

    /** Litres, or null when the unit is not a volume (a bare pinch or handful has no size). */
    public static Double toLiters(double value, String unit, double katoriL) {
        return switch (unit) {
            case "tbsp" -> value * 15 / 1000;
            case "tsp" -> value * 5 / 1000;
            case "katori" -> value * katoriL;
            case "ml" -> value / 1000;
            case "L" -> value;
            default -> null;
        };
    }

    public record Added(List<Rung> ladder, Rung rung) {}

    /** Text for a number with at most `digits` decimals and no trailing zeros ("6", "0.25"). */
    static String trim(double n, int digits) {
        return BigDecimal.valueOf(n).setScale(digits, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
    }

    /**
     * Add a Keeper-entered choice. Every existing id stays (guesses refer to them), the new rung takes the next free id and is
     * placed by real volume so "one step away" still means the neighbouring amount. Throws IllegalArgumentException with a
     * sentence a person can read.
     */
    public static Added addRung(List<Rung> ladder, double value, String unit, double katoriL) {
        if (unit == null || !CUSTOM_UNITS.contains(unit)) throw new IllegalArgumentException("Choose tbsp, tsp, katori, ml or L.");
        if (!Double.isFinite(value) || value <= 0) throw new IllegalArgumentException("Enter an amount greater than zero.");
        if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) throw new IllegalArgumentException("Use at most two decimal places.");
        if (ladder.size() >= MAX_RUNGS) throw new IllegalArgumentException("A round can have at most " + MAX_RUNGS + " choices.");
        Double liters = toLiters(value, unit, katoriL);
        if (liters == null || liters > MAX_LITRES) throw new IllegalArgumentException("That is more than " + trim(MAX_LITRES, 0) + " L. Check the number and unit.");
        for (Rung r : ladder) {
            Double l = toLiters(r.value, r.unit, katoriL);
            if (l != null && Math.abs(l - liters) < 1e-7) throw new IllegalArgumentException(r.label + " is already a choice.");
        }
        int max = 0;
        for (Rung r : ladder) {
            try { max = Math.max(max, Integer.parseInt(r.id.substring(1))); } catch (RuntimeException ignored) { /* non-numeric id */ }
        }
        Rung rung = new Rung("r" + (max + 1), trim(value, 2) + " " + unit, value, unit, Boolean.TRUE);
        int at = -1;
        for (int i = 0; i < ladder.size(); i++) {
            Double l = toLiters(ladder.get(i).value, ladder.get(i).unit, katoriL);
            if ((l == null ? Double.POSITIVE_INFINITY : l) > liters) { at = i; break; }
        }
        List<Rung> out = new ArrayList<>(ladder);
        if (at == -1) out.add(rung); else out.add(at, rung);
        return new Added(out, rung);
    }
}
