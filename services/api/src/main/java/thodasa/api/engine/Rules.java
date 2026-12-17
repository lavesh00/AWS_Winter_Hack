package thodasa.api.engine;

import java.util.List;

/**
 * Server-authoritative game rules as pure functions. Port of apps/web/src/engine/rules.ts, checked against
 * contracts/engine-vectors.json. Nothing here is ever computed by a model: AI proposes, Dadi decides, code enforces.
 */
public final class Rules {
    private Rules() {}

    public record Rank(int xp, String name) {}
    public record RankInfo(String name, int floor, String nextName, Integer nextAt) {}

    public static final List<Rank> RANKS = List.of(
        new Rank(0, "Hostel Maggi Survivor"), new Rank(300, "Chai Intern"), new Rank(700, "Tadka Scout"),
        new Rank(1300, "Kadhai Apprentice"), new Rank(2100, "Andaaz Master"), new Rank(3200, "Halwa Legend"),
        new Rank(4500, "Khandaani Chef"));

    public static final int CREATE_FAMILY_QUEST = 150;
    public static final int FINISH_QUEST = 300;
    public static final int COOK_OFF_WIN = 200;
    public static final int KEEPER_STAMP = 50;
    public static final int CALIBRATION_ROUND = 60;

    public static RankInfo rankFor(int xp) {
        int idx = 0;
        for (int i = 0; i < RANKS.size(); i++) if (xp >= RANKS.get(i).xp()) idx = i;
        Rank cur = RANKS.get(idx);
        Rank next = idx + 1 < RANKS.size() ? RANKS.get(idx + 1) : null;
        return new RankInfo(cur.name(), cur.xp(), next == null ? null : next.name(), next == null ? null : next.xp());
    }

    /** Ladder distance 0 = exact, 1 = one rung away. Double-or-Nothing doubles only an exact guess. */
    public static int guessXp(int distance, boolean dbl) {
        if (distance == 0) return dbl ? 200 : 100;
        if (distance == 1) return dbl ? 0 : 50;
        return 0;
    }

    public static double combo(int onPaceStreak) { return Math.min(3.0, 1.0 + 0.25 * Math.max(0, onPaceStreak)); }

    public static int levelXp(int onPaceStreak) { return (int) Math.round(40 * combo(onPaceStreak)); }

    public static int bossXp(int stars) { return new int[] {0, 50, 100, 150}[Math.max(0, Math.min(3, stars))]; }

    /** Retries are allowed; XP is only for improvement over the best result so far. */
    public static int bossGrant(int bestStarsBefore, int stars) { return Math.max(0, bossXp(stars) - bossXp(bestStarsBefore)); }

    /** The AI may award at most 2 stars. The 3rd needs the Keeper's tap. */
    public static int capAiStars(int aiStars) { return Math.max(0, Math.min(2, aiStars)); }

    /** Idempotency ids for XP. Same strings as the TypeScript engine, so both sides agree on what a "repeat" is. */
    public static final class ActionId {
        private ActionId() {}
        public static String guess(String room, int round, String sub) { return "ROOM#" + room + "#ROUND#" + round + "#GUESS#" + sub; }
        public static String stamp(String room, int round) { return "ROOM#" + room + "#ROUND#" + round + "#STAMP"; }
        public static String level(String quest, int n, int run, String sub) { return "QUEST#" + quest + "#LEVEL#" + n + "#RUN#" + run + "#" + sub; }
        public static String boss(String quest, int n, int run, int stars, String sub) {
            return "QUEST#" + quest + "#BOSS#" + n + "#RUN#" + run + "#STARS#" + stars + "#" + sub;
        }
        public static String finish(String quest, int run, String sub) { return "QUEST#" + quest + "#FINISH#RUN#" + run + "#" + sub; }
        public static String createQuest(String quest) { return "QUEST#" + quest + "#CREATE"; }
        public static String calibration(String room, int round) { return "ROOM#" + room + "#ROUND#" + round + "#CALIBRATION"; }
    }
}
