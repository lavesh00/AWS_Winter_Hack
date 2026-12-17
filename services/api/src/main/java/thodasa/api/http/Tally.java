package thodasa.api.http;

import com.fasterxml.jackson.core.type.TypeReference;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import thodasa.api.engine.Json;
import thodasa.api.store.Store;
import thodasa.api.store.Store.ConflictException;
import thodasa.api.store.Store.Upsert;
import thodasa.api.store.Store.Version;

/**
 * Badge counters. Each counter is a SET of event ids, so repeating a request can never count twice. Written after the main
 * transaction, best effort: a lost race or a failure here can delay a badge but can never touch XP, a score or a rule.
 */
final class Tally {
    private Tally() {}

    static final int CAP = 500;

    static Map<String, Set<String>> read(Ctx c, String f, String sub) {
        return c.store.get(Store.family(f), "TALLY#" + sub).map(m -> parse((String) m.get("doc"))).orElseGet(LinkedHashMap::new);
    }

    private static Map<String, Set<String>> parse(String doc) {
        Map<String, List<String>> raw = Json.read(doc, new TypeReference<Map<String, List<String>>>() {});
        Map<String, Set<String>> out = new LinkedHashMap<>();
        raw.forEach((k, v) -> out.put(k, new LinkedHashSet<>(v)));
        return out;
    }

    /** events: counter key -> event id. */
    static void bump(Ctx c, String f, String sub, Map<String, String> events) {
        try {
            for (int attempt = 0; attempt < 3; attempt++) {
                var item = c.store.get(Store.family(f), "TALLY#" + sub);
                Map<String, Set<String>> t = item.map(m -> parse((String) m.get("doc"))).orElseGet(LinkedHashMap::new);
                long v = item.map(m -> ((Number) m.getOrDefault("v", 0L)).longValue()).orElse(0L);
                boolean changed = false;
                for (var e : events.entrySet()) {
                    Set<String> ids = t.computeIfAbsent(e.getKey(), k -> new LinkedHashSet<>());
                    if (ids.size() < CAP && ids.add(e.getValue())) changed = true;
                }
                if (!changed) return;
                try {
                    c.store.transact(List.of(new Upsert(Store.family(f), "TALLY#" + sub, Ctx.attrs("doc", Json.write(t), "v", v + 1), new Version(v))));
                    return;
                } catch (ConflictException e) { /* someone else updated the counters: read again */ }
            }
        } catch (RuntimeException e) {
            System.err.println("badge counters not updated: " + e);
        }
    }

    static void bump(Ctx c, String f, String sub, String key, String eventId) { bump(c, f, sub, Map.of(key, eventId)); }
}
