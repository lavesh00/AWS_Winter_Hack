package thodasa.api.engine;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Dadi Units: a per-family dictionary built ONLY from amounts the Keeper sealed. "thoda sa ghee = 2.5 +/- 0.5 tbsp, 3 samples".
 * Port of apps/web/src/engine/units.ts. No model contributes a number.
 */
public final class Units {
    private Units() {}

    public record Sample(String cueId, String ingredient, double value, String unit) {}
    public record Entry(String key, String cueId, String ingredient, String unit, int samples, double mean, double spread) {}

    public static List<Entry> build(List<Sample> samples) {
        Map<String, List<Sample>> groups = new LinkedHashMap<>();
        for (Sample s : samples) groups.computeIfAbsent(s.cueId() + "|" + (s.ingredient() == null ? "?" : s.ingredient()) + "|" + s.unit(), k -> new ArrayList<>()).add(s);
        List<Entry> out = new ArrayList<>();
        groups.forEach((key, g) -> {
            double sum = 0, min = Double.MAX_VALUE, max = -Double.MAX_VALUE;
            for (Sample s : g) { sum += s.value(); min = Math.min(min, s.value()); max = Math.max(max, s.value()); }
            double mean = Math.round(sum / g.size() * 100.0) / 100.0;
            out.add(new Entry(key, g.get(0).cueId(), g.get(0).ingredient(), g.get(0).unit(), g.size(), mean, (max - min) / 2));
        });
        out.sort(Comparator.comparingInt(Entry::samples).reversed().thenComparing(Entry::key));
        return out;
    }
}
