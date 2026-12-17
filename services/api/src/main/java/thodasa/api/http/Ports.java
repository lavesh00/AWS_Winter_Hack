package thodasa.api.http;

import java.util.Optional;

/** Everything the API needs from AWS other than the table, as small interfaces. Fakes make the routes testable offline. */
public final class Ports {
    private Ports() {}

    public interface Uploads {
        /** Presigned PUT. The signature pins the content type and exact size, so a different file cannot be sent. */
        String presignPut(String key, String contentType, long sizeBytes, int seconds);
        String presignGet(String key, int seconds);
        boolean exists(String key);
        void delete(String key);
        /** Copy the team's bundled demo clip to `toKey`. False when no demo clip has been uploaded yet. */
        boolean copyDemo(String toKey);
    }

    /** Reads s3:// documents the pipeline wrote (the generated quest JSON). */
    public interface Blobs { Optional<String> readText(String uri); }

    /** Hindi and English step narration. Off unless the deployment switched it on, because it costs per character. */
    public interface Narrator {
        record Audio(String url, boolean synthesized) {}
        boolean enabled();
        /** Audio for exactly this text, cached by content so the same words are only ever synthesized once. `lang` is "hi" or "en". */
        Audio audio(String text, String lang, int seconds);
        Narrator OFF = new Narrator() {
            @Override public boolean enabled() { return false; }
            @Override public Audio audio(String text, String lang, int seconds) { throw new IllegalStateException("narration is off"); }
        };
    }

    /** A safety check on text before it is spoken. Empty = allowed. Implemented with a Bedrock Guardrail when one is configured. */
    public interface TextGuard {
        java.util.Optional<String> blocked(String text);
        TextGuard NONE = t -> java.util.Optional.empty();
    }

    /** Sends a family digest to people who opted in (Amazon SNS in production). Off by default. */
    public interface Notifier {
        boolean enabled();
        void publish(String subject, String body);
        Notifier OFF = new Notifier() {
            @Override public boolean enabled() { return false; }
            @Override public void publish(String subject, String body) { throw new IllegalStateException("digest is off"); }
        };
    }

    /** Keeps the Cognito group in step with the family role. The API's own membership record stays authoritative. */
    public interface Directory { void setRole(String sub, String oldRole, String newRole); }
}
