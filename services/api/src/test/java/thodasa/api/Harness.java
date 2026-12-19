package thodasa.api;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import thodasa.api.engine.Json;
import thodasa.api.http.*;
import thodasa.api.local.Fakes;
import thodasa.api.local.LocalServer;
import thodasa.api.store.MemoryStore;
import thodasa.api.store.Store;

/** The real router over an in-memory table, fake S3 and a clock the test controls. Seeded like the local dev server. */
final class Harness {
    /** In-memory by default. With -Dthodasa.test.store=dynamo the same tests run over the real DynamoStore on DynamoDB Local. */
    final Store store = "dynamo".equals(System.getProperty("thodasa.test.store")) ? DynamoLocal.newStore() : new MemoryStore();
    final Fakes.Uploads uploads = new Fakes.Uploads("http://fake");
    final Fakes.Blobs blobs = new Fakes.Blobs();
    final Fakes.Directory dir = new Fakes.Directory();
    final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-16T10:00:00Z"));
    final AtomicInteger n = new AtomicInteger();
    Api api;
    final Ctx ctx;
    final AtomicInteger keys = new AtomicInteger();

    Harness() {
        try {
            ctx = LocalServer.seed(store, uploads, blobs, dir, () -> now.get().toString(), () -> UUID.nameUUIDFromBytes(("id" + n.incrementAndGet()).getBytes()).toString());
        } catch (IOException e) { throw new IllegalStateException(e); }
        api = new Api(ctx);
    }

    /** Swap in an Api built from a context with a voice plugged in. */
    void useApi(Api next) { this.api = next; }

    void advance(long seconds) { now.set(now.get().plus(Duration.ofSeconds(seconds))); }

    /** A signed-in person. Groups default to everything the dev server would grant, so role checks come from the family record. */
    record User(String sub, Set<String> groups) {
        static User of(String sub) { return new User(sub, Set.of("KEEPER", "FAMILY_ADMIN", "LEARNER")); }
        static User bare(String sub) { return new User(sub, Set.of()); }
        static User with(String sub, String... groups) { return new User(sub, Set.of(groups)); }
    }

    static final User DADI = User.of("dadi"), RIYA = User.of("riya"), KABIR = User.of("kabir"), ADMIN = User.of("admin");

    Http.Response call(User u, String method, String path, Object body, String... headers) {
        Map<String, String> h = new HashMap<>();
        h.put("x-family-id", LocalServer.FAMILY);
        for (int i = 0; i < headers.length; i += 2) h.put(headers[i].toLowerCase(), headers[i + 1]);
        return call(u, method, path, body, h);
    }

    Http.Response call(User u, String method, String path, Object body, Map<String, String> headers) {
        String q = null;
        int i = path.indexOf('?');
        Map<String, String> query = new HashMap<>();
        if (i >= 0) { for (String kv : path.substring(i + 1).split("&")) { String[] p = kv.split("="); query.put(p[0], p.length > 1 ? p[1] : ""); } path = path.substring(0, i); }
        Http.Claims claims = u == null ? null : new Http.Claims(u.sub(), new HashSet<>(u.groups()));
        return api.handle(new Http.Request(method, path, query, headers, body == null ? null : body instanceof String s ? s : Json.write(body), claims));
    }

    /** A command with a fresh idempotency key. */
    Http.Response cmd(User u, String code, Map<String, Object> body) {
        return call(u, "POST", "/rooms/" + code + "/commands", body, "idempotency-key", "key-" + keys.incrementAndGet() + "-xxxxxxxx");
    }

    static JsonNode j(Http.Response r) {
        try { return Json.M.readTree(r.body().isEmpty() ? "{}" : r.body()); } catch (Exception e) { throw new AssertionError(r.body(), e); }
    }

    JsonNode ok(Http.Response r) {
        if (r.status() >= 300) throw new AssertionError("expected success, got " + r.status() + ": " + r.body());
        return j(r);
    }

    int xp(String sub) {
        return store.get("FAMILY#" + LocalServer.FAMILY, "XP#" + sub).map(m -> ((Number) m.get("xp")).intValue()).orElse(0);
    }

    long auditCount(String command, boolean allowed) { return auditCount(LocalServer.FAMILY, command, allowed); }

    long auditCount(String familyId, String command, boolean allowed) {
        return store.query("FAMILY#" + familyId, "AUDIT#").stream().filter(a -> command.equals(a.get("command")) && allowed == (Boolean) a.get("allowed")).count();
    }
}
