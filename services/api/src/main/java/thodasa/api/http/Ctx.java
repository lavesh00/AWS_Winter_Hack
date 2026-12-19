package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import thodasa.api.engine.*;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/** Shared services and helpers for every route group: identity, family membership, quest loading and audit rows. */
public final class Ctx {
    public final Store store;
    public final Ports.Uploads uploads;
    public final Ports.Blobs blobs;
    public final Ports.Directory directory;
    public final Ports.Narrator narrator;
    public final Ports.TextGuard guard;
    public final Ports.Notifier notifier;
    public final Supplier<String> clock;
    public final Supplier<String> ids;

    public Ctx(Store store, Ports.Uploads uploads, Ports.Blobs blobs, Ports.Directory directory, Supplier<String> clock, Supplier<String> ids) {
        this(store, uploads, blobs, directory, Ports.Narrator.OFF, Ports.TextGuard.NONE, Ports.Notifier.OFF, clock, ids);
    }

    public Ctx(Store store, Ports.Uploads uploads, Ports.Blobs blobs, Ports.Directory directory, Ports.Narrator narrator, Ports.TextGuard guard,
               Ports.Notifier notifier, Supplier<String> clock, Supplier<String> ids) {
        this.notifier = notifier;
        this.store = store; this.uploads = uploads; this.blobs = blobs; this.directory = directory;
        this.narrator = narrator; this.guard = guard; this.clock = clock; this.ids = ids;
    }

    public String now() { return clock.get(); }

    /** The same context with a voice and a text check plugged in (tests and the Lambda wiring). */
    public Ctx withNarration(Ports.Narrator n, Ports.TextGuard g) { return new Ctx(store, uploads, blobs, directory, n, g, notifier, clock, ids); }

    public Ctx withNotifier(Ports.Notifier n) { return new Ctx(store, uploads, blobs, directory, narrator, guard, n, clock, ids); }

    public record Caller(String sub, Role role, String familyId, String name) {
        public Room.Actor actor() { return new Room.Actor(sub, role, familyId); }
    }

    // ---- identity -----------------------------------------------------------------------------------------

    public Http.Claims claims(Http.Request r) {
        if (r.claims() == null || r.claims().sub() == null || r.claims().sub().isBlank()) throw new ApiError(401, "Sign in first.");
        return r.claims();
    }

    /**
     * The role is the family membership record in DynamoDB, and nothing else. That record is written only by this API, so it is
     * the one source of truth. The Cognito group is kept in step as a mirror for other tools, but it is not consulted here: a
     * role change takes effect on the person's very next request, with no need to sign out and in again. Not a member of this
     * family: 404, so nobody learns which families exist.
     */
    public Caller member(Http.Request r, String familyId) {
        Http.Claims c = claims(r);
        Map<String, Object> m = store.get(Store.family(familyId), "MEMBER#" + c.sub()).orElseThrow(() -> new ApiError(404, "family not found"));
        Role role = Role.valueOf((String) m.get("role"));
        return new Caller(c.sub(), role, familyId, (String) m.getOrDefault("name", ""));
    }

    /** Admins and Keepers run the family: they see the invite code, and they can change roles and remove people. */
    public static boolean manages(Caller c) { return c.role() == Role.FAMILY_ADMIN || c.role() == Role.KEEPER; }

    /** Family from the X-Family-Id header, for routes that are not under /families/{f}. */
    public Caller memberFromHeader(Http.Request r) {
        claims(r); // identity first: no token is 401 whatever else is missing
        String f = r.header("x-family-id");
        if (f == null || f.isBlank()) throw new ApiError(400, "Send the family in the X-Family-Id header.");
        return member(r, f);
    }

    public static void require(Caller c, Role... allowed) {
        for (Role a : allowed) if (c.role() == a) return;
        throw new ApiError(403, c.role() + " may not do this.");
    }

    // ---- documents ----------------------------------------------------------------------------------------

    public static Map<String, Object> attrs(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) if (kv[i + 1] != null) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    public record QuestDoc(JsonNode quest, long v, Map<String, Object> item) {}

    /** The working copy if the Keeper has edited it, otherwise the pipeline's output read from S3 (and then kept as the working copy). */
    public QuestDoc loadQuest(String familyId, String questId) {
        Map<String, Object> item = store.get(Store.family(familyId), "QUEST#" + questId).orElseThrow(() -> new ApiError(404, "quest not found"));
        long v = item.get("v") == null ? 0 : ((Number) item.get("v")).longValue();
        if (item.get("doc") instanceof String d) return new QuestDoc(parse(d), v, item);
        Object uri = item.get("questUri");
        if (!(uri instanceof String u)) throw new ApiError(409, "This quest is not ready yet: " + item.getOrDefault("status", "processing"));
        String text = blobs.readText(u).orElseThrow(() -> new ApiError(503, "UNAVAILABLE", "The generated quest could not be read yet. Try again in a moment."));
        return new QuestDoc(parse(text), v, item);
    }

    public Upsert saveQuest(String familyId, String questId, QuestDoc before, JsonNode quest) {
        return new Upsert(Store.family(familyId), "QUEST#" + questId,
            attrs("doc", quest.toString(), "revision", (long) quest.get("revision").asInt(), "status", quest.get("status").asText(), "v", (long) quest.get("revision").asInt()),
            new Version(before.v()));
    }

    public static JsonNode parse(String s) {
        try { return Json.M.readTree(s); } catch (Exception e) { throw new ApiError(500, "INTERNAL", "stored document is not valid JSON"); }
    }

    // ---- audit ---------------------------------------------------------------------------------------------

    /** One row per attempt, allowed or not. The Under the Hood drawer reads these. */
    public Upsert audit(Caller c, String command, boolean allowed, String reason) {
        String at = now();
        return Store.put(Store.family(c.familyId()), "AUDIT#" + at + "#" + ids.get(),
            attrs("at", at, "sub", c.sub(), "role", c.role().name(), "command", command, "allowed", allowed, "reason", reason,
                "ttl", java.time.Instant.parse(at).getEpochSecond() + 30L * 86_400));
    }

    /** Commit, turning a lost race into 409 so the client refetches. */
    public void commit(List<Write> writes) {
        try { store.transact(writes); }
        catch (ConflictException e) { throw new ApiError(409, "STALE", "Someone else changed this at the same moment. Refresh and try again."); }
    }

    public boolean granted(String actionId) { return store.get("XPLEDGER#" + actionId, "GRANT").isPresent(); }

    public Optional<Map<String, Object>> memberItem(String f, String sub) { return store.get(Store.family(f), "MEMBER#" + sub); }
}
