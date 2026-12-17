package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/** The Store contract every implementation must keep: all-or-nothing, version checks, XP granted once. Run against memory AND a real DynamoDB engine. */
abstract class StoreContract {
    /** A fresh, empty store. */
    abstract Store store();

    static Upsert up(String pk, String sk, Cond c, Object... kv) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return new Upsert(pk, sk, m, c);
    }

    @Test void upsertMergesAttributesAndKeepsOthers() {
        Store s = store();
        s.transact(List.of(up("A", "1", new Any(), "x", "one", "y", 2L)));
        s.transact(List.of(up("A", "1", new Any(), "y", 3L)));
        var item = s.get("A", "1").orElseThrow();
        assertEquals("one", item.get("x"));
        assertEquals(3L, item.get("y"));
    }

    @Test void aFailedConditionWritesNothingAtAll() {
        Store s = store();
        s.transact(List.of(up("A", "1", new Any(), "x", "old")));
        assertThrows(ConflictException.class, () -> s.transact(List.of(
            up("A", "2", new Any(), "x", "should not appear"),
            up("A", "1", new Absent(), "x", "boom"))));
        assertTrue(s.get("A", "2").isEmpty(), "the first write rolled back with the second");
        assertEquals("old", s.get("A", "1").orElseThrow().get("x"));
    }

    @Test void versionChecksCatchALostRace() {
        Store s = store();
        s.transact(List.of(up("R", "S", new Absent(), "v", 1L)));
        s.transact(List.of(up("R", "S", new Version(1), "v", 2L)));
        assertThrows(ConflictException.class, () -> s.transact(List.of(up("R", "S", new Version(1), "v", 2L)))); // stale writer
        assertEquals(2L, s.get("R", "S").orElseThrow().get("v"));
        assertThrows(ConflictException.class, () -> s.transact(List.of(up("R", "S", new Version(0), "v", 9L)))); // "must not exist"
    }

    @Test void queryIsPrefixScopedAndOrdered() {
        Store s = store();
        s.transact(List.of(up("F", "QUEST#b", new Any()), up("F", "QUEST#a", new Any()), up("F", "MEMBER#x", new Any()), up("G", "QUEST#z", new Any())));
        assertEquals(List.of("QUEST#a", "QUEST#b"), s.query("F", "QUEST#").stream().map(m -> (String) m.get("SK")).toList());
    }

    @Test void xpIsGrantedOncePerActionEvenAcrossTransactions() {
        Store s = store();
        GrantXp g = new GrantXp("fam", "ROOM#R#ROUND#0#GUESS#riya", "riya", 100, "exact guess", "t");
        s.transact(List.of(g));
        assertThrows(ConflictException.class, () -> s.transact(List.of(g)));
        assertEquals(100L, s.get("FAMILY#fam", "XP#riya").orElseThrow().get("xp"));
    }

    @Test void aDuplicateGrantRollsBackTheWholeBatch() {
        Store s = store();
        s.transact(List.of(new GrantXp("fam", "A", "riya", 10, "r", "t")));
        assertThrows(ConflictException.class, () -> s.transact(List.of(
            new GrantXp("fam", "B", "riya", 50, "r", "t"), new GrantXp("fam", "A", "riya", 10, "r", "t"))));
        assertEquals(10L, s.get("FAMILY#fam", "XP#riya").orElseThrow().get("xp"), "B must not have been paid");
        assertTrue(s.get("XPLEDGER#B", "GRANT").isEmpty());
    }

    @Test void leaderboardIsFamilyScopedAndHighestFirst() {
        Store s = store();
        s.transact(List.of(new GrantXp("f1", "a", "low", 10, "r", "t"), new GrantXp("f1", "b", "high", 90, "r", "t"),
            new GrantXp("f1", "c", "mid", 40, "r", "t"), new GrantXp("f2", "d", "other", 999, "r", "t")));
        assertEquals(List.of("high", "mid", "low"), s.topByXp(Store.xpPk("f1"), 10).stream().map(m -> (String) m.get("sub")).toList());
        assertEquals(2, s.topByXp(Store.xpPk("f1"), 2).size());
    }

    @Test void deleteRemoves() {
        Store s = store();
        s.transact(List.of(up("A", "1", new Any())));
        s.transact(List.of(new Store.Delete("A", "1")));
        assertTrue(s.get("A", "1").isEmpty());
    }

    @Test void severalGrantsToOnePersonInOneBatchAllCountAndAreEachRecorded() {
        Store s = store();
        s.transact(List.of(new GrantXp("fam", "level-7", "riya", 40, "Level 7", "t"), new GrantXp("fam", "finish", "riya", 300, "Finished quest", "t"),
            new GrantXp("fam", "stamp", "dadi", 50, "Stamp", "t")));
        assertEquals(340L, s.get("FAMILY#fam", "XP#riya").orElseThrow().get("xp"));
        assertEquals(50L, s.get("FAMILY#fam", "XP#dadi").orElseThrow().get("xp"));
        assertTrue(s.get("XPLEDGER#level-7", "GRANT").isPresent() && s.get("XPLEDGER#finish", "GRANT").isPresent());
        assertThrows(ConflictException.class, () -> s.transact(List.of(new GrantXp("fam", "finish", "riya", 300, "again", "t")))); // each stays idempotent
        assertEquals(340L, s.get("FAMILY#fam", "XP#riya").orElseThrow().get("xp"));
        assertEquals(List.of("riya", "dadi"), s.topByXp(Store.xpPk("fam"), 5).stream().map(m -> (String) m.get("sub")).toList());
    }

    @Test void twoWritesToOneItemInOneBatchIsRefusedEverywhere_becauseDynamoDbRefusesIt() {
        Store s = store();
        assertThrows(IllegalArgumentException.class, () -> s.transact(List.of(up("A", "1", new Any(), "x", "a"), up("A", "1", new Any(), "y", "b"))));
        assertTrue(s.get("A", "1").isEmpty());
    }

    @Test void anItemTheApiNeverVersionedCountsAsVersionZero() {
        Store s = store();
        s.transact(List.of(up("R", "S", new Any(), "status", "needs_review"))); // what the pipeline writes: no v
        s.transact(List.of(up("R", "S", new Version(0), "v", 2L)));              // the first Keeper edit goes through
        assertThrows(ConflictException.class, () -> s.transact(List.of(up("R", "S", new Version(0), "v", 3L)))); // and only once
    }

    @Test void twoThreadsRacingOneVersionOnlyOneWins() throws Exception {
        Store s = store();
        s.transact(List.of(up("R", "S", new Absent(), "v", 1L)));
        int[] wins = {0};
        Runnable r = () -> {
            try { s.transact(List.of(up("R", "S", new Version(1), "v", 2L))); synchronized (wins) { wins[0]++; } }
            catch (ConflictException ignored) { }
        };
        Thread[] ts = new Thread[16];
        for (int i = 0; i < ts.length; i++) { ts[i] = new Thread(r); ts[i].start(); }
        for (Thread t : ts) t.join();
        assertEquals(1, wins[0]);
    }
}
