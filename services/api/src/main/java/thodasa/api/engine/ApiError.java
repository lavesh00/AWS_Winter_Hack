package thodasa.api.engine;

/** Carries an HTTP status. 404 is used for another family's resource, never 403, so existence is not revealed. */
public class ApiError extends RuntimeException {
    public final int status;
    public final String code;

    public ApiError(int status, String message) { this(status, codeFor(status), message); }

    public ApiError(int status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    private static String codeFor(int s) {
        return switch (s) {
            case 400 -> "BAD_REQUEST";
            case 401 -> "UNAUTHENTICATED";
            case 403 -> "FORBIDDEN";
            case 404 -> "NOT_FOUND";
            case 409 -> "CONFLICT";
            case 413 -> "TOO_LARGE";
            case 503 -> "UNAVAILABLE";
            default -> "ERROR";
        };
    }
}
