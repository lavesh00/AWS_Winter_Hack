package thodasa.api.aws;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import thodasa.api.http.Http;

/** API Gateway HTTP API event -> transport-neutral request. No AWS clients here, so it is testable offline. */
public final class EventMapper {
    private EventMapper() {}

    public static Http.Request toRequest(APIGatewayV2HTTPEvent e) {
        Map<String, String> headers = new HashMap<>();
        if (e.getHeaders() != null) e.getHeaders().forEach((k, v) -> headers.put(k.toLowerCase(Locale.ROOT), v));
        String body = e.getBody();
        if (body != null && e.getIsBase64Encoded()) body = new String(java.util.Base64.getDecoder().decode(body), java.nio.charset.StandardCharsets.UTF_8);
        Http.Claims claims = null;
        var auth = e.getRequestContext() == null ? null : e.getRequestContext().getAuthorizer();
        if (auth != null && auth.getJwt() != null && auth.getJwt().getClaims() != null) {
            Map<String, String> c = auth.getJwt().getClaims();
            claims = new Http.Claims(c.get("sub"), groups(c.get("cognito:groups")));
        }
        return new Http.Request(e.getRequestContext().getHttp().getMethod(), e.getRawPath(),
            e.getQueryStringParameters() == null ? Map.of() : e.getQueryStringParameters(), headers, body, claims);
    }

    /** API Gateway renders the groups array as "[KEEPER LEARNER]". */
    public static Set<String> groups(String raw) {
        Set<String> out = new HashSet<>();
        if (raw == null) return out;
        for (String g : raw.replaceAll("[\\[\\]\"]", "").split("[,\\s]+")) if (!g.isBlank()) out.add(g);
        return out;
    }
}
