package thodasa.api.engine;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.IsoFields;
import java.util.HashSet;
import java.util.Set;

/**
 * Daily winter cooking streak in India time (IST, UTC+05:30), with one "Kambal Freeze" per week: a single missed day in a
 * calendar week does not break the streak. Cooking means finishing at least one cook-along step that day. Nothing here shames:
 * a missed day only ever produces a gentle nudge.
 */
public final class Streaks {
    private Streaks() {}

    public static final ZoneOffset IST = ZoneOffset.ofHoursMinutes(5, 30);

    public record Result(int current, int best, boolean cookedToday, boolean freezeAvailable, boolean freezeUsedThisWeek) {}

    public static LocalDate istDay(String isoInstant) { return Instant.parse(isoInstant).atOffset(IST).toLocalDate(); }

    public static int istHour(String isoInstant) { return Instant.parse(isoInstant).atOffset(IST).getHour(); }

    private static String week(LocalDate d) { return d.get(IsoFields.WEEK_BASED_YEAR) + "-" + d.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR); }

    private record Walk(int length, Set<String> freezeWeeks) {}

    /** Count cooked days walking back from `from`, bridging at most one missed day per week. */
    private static Walk walk(Set<LocalDate> days, LocalDate from) {
        int n = 0;
        Set<String> frozen = new HashSet<>();
        LocalDate d = from;
        while (true) {
            if (days.contains(d)) { n++; d = d.minusDays(1); continue; }
            // A single miss, with a cooked day just before it, is bridged once per week.
            if (n > 0 && days.contains(d.minusDays(1)) && !frozen.contains(week(d))) { frozen.add(week(d)); d = d.minusDays(1); continue; }
            break;
        }
        return new Walk(n, frozen);
    }

    public static Result compute(Set<LocalDate> days, LocalDate today) {
        boolean cookedToday = days.contains(today);
        // Today is not over yet: not having cooked today never breaks the streak.
        Walk w = walk(days, cookedToday ? today : today.minusDays(1));
        int best = 0;
        for (LocalDate d : days) best = Math.max(best, walk(days, d).length());
        best = Math.max(best, w.length());
        boolean usedThisWeek = w.freezeWeeks().contains(week(today));
        return new Result(w.length(), best, cookedToday, !usedThisWeek, usedThisWeek);
    }

    public record Nudge(String en, String hi) {}

    /** A kind reminder, or null when there is nothing to say. Never mentions failure, loss or other people's scores. */
    public static Nudge nudge(Result s) {
        if (s.cookedToday()) return null;
        if (s.current() >= 2)
            return new Nudge("Your " + s.current() + "-day winter streak is waiting. One small step today keeps it warm.",
                "आपकी " + s.current() + " दिन की सर्दी की लड़ी इंतज़ार कर रही है। आज एक छोटा सा कदम काफ़ी है।");
        if (s.current() == 1) return new Nudge("You cooked yesterday. Come back for one step today?", "कल आपने पकाया था। आज एक कदम और?");
        return new Nudge("A pot of something warm is a good idea. Start with one step.", "कुछ गरमागरम बनाने का मन है? एक कदम से शुरू कीजिए।");
    }
}
