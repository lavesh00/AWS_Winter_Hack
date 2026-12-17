package thodasa.api.store;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The only persistence the API uses. Single-table design (PK, SK). Everything that must be atomic goes through
 * {@link #transact}: a room command, its XP grants and its audit rows are written together or not at all.
 */
public interface Store {
    /** Item attributes. Values are String, Long, Double or Boolean. PK and SK are included. */
    Optional<Map<String, Object>> get(String pk, String sk);

    /** Items with this PK and an SK starting with skPrefix, in SK order. */
    List<Map<String, Object>> query(String pk, String skPrefix);

    /** Highest first, from GSI1 (never a Scan): used for the family leaderboard. */
    List<Map<String, Object>> topByXp(String gsi1pk, int limit);

    /** All-or-nothing. Throws {@link ConflictException} when any condition fails and nothing is written. */
    void transact(List<Write> writes);

    class ConflictException extends RuntimeException {
        public ConflictException(String m) { super(m); }
    }

    /** What must be true of the existing item for the write to go ahead. */
    sealed interface Cond permits Any, Absent, Version {}
    record Any() implements Cond {}
    record Absent() implements Cond {}
    /** The item's "v" attribute equals expected. */
    record Version(long expected) implements Cond {}

    sealed interface Write permits Upsert, Delete, GrantXp {}

    /** Set these attributes, creating the item if needed. Other attributes on the item are kept. */
    record Upsert(String pk, String sk, Map<String, Object> attrs, Cond cond) implements Write {}

    record Delete(String pk, String sk) implements Write {}

    /**
     * Idempotent XP: writes XPLEDGER#actionId only if it does not exist, and adds the amount to the member's family total in the
     * same transaction. A repeat fails the transaction, so the caller treats it as "already granted".
     */
    record GrantXp(String familyId, String actionId, String sub, int amount, String reason, String at) implements Write {}

    /**
     * The rules real DynamoDB enforces on a transaction, applied to EVERY store so the in-memory one cannot hide a bug:
     * at most 100 items, and no two writes to the same item. A grant repeated inside one batch is a conflict (already granted).
     * Several grants to the same person are fine: the Dynamo store adds them into one update of that person's total.
     */
    static void checkBatch(List<Write> writes) {
        if (itemCount(writes) > MAX_ITEMS) throw new IllegalArgumentException("a transaction holds at most " + MAX_ITEMS + " items, this one needs " + itemCount(writes));
        java.util.Set<String> keys = new java.util.HashSet<>();
        java.util.Set<String> grants = new java.util.HashSet<>();
        for (Write w : writes) {
            switch (w) {
                case Upsert u -> { if (!keys.add(u.pk() + "|" + u.sk())) throw new IllegalArgumentException("two writes to " + u.pk() + " / " + u.sk() + " in one transaction: DynamoDB rejects that"); }
                case Delete d -> { if (!keys.add(d.pk() + "|" + d.sk())) throw new IllegalArgumentException("two writes to " + d.pk() + " / " + d.sk() + " in one transaction: DynamoDB rejects that"); }
                case GrantXp g -> { if (!grants.add(g.actionId())) throw new ConflictException("already granted: " + g.actionId()); }
            }
        }
    }

    int MAX_ITEMS = 100;

    /** Items DynamoDB counts: one per upsert or delete, and per XP grant one ledger row plus one total per distinct person. */
    static int itemCount(List<Write> writes) {
        int n = 0;
        java.util.Set<String> people = new java.util.HashSet<>();
        for (Write w : writes) {
            switch (w) {
                case Upsert u -> n++;
                case Delete d -> n++;
                case GrantXp g -> { n++; if (people.add(g.familyId() + "|" + g.sub())) n++; }
            }
        }
        return n;
    }

    static Upsert put(String pk, String sk, Map<String, Object> attrs) { return new Upsert(pk, sk, attrs, new Any()); }

    // Key helpers so every module builds keys the same way.
    static String family(String f) { return "FAMILY#" + f; }
    static String xpPk(String f) { return "FAMILY#" + f + "#XP"; }
}
