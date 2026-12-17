package thodasa.api.http;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import thodasa.api.engine.ApiError;
import thodasa.api.engine.Json;

/** Tiny method + path router. "{name}" matches one path segment and is passed to the handler in order. */
public final class Router {
    public interface Handler { Http.Response handle(Http.Request r, List<String> params); }

    private record Route(String method, Pattern pattern, Handler handler) {}

    private final List<Route> routes = new ArrayList<>();

    public void add(String method, String template, Handler h) {
        routes.add(new Route(method, Pattern.compile("^" + template.replaceAll("\\{[^/}]+}", "([^/]+)") + "/?$"), h));
    }

    public Http.Response dispatch(Http.Request r) {
        boolean pathKnown = false;
        for (Route route : routes) {
            Matcher m = route.pattern().matcher(r.path());
            if (!m.matches()) continue;
            pathKnown = true;
            if (!route.method().equals(r.method())) continue;
            List<String> params = new ArrayList<>();
            for (int i = 1; i <= m.groupCount(); i++) params.add(java.net.URLDecoder.decode(m.group(i), java.nio.charset.StandardCharsets.UTF_8));
            return route.handler().handle(r, params);
        }
        throw new ApiError(pathKnown ? 405 : 404, pathKnown ? "METHOD_NOT_ALLOWED" : "NOT_FOUND", pathKnown ? "That method is not allowed here." : "No such route.");
    }

    // ---- response helpers ---------------------------------------------------------------------------------

    public static Http.Response ok(Object body) { return json(200, body); }
    public static Http.Response created(Object body) { return json(201, body); }
    public static Http.Response accepted(Object body) { return json(202, body); }
    public static Http.Response noContent() { return new Http.Response(204, ""); }

    public static Http.Response json(int status, Object body) {
        String s = body instanceof String str ? str : Json.write(body);
        return new Http.Response(status, s, java.util.Map.of("content-type", "application/json"));
    }

    public static Http.Response error(ApiError e, String requestId) {
        java.util.Map<String, Object> err = new java.util.LinkedHashMap<>();
        err.put("code", e.code);
        err.put("message", e.getMessage());
        err.put("retryable", e.status == 503 || e.code.equals("STALE"));
        if (e.status == 503) err.put("manualPath", "/manual");
        return json(e.status, java.util.Map.of("error", err, "requestId", requestId));
    }
}
