package thodasa.api.engine;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.List;

/**
 * Cook-along progress: level XP with the on-pace combo, and the finish bonus. Port of completeLevel in
 * apps/web/src/store/sandbox.ts. Timer integrity is judged on the server from the times it recorded, never from what the
 * client claims about elapsed time (the API passes its own clock).
 */
public final class CookRules {
    private CookRules() {}

    public static class Run {
        public int n = 1;
        public List<Integer> done = new ArrayList<>();
        public int onPaceStreak;
        public boolean finished;
        /** epoch millis of the server clock when the last step was finished; the cook-off race order is read from this */
        public Long finishedAt;
        /** level number -> epoch millis when the server saw the level start */
        public java.util.Map<Integer, Long> startedAt = new java.util.LinkedHashMap<>();
    }

    public record Outcome(Run run, int granted, int baseGranted) {}

    /** Mutates nothing; returns the new run and which grants were attempted via the ledger. */
    public static Outcome complete(JsonNode quest, Run before, Ledger ledger, String questId, String sub, int n, double elapsedSec, String now) {
        if (!quest.path("status").asText().equals("published")) throw new ApiError(409, "Dadi has not published this quest yet.");
        JsonNode L = null;
        for (JsonNode l : quest.get("levels")) if (l.get("n").asInt() == n) L = l;
        if (L == null || L.path("status").asText().equals("rejected")) throw new ApiError(404, "No such level.");
        Run r = Json.copy(before, Run.class);
        Double timer = L.hasNonNull("timerSec") ? L.get("timerSec").asDouble() : null;
        if (timer != null && timer > 0 && elapsedSec < timer * 0.9) throw new ApiError(409, "Let the timer finish first. Careful cooking is the point.");
        boolean onPace = timer == null || timer <= 0 || elapsedSec <= timer * 2;
        int streak = onPace ? r.onPaceStreak : 0;
        int want = onPace ? Rules.levelXp(streak) : 40;
        int granted = ledger.grant(Rules.ActionId.level(questId, n, r.n, sub), sub, want,
            onPace && streak > 0 ? "Level " + n + " (combo)" : "Level " + n, now).granted();
        boolean already = r.done.contains(n);
        if (!already) r.done.add(n);
        int live = 0;
        for (JsonNode l : quest.get("levels")) if (!l.path("status").asText().equals("rejected")) live++;
        if (!r.finished && r.done.size() >= live) {
            r.finished = true;
            r.finishedAt = java.time.Instant.parse(now).toEpochMilli();
            granted += ledger.grant(Rules.ActionId.finish(questId, r.n, sub), sub, Rules.FINISH_QUEST, "Finished quest", now).granted();
        }
        r.onPaceStreak = already ? r.onPaceStreak : streak + (onPace ? 1 : 0);
        return new Outcome(r, granted, want);
    }
}
