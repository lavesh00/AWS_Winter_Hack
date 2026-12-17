package thodasa.api.engine;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/**
 * Seasonal packs. A pack is only a label the Keeper puts on a published quest plus a date window in India time; finishing a
 * tagged quest inside the window earns the pack's badge. Dates repeat every year. The suggested dishes are ideas, not recipes.
 */
public final class Festival {
    private Festival() {}

    public record Window(int fromMonth, int fromDay, int toMonth, int toDay) {
        public boolean contains(LocalDate d) {
            int v = d.getMonthValue() * 100 + d.getDayOfMonth();
            return v >= fromMonth * 100 + fromDay && v <= toMonth * 100 + toDay;
        }
    }

    public record Pack(String id, String name, String nameHi, Window window, String badgeKey, List<String> ideas) {}

    public static final List<Pack> PACKS = List.of(
        new Pack("lohri", "Lohri", "लोहड़ी", new Window(1, 10, 1, 15), "lohri", List.of("Til-gud rewri", "Gajak", "Peanut chikki", "Sarson ka saag")),
        new Pack("sankranti", "Makar Sankranti", "मकर संक्रांति", new Window(1, 12, 1, 17), "sankranti", List.of("Til-gud laddoo", "Pongal", "Khichdi")),
        new Pack("christmas", "Christmas", "क्रिसमस", new Window(12, 20, 12, 27), "christmas", List.of("Plum cake", "Gajar cake", "Hot chocolate")));

    public static Optional<Pack> find(String id) { return PACKS.stream().filter(p -> p.id().equals(id)).findFirst(); }

    public static boolean active(Pack p, LocalDate today) { return p.window().contains(today); }
}
