package thodasa.api.aws;

import java.nio.charset.StandardCharsets;
import java.util.Optional;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import thodasa.api.http.Ports;

/** Reads the quest JSON the pipeline wrote to the processed bucket (s3://bucket/quests/<video>.json). */
public final class S3Blobs implements Ports.Blobs {
    private final S3Client s3;

    public S3Blobs(S3Client s3) { this.s3 = s3; }

    @Override public Optional<String> readText(String uri) {
        if (!uri.startsWith("s3://")) return Optional.empty();
        String rest = uri.substring(5);
        int slash = rest.indexOf('/');
        if (slash < 0) return Optional.empty();
        try {
            return Optional.of(new String(s3.getObjectAsBytes(GetObjectRequest.builder().bucket(rest.substring(0, slash)).key(rest.substring(slash + 1)).build()).asByteArray(), StandardCharsets.UTF_8));
        } catch (NoSuchKeyException e) { return Optional.empty(); }
    }
}
