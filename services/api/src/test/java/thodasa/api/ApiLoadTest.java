package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;
import static thodasa.api.Harness.*;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import thodasa.api.http.Http;
import thodasa.api.store.Store;

/**
 * The "100 to 200 concurrent votes, scored exactly once" check (spec S8). Many learners lock in a guess at the same moment on one
 * room, retrying on a stale-version answer exactly as the app does. Afterwards every learner must have been paid once, no more.
 * Runs over the in-memory store and again over DynamoDB Local, so it exercises the real conditional writes.
 */
class ApiLoadTest {
    static final String Q = "q-sample";
    static final int VOTERS = 120;

    @Test void aHundredAndTwentyLearnersGuessAtOnceAndEveryOneIsScoredExactlyOnce() throws Exception {
        Harness h = new Harness();
        List<Store.Write> seed = new ArrayList<>();
        for (int i = 0; i < VOTERS; i++) seed.add(Store.put("FAMILY#demo", "MEMBER#v" + i, Map.of("sub", "v" + i, "role", "LEARNER", "name", "Voter " + i, "joinedAt", "2026-12-16T10:00:00Z")));
        for (int i = 0; i < seed.size(); i += 50) h.store.transact(seed.subList(i, Math.min(seed.size(), i + 50)));

        String code = h.ok(h.call(DADI, "POST", "/rooms", Map.of("questId", Q))).get("code").asText();
        h.ok(h.cmd(DADI, code, Map.of("type", "OPEN_ROUND")));

        ExecutorService pool = Executors.newFixedThreadPool(32);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<int[]>> work = new ArrayList<>();
        for (int i = 0; i < VOTERS; i++) {
            final int n = i;
            work.add(pool.submit(() -> {
                User u = User.of("v" + n);
                String rung = n % 2 == 0 ? "r2" : "r1"; // half will be exact, half one step away
                String key = "vote-" + n + "-aaaaaaaa";
                go.await();
                int tries = 0, status;
                do {
                    status = h.call(u, "POST", "/rooms/" + code + "/commands", Map.of("type", "SUBMIT_GUESS", "rungId", rung), "idempotency-key", key).status();
                    tries++;
                } while (status == 409 && tries < 400);
                return new int[] {status, tries};
            }));
        }
        go.countDown();
        int totalTries = 0;
        for (Future<int[]> f : work) { int[] r = f.get(240, TimeUnit.SECONDS); assertEquals(200, r[0], "every vote lands"); totalTries += r[1]; }
        pool.shutdown();
        System.out.println("[load] " + VOTERS + " concurrent votes took " + totalTries + " attempts in total (stale ones retried)");

        assertEquals(VOTERS, h.ok(h.call(DADI, "GET", "/rooms/" + code, null)).at("/guessCount").asInt(), "no vote lost or counted twice");

        h.ok(h.cmd(DADI, code, Map.of("type", "SEAL", "rungId", "r2")));
        h.ok(h.cmd(DADI, code, Map.of("type", "REVEAL")));
        for (int i = 0; i < VOTERS; i++) assertEquals(i % 2 == 0 ? 100 : 50, h.xp("v" + i), "voter " + i + " paid exactly once");

        // Replaying every vote with its own key afterwards changes nothing.
        int before = totalXp(h);
        for (int i = 0; i < VOTERS; i += 7) {
            Http.Response r = h.call(User.of("v" + i), "POST", "/rooms/" + code + "/commands", Map.of("type", "SUBMIT_GUESS", "rungId", "r2"), "idempotency-key", "vote-" + i + "-aaaaaaaa");
            assertTrue(r.status() == 200 || r.status() == 409, "a late replay is refused or ignored, never paid: " + r.status());
        }
        assertEquals(before, totalXp(h));
    }

    private static int totalXp(Harness h) {
        int sum = 0;
        for (int i = 0; i < VOTERS; i++) sum += h.xp("v" + i);
        return sum;
    }
}
