package thodasa.api.http;

import java.util.LinkedHashMap;
import java.util.Map;
import thodasa.api.engine.ApiError;

/**
 * The whole API as one function: Request in, Response out. The Lambda handler and the local dev server both call this, so what
 * runs on a laptop is what runs on AWS (only the Store and ports differ).
 */
public final class Api {
    private final Router router = new Router();
    private final Ctx ctx;

    public Api(Ctx ctx) {
        this.ctx = ctx;
        FamilyRoutes.register(router, ctx);
        MediaRoutes.register(router, ctx);   // before QuestRoutes: "/quests/presign" must not be read as "/quests/{id}"
        QuestRoutes.register(router, ctx);
        RoomRoutes.register(router, ctx);
        CookRoutes.register(router, ctx);
        NarrationRoutes.register(router, ctx);
        CalibrationRoutes.register(router, ctx);
        ArcadeRoutes.register(router, ctx);
        LiveRoutes.register(router, ctx);
        ProgressRoutes.register(router, ctx);
    }

    public Http.Response handle(Http.Request req) {
        // A browser's CORS preflight carries no token, so API Gateway lets OPTIONS through unauthenticated (see the stack).
        // Answer it here with an empty 204, before any routing: it reads nothing and the CORS headers are added by the gateway.
        if ("OPTIONS".equalsIgnoreCase(req.method())) return new Http.Response(204, "", Map.of("cache-control", "no-store"));
        String requestId = ctx.ids.get();
        Http.Response out;
        try {
            out = router.dispatch(req);
        } catch (ApiError e) {
            out = Router.error(e, requestId);
        } catch (RuntimeException e) {
            // Never leak internals. The stack trace goes to the log, the caller gets a request id to quote.
            System.err.println("[" + requestId + "] unhandled: " + e);
            e.printStackTrace(System.err);
            out = Router.error(new ApiError(500, "INTERNAL", "Something went wrong on our side. Quote request id " + requestId + "."), requestId);
        }
        Map<String, String> h = new LinkedHashMap<>(out.headers());
        h.put("x-request-id", requestId);
        h.put("cache-control", "no-store");
        return new Http.Response(out.status(), out.body(), h);
    }
}
