package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;
import thodasa.api.engine.*;

class StreaksTest {
    static Set<LocalDate> days(String... d) { Set<LocalDate> s = new HashSet<>(); for (String x : d) s.add(LocalDate.parse(x)); return s; }
    static final LocalDate TODAY = LocalDate.parse("2026-12-16"); // a Wednesday

    @Test void indiaTimeDecidesWhichDayItIs() {
        assertEquals("2026-12-17", Streaks.istDay("2026-12-16T19:00:00Z").toString()); // 00:30 next day in India
        assertEquals("2026-12-16", Streaks.istDay("2026-12-16T18:29:00Z").toString());
        assertEquals(0, Streaks.istHour("2026-12-16T18:30:00Z"));
    }

    @Test void consecutiveDaysCountAndTodayNotYetCookedNeverBreaksIt() {
        assertEquals(3, Streaks.compute(days("2026-12-14", "2026-12-15", "2026-12-16"), TODAY).current());
        var s = Streaks.compute(days("2026-12-13", "2026-12-14", "2026-12-15"), TODAY);
        assertEquals(3, s.current());
        assertFalse(s.cookedToday());
        assertEquals(0, Streaks.compute(days(), TODAY).current());
    }

    @Test void oneMissedDayPerWeekIsForgivenByTheKambalFreeze() {
        // Mon 14 cooked, Tue 15 missed, Wed 16 cooked: bridged.
        var s = Streaks.compute(days("2026-12-14", "2026-12-16"), TODAY);
        assertEquals(2, s.current());
        assertTrue(s.freezeUsedThisWeek());
        assertFalse(s.freezeAvailable());
    }

    @Test void twoMissedDaysInARowBreakItAndTwoMissesInOneWeekCannotBothBeBridged() {
        assertEquals(1, Streaks.compute(days("2026-12-13", "2026-12-16"), TODAY).current()); // 14 and 15 both missed
        // Sat 12 cooked, Sun 13 missed, Mon 14 cooked, Tue 15 missed, Wed 16 cooked. 13 is in the previous ISO week, 15 in this one.
        assertEquals(3, Streaks.compute(days("2026-12-12", "2026-12-14", "2026-12-16"), TODAY).current());
        // Two misses in the SAME week (Mon 14 and Wed 16 missed; 15 and 17 cooked): only one can be bridged, so the run ends at 15.
        assertEquals(2, Streaks.compute(days("2026-12-13", "2026-12-15", "2026-12-17"), LocalDate.parse("2026-12-17")).current());
    }

    @Test void bestStreakIsTheLongestRunEver() {
        var s = Streaks.compute(days("2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-16"), TODAY);
        assertEquals(1, s.current());
        assertEquals(4, s.best());
    }

    @Test void nudgesAreKindAndSilentWhenYouAlreadyCookedToday() {
        assertNull(Streaks.nudge(Streaks.compute(days("2026-12-16"), TODAY)));
        var n = Streaks.nudge(Streaks.compute(days("2026-12-14", "2026-12-15"), TODAY));
        assertTrue(n.en().contains("2-day"));
        assertFalse(n.en().toLowerCase().matches(".*(lose|lost|fail|behind|shame).*"));
        assertNotNull(Streaks.nudge(Streaks.compute(days(), TODAY)));
    }
}
