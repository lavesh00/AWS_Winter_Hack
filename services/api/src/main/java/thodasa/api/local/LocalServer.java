package thodasa.api.local;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import thodasa.api.engine.Json;
import thodasa.api.http.*;
import thodasa.api.store.MemoryStore;
import thodasa.api.store.Store;

/**
 * Runs the real API on localhost with in-memory storage, so the web app's live mode can be tried with no AWS account.
 *
 *   mvn -q exec:java -Dexec.mainClass=thodasa.api.local.LocalServer     (or: java -cp target/thodasa-api.jar thodasa.api.local.LocalServer)
 *
 * Sign-in is faked ONLY here: "Authorization: Bearer dev:<sub>:<GROUPS>". The deployed API trusts nothing but a Cognito JWT.
 * Seeded: family "demo" with dadi (KEEPER), riya and kabir (LEARNER), and the sample quest "q-sample". Data is lost on exit.
 */
public final class LocalServer {
    private LocalServer() {}

    public static final String FAMILY = "demo";

    public static Ctx seed(Store store, Fakes.Uploads uploads, Fakes.Blobs blobs, Fakes.Directory dir) throws IOException {
        return seed(store, uploads, blobs, dir, () -> Instant.now().toString(), () -> UUID.randomUUID().toString());
    }

    public static Ctx seed(Store store, Fakes.Uploads uploads, Fakes.Blobs blobs, Fakes.Directory dir,
                           java.util.function.Supplier<String> clock, java.util.function.Supplier<String> ids) throws IOException {
        Ctx ctx = new Ctx(store, uploads, blobs, dir, clock, ids);
        String now = clock.get();
        List<Store.Write> w = new java.util.ArrayList<>();
        w.add(Store.put(Store.family(FAMILY), "META", Ctx.attrs("name", "Demo family (local)", "inviteCode", "DEMO22", "createdAt", now)));
        w.add(Store.put("INVITE#DEMO22", "META", Ctx.attrs("familyId", FAMILY)));
        String[][] people = {{"dadi", "KEEPER", "Dadi"}, {"riya", "LEARNER", "Riya"}, {"kabir", "LEARNER", "Kabir"}, {"admin", "FAMILY_ADMIN", "Admin"}};
        for (String[] p : people) {
            w.add(Store.put(Store.family(FAMILY), "MEMBER#" + p[0], Ctx.attrs("sub", p[0], "role", p[1], "name", p[2], "joinedAt", now)));
            w.add(Store.put("USER#" + p[0], "FAMILY#" + FAMILY, Ctx.attrs("familyId", FAMILY, "role", p[1], "name", "Demo family (local)")));
        }
        Path sample = Path.of(System.getProperty("thodasa.sampleQuest", "../../apps/web/src/data/gajar-halwa.quest.json"));
        if (Files.exists(sample)) {
            w.add(Store.put(Store.family(FAMILY), "QUEST#q-sample", Ctx.attrs("questUri", "s3://local/quests/sample.json", "title", "Gajar ka Halwa", "status", "needs_review", "visualSource", "template", "sourceType", "CURATED_SAMPLE")));
            blobs.docs.put("s3://local/quests/sample.json", Files.readString(sample));
        }
        // Optional, dev only: -Dthodasa.devClip=<an .mp4 on this computer> makes the sample recipe play that real video (never committed).
        if (System.getProperty("thodasa.devClip") != null) {
            var m = new thodasa.api.engine.MediaRules.Media();
            m.id = "sample"; m.fileName = "Halwa.mp4"; m.mime = "video/mp4"; m.sizeBytes = 1; m.durationSec = 59.0; m.addedBy = "dadi"; m.addedAt = now;
            m.expiresAt = Instant.parse(now).plusSeconds(7 * 86_400L).toString(); m.consentVersion = thodasa.api.engine.MediaRules.CONSENT_VERSION;
            m.consentIds = new java.util.ArrayList<>(thodasa.api.engine.MediaRules.CONSENT_IDS); m.status = "uploaded"; m.s3Key = "uploads/" + FAMILY + "/sample.mp4";
            w.add(Store.put(Store.family(FAMILY), "MEDIA#sample", Ctx.attrs("doc", Json.write(m), "status", m.status)));
            uploads.objects.put(m.s3Key, 1L);
        }
        store.transact(w);
        return ctx;
    }

    /** Reads "Bearer dev:<sub>:<GROUP,GROUP>". Anything else has no identity (401). */
    static Http.Claims devClaims(String auth) {
        if (auth == null || !auth.startsWith("Bearer dev:")) return null;
        String[] p = auth.substring("Bearer dev:".length()).split(":", 2);
        var groups = new HashSet<String>();
        if (p.length == 2) for (String g : p[1].split(",")) if (!g.isBlank()) groups.add(g.trim());
        return new Http.Claims(p[0], groups);
    }

