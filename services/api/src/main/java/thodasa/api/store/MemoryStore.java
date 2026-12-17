package thodasa.api.store;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

/** In-memory Store for tests and the local dev server. Same contract as DynamoStore, including all-or-nothing transactions. */
public final class MemoryStore implements Store {
    private final TreeMap<String, Map<String, Object>> items = new TreeMap<>();

    private static String k(String pk, String sk) { return pk + "\u0000" + sk; }

    @Override public synchronized Optional<Map<String, Object>> get(String pk, String sk) {
        Map<String, Object> m = items.get(k(pk, sk));
        return m == null ? Optional.empty() : Optional.of(new LinkedHashMap<>(m));
    }

    @Override public synchronized List<Map<String, Object>> query(String pk, String skPrefix) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> m : items.subMap(k(pk, skPrefix), k(pk, skPrefix + "\uffff")).values()) out.add(new LinkedHashMap<>(m));
        return out;
    }

    @Override public synchronized List<Map<String, Object>> topByXp(String gsi1pk, int limit) {
        return items.values().stream().filter(m -> gsi1pk.equals(m.get("GSI1PK")))
            .sorted(Comparator.comparingLong((Map<String, Object> m) -> ((Number) m.get("GSI1SK")).longValue()).reversed())
            .limit(limit).map(m -> (Map<String, Object>) new LinkedHashMap<>(m)).toList();
    }

    @Override public synchronized void transact(List<Write> writes) {
        Store.checkBatch(writes);
        // Pass 1: check every condition against the state as it will be after the earlier writes in this batch.
        TreeMap<String, Map<String, Object>> draft = new TreeMap<>();
        items.forEach((key, v) -> draft.put(key, new LinkedHashMap<>(v)));
        for (Write w : writes) {
            switch (w) {
                case Upsert u -> {
                    Map<String, Object> cur = draft.get(k(u.pk(), u.sk()));
                    switch (u.cond()) {
                        case Absent a -> { if (cur != null) throw new ConflictException(u.pk() + "/" + u.sk() + " already exists"); }
                        case Version v -> {
                            long have = cur == null ? 0 : ((Number) cur.getOrDefault("v", 0L)).longValue();
                            if (have != v.expected()) throw new ConflictException(u.pk() + " is at version " + have + ", expected " + v.expected());
                        }
                        case Any a -> { }
                    }
                    Map<String, Object> next = cur == null ? new LinkedHashMap<>() : cur;
                    next.put("PK", u.pk()); next.put("SK", u.sk());
                    next.putAll(u.attrs());
                    draft.put(k(u.pk(), u.sk()), next);
                }
                case Delete d -> draft.remove(k(d.pk(), d.sk()));
                case GrantXp g -> {
                    String ledgerKey = k("XPLEDGER#" + g.actionId(), "GRANT");
                    if (draft.containsKey(ledgerKey)) throw new ConflictException("XP already granted for " + g.actionId());
                    Map<String, Object> l = new LinkedHashMap<>();
                    l.put("PK", "XPLEDGER#" + g.actionId()); l.put("SK", "GRANT"); l.put("sub", g.sub()); l.put("familyId", g.familyId());
                    l.put("amount", (long) g.amount()); l.put("reason", g.reason()); l.put("at", g.at());
                    draft.put(ledgerKey, l);
                    String xk = k(Store.family(g.familyId()), "XP#" + g.sub());
                    Map<String, Object> x = draft.computeIfAbsent(xk, kk -> new LinkedHashMap<>());
                    x.put("PK", Store.family(g.familyId())); x.put("SK", "XP#" + g.sub()); x.put("sub", g.sub());
                    long total = ((Number) x.getOrDefault("xp", 0L)).longValue() + g.amount();
                    x.put("xp", total); x.put("GSI1PK", Store.xpPk(g.familyId())); x.put("GSI1SK", total);
                }
            }
        }
        items.clear();
        items.putAll(draft);
    }

    public synchronized int size() { return items.size(); }
}
