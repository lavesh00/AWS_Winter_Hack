package thodasa.api.local;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import thodasa.api.http.Ports;

/** Offline stand-ins for S3 and Cognito. Used by the tests and the local dev server, never by the Lambda. */
public final class Fakes {
    private Fakes() {}

    public static final class Uploads implements Ports.Uploads {
        public final Map<String, Long> objects = new HashMap<>();
        public final List<String> deleted = new ArrayList<>();
        public boolean demoClipPresent = true;
        private final String base;

        public Uploads(String base) { this.base = base; }

        @Override public String presignPut(String key, String contentType, long sizeBytes, int seconds) { return base + "/_s3/" + key + "?put&size=" + sizeBytes + "&ttl=" + seconds; }
        @Override public String presignGet(String key, int seconds) { return base + "/_s3/" + key + "?get&ttl=" + seconds; }
        @Override public boolean exists(String key) { return objects.containsKey(key); }
        @Override public void delete(String key) { objects.remove(key); deleted.add(key); }
        @Override public boolean copyDemo(String toKey) { if (!demoClipPresent) return false; objects.put(toKey, 1L); return true; }
    }

    public static final class Blobs implements Ports.Blobs {
        public final Map<String, String> docs = new HashMap<>();
        @Override public Optional<String> readText(String uri) { return Optional.ofNullable(docs.get(uri)); }
    }

    public static final class Directory implements Ports.Directory {
        public final List<String> calls = new ArrayList<>();
        @Override public void setRole(String sub, String oldRole, String newRole) { calls.add(sub + ":" + oldRole + "->" + newRole); }
    }
}
