package thodasa.api.http;

import java.util.Map;
import java.util.Set;

/** Transport-neutral request and response, so the Lambda and the local dev server share every route. */
public final class Http {
    private Http() {}

    /** Verified token claims. Null when the request carried no valid token (API Gateway rejects those before us). */
    public record Claims(String sub, Set<String> groups) {}

    /** Header names are lower-case. */
    public record Request(String method, String path, Map<String, String> query, Map<String, String> headers, String body, Claims claims) {
        public String header(String name) { return headers == null ? null : headers.get(name.toLowerCase()); }
        public String query(String name) { return query == null ? null : query.get(name); }
    }

    public record Response(int status, String body, Map<String, String> headers) {
        public Response(int status, String body) { this(status, body, Map.of()); }
    }
}
