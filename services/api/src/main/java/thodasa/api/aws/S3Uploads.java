package thodasa.api.aws;

import java.time.Duration;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.*;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;
import thodasa.api.http.Ports;

/** Private raw-video bucket. URLs are short-lived and the PUT signature pins the content type and exact size. */
public final class S3Uploads implements Ports.Uploads {
    private final S3Client s3;
    private final S3Presigner presigner;
    private final String bucket;
    private final String demoKey;

    public S3Uploads(S3Client s3, S3Presigner presigner, String bucket, String demoKey) {
        this.s3 = s3; this.presigner = presigner; this.bucket = bucket; this.demoKey = demoKey;
    }

    @Override public String presignPut(String key, String contentType, long sizeBytes, int seconds) {
        PutObjectRequest put = PutObjectRequest.builder().bucket(bucket).key(key).contentType(contentType).contentLength(sizeBytes).build();
        return presigner.presignPutObject(PutObjectPresignRequest.builder().signatureDuration(Duration.ofSeconds(seconds)).putObjectRequest(put).build()).url().toString();
    }

    @Override public String presignGet(String key, int seconds) {
        return presigner.presignGetObject(GetObjectPresignRequest.builder().signatureDuration(Duration.ofSeconds(seconds))
            .getObjectRequest(GetObjectRequest.builder().bucket(bucket).key(key).build()).build()).url().toString();
    }

    @Override public boolean exists(String key) {
        try { s3.headObject(HeadObjectRequest.builder().bucket(bucket).key(key).build()); return true; }
        catch (NoSuchKeyException e) { return false; }
        catch (S3Exception e) { if (e.statusCode() == 404) return false; throw e; }
    }

    @Override public void delete(String key) { s3.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build()); }

    @Override public boolean copyDemo(String toKey) {
        if (!exists(demoKey)) return false;
        s3.copyObject(CopyObjectRequest.builder().sourceBucket(bucket).sourceKey(demoKey).destinationBucket(bucket).destinationKey(toKey).build());
        return true;
    }
}