    public static void main(String[] args) throws Exception {
        int port = args.length > 0 ? Integer.parseInt(args[0]) : 8787;
        Fakes.Uploads uploads = new Fakes.Uploads("http://localhost:" + port);
        Ctx ctx = seed(new MemoryStore(), uploads, new Fakes.Blobs(), new Fakes.Directory());
        final Api server = new Api(ctx);

        HttpServer http = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        http.createContext("/", ex -> {
            try { handle(ex, server, uploads); }
            catch (Exception e) { e.printStackTrace(); ex.close(); }
        });
        http.setExecutor(Executors.newFixedThreadPool(8));
        http.start();
        System.out.println("Thoda Sa local API on http://localhost:" + port + "  (in-memory, dev sign-in, data is lost on exit)");
    }

    /** A video needs byte ranges to seek. Dev only. */
    private static void serveRange(HttpExchange ex, Path file) throws IOException {
        long size = Files.size(file), from = 0, to = size - 1;
        String range = ex.getRequestHeaders().getFirst("Range");
        if (range != null && range.startsWith("bytes=")) {
            String[] p = range.substring(6).split("-", 2);
            try { if (!p[0].isEmpty()) from = Long.parseLong(p[0]); if (p.length > 1 && !p[1].isEmpty()) to = Math.min(to, Long.parseLong(p[1])); } catch (NumberFormatException ignored) { /* whole file */ }
        }
        long len = to - from + 1;
        ex.getResponseHeaders().set("content-type", "video/mp4");
        ex.getResponseHeaders().set("accept-ranges", "bytes");
        if (range != null) ex.getResponseHeaders().set("content-range", "bytes " + from + "-" + to + "/" + size);
        ex.sendResponseHeaders(range != null ? 206 : 200, len);
        try (var in = Files.newInputStream(file); OutputStream os = ex.getResponseBody()) { in.skipNBytes(from); os.write(in.readNBytes((int) Math.min(len, Integer.MAX_VALUE))); }
        catch (IOException ignored) { /* the player closed early */ }
        ex.close();
    }

    private static void handle(HttpExchange ex, Api api, Fakes.Uploads uploads) throws IOException {
        Map<String, String> cors = Map.of("access-control-allow-origin", "*", "access-control-allow-headers", "authorization,content-type,idempotency-key,x-family-id,if-none-match",
            "access-control-allow-methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS", "access-control-expose-headers", "etag,x-request-id");
        cors.forEach((k, v) -> ex.getResponseHeaders().set(k, v));
        String method = ex.getRequestMethod();
        if (method.equals("OPTIONS")) { ex.sendResponseHeaders(204, -1); ex.close(); return; }
        byte[] in = ex.getRequestBody().readAllBytes();
        String path = ex.getRequestURI().getRawPath();

        if (path.startsWith("/_s3/")) { // the fake bucket: a PUT "uploads" the file, a GET says what it would serve
            String key = java.net.URLDecoder.decode(path.substring(5), StandardCharsets.UTF_8);
            if (method.equals("PUT")) { uploads.objects.put(key, (long) in.length); ex.sendResponseHeaders(200, -1); ex.close(); return; }
            String dev = System.getProperty("thodasa.devClip");
            if (dev != null && key.endsWith("/sample.mp4") && Files.exists(Path.of(dev))) { serveRange(ex, Path.of(dev)); return; }
            byte[] msg = ("fake object " + key).getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(200, msg.length); ex.getResponseBody().write(msg); ex.close(); return;
        }

        Map<String, String> headers = new HashMap<>();
        ex.getRequestHeaders().forEach((k, v) -> headers.put(k.toLowerCase(), v.get(0)));
        Map<String, String> query = new HashMap<>();
        String raw = ex.getRequestURI().getRawQuery();
        if (raw != null) for (String kv : raw.split("&")) { String[] p = kv.split("=", 2); query.put(p[0], p.length > 1 ? java.net.URLDecoder.decode(p[1], StandardCharsets.UTF_8) : ""); }
        Http.Response out = api.handle(new Http.Request(method, path, query, headers, new String(in, StandardCharsets.UTF_8), devClaims(headers.get("authorization"))));
        out.headers().forEach((k, v) -> ex.getResponseHeaders().set(k, v));
        byte[] body = out.body().getBytes(StandardCharsets.UTF_8);
        ex.sendResponseHeaders(out.status(), out.status() == 204 || out.status() == 304 ? -1 : body.length);
        if (body.length > 0 && out.status() != 204 && out.status() != 304) try (OutputStream os = ex.getResponseBody()) { os.write(body); }
        ex.close();
    }
}
