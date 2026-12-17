package thodasa.api.engine;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Cousin Cook-Off: 2 to 6 learners cook the same published quest and the Keeper judges. The server records when each one
 * finished (so the race order is a fact), but the WINNER is the Keeper's decision: taste is hers to judge, not a clock's.
 * XP: the winner earns 200 and any finished cook can get one "Shabaash" stamp (+50). Each is granted once.
 */
public final class CookOff {
    private CookOff() {}

    public static final int MIN = 2, MAX = 6;
    public static final int WIN_XP = Rules.COOK_OFF_WIN;
    public static final int STAMP_XP = 50;

    public static class State {
        public String id;
        public String questId;
        public String createdBy;
        public String createdAt;
        public List<String> entrants = new ArrayList<>();
        public String status = "OPEN";          // OPEN | JUDGED
        public String winner;
        public List<String> stamped = new ArrayList<>();
        public String judgedAt;
    }

    public static State create(String id, String questId, String by, List<String> entrants, String now) {
        if (entrants == null || entrants.stream().distinct().count() != entrants.size()) throw new ApiError(400, "Each cook can enter once.");
        if (entrants.size() < MIN || entrants.size() > MAX) throw new ApiError(400, "A cook-off needs " + MIN + " to " + MAX + " cooks.");
        State s = new State();
        s.id = id; s.questId = questId; s.createdBy = by; s.createdAt = now; s.entrants = new ArrayList<>(entrants);
        return s;
    }

    /** `finished` lists who has finished the quest. */
    public static State judge(State before, String winner, List<String> stamps, List<String> finished, String now) {
        if (!before.status.equals("OPEN")) throw new ApiError(409, "This cook-off has already been judged.");
        if (!before.entrants.contains(winner)) throw new ApiError(400, "The winner must be one of the cooks in this cook-off.");
        if (!finished.contains(winner)) throw new ApiError(409, "The winner has not finished the recipe yet.");
        List<String> st = stamps == null ? List.of() : stamps;
        for (String s : st) {
            if (!before.entrants.contains(s)) throw new ApiError(400, "Only cooks in this cook-off can get a stamp.");
            if (!finished.contains(s)) throw new ApiError(409, "A stamp goes to a cook who finished the recipe.");
        }
        State s = Json.copy(before, State.class);
        s.status = "JUDGED"; s.winner = winner; s.judgedAt = now;
        s.stamped = new ArrayList<>(st.stream().distinct().toList());
        return s;
    }

    public static Map<String, String> actionIds(State s) {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("win", "COOKOFF#" + s.id + "#WIN#" + s.winner);
        for (String x : s.stamped) m.put("stamp:" + x, "COOKOFF#" + s.id + "#STAMP#" + x);
        return m;
    }
}
