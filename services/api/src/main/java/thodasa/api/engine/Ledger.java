package thodasa.api.engine;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Idempotent XP ledger. In production each grant is a DynamoDB item written with attribute_not_exists, in the same
 * transaction as the user's XP total, so a replayed action grants 0. Here the same contract is a map keyed by action id.
 */
public class Ledger {
    public record Grant(String actionId, String sub, int amount, String reason, String at) {}
    public record Result(int granted, boolean duplicate) {}

    public Map<String, Grant> grants = new LinkedHashMap<>();

    /** Mutates this ledger. Callers work on a copy of the state, so the original stays untouched. */
    public Result grant(String actionId, String sub, int amount, String reason, String now) {
        if (amount <= 0) return new Result(0, false);
        if (grants.containsKey(actionId)) return new Result(0, true);
        grants.put(actionId, new Grant(actionId, sub, amount, reason, now));
        return new Result(amount, false);
    }

    public int xpOf(String sub) {
        int sum = 0;
        for (Grant g : grants.values()) if (g.sub().equals(sub)) sum += g.amount();
        return sum;
    }
}
