package thodasa.api.engine;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The weekly family digest, written by plain code from facts the server already holds. No model writes it and it never
 * contains media links, scores of minors compared against each other, or anything that shames. Sent only to people who opted
 * in (an SNS subscription they confirmed themselves).
 */
public final class Digest {
    private Digest() {}

    public record Done(String cook, String titleEn, String titleHi) {}
    public record Top(String name, int xp) {}
    public record Streak(String name, int days) {}
    public record Message(String subject, String en, String hi, List<String> lines) {}

    static String join(List<String> names, String and) {
        if (names.size() == 1) return names.get(0);
        return String.join(", ", names.subList(0, names.size() - 1)) + " " + and + " " + names.get(names.size() - 1);
    }

    public static Message compose(String familyName, String keeperName, List<Done> done, List<Top> top, List<Streak> streaks) {
        String k = keeperName == null || keeperName.isBlank() ? "Dadi" : keeperName;
        List<String> en = new ArrayList<>(), hi = new ArrayList<>();
        Map<String, List<String>> byTitle = new LinkedHashMap<>();
        Map<String, String> titleHi = new LinkedHashMap<>();
        for (Done d : done) {
            byTitle.computeIfAbsent(d.titleEn(), x -> new ArrayList<>()).add(d.cook());
            if (d.titleHi() != null) titleHi.put(d.titleEn(), d.titleHi());
        }
        byTitle.forEach((title, cooks) -> {
            List<String> uniq = cooks.stream().distinct().toList();
            en.add(k + "! " + join(uniq, "and") + (uniq.size() == 1 ? " finished" : " finished") + " your " + title + " this week.");
            hi.add(k + "! " + join(uniq, "और") + " ने इस हफ़्ते आपकी " + titleHi.getOrDefault(title, title) + " पूरी की।");
        });
        if (done.isEmpty()) {
            en.add("No recipe was finished this week. A warm pot is a good reason to cook together.");
            hi.add("इस हफ़्ते कोई रेसिपी पूरी नहीं हुई। साथ में कुछ गरमागरम बनाने का अच्छा मौका है।");
        }
        List<Streak> live = streaks.stream().filter(s -> s.days() >= 2).toList();
        if (!live.isEmpty()) {
            List<String> parts = live.stream().map(s -> s.name() + " (" + s.days() + " days)").toList();
            en.add("Winter streaks going: " + String.join(", ", parts) + ".");
            hi.add("सर्दी की लड़ी जारी है: " + String.join(", ", parts) + "।");
        }
        if (!top.isEmpty()) {
            Top t = top.get(0);
            en.add("Most XP so far: " + t.name() + " with " + t.xp() + ".");
            hi.add("अब तक सबसे ज़्यादा XP: " + t.name() + ", " + t.xp() + "।");
        }
        String subject = "Winter kitchen digest: " + familyName;
        return new Message(subject, String.join("\n", en), String.join("\n", hi), en);
    }
}
