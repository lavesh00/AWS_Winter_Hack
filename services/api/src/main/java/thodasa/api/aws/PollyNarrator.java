package thodasa.api.aws;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.core.sync.ResponseTransformer;
import software.amazon.awssdk.services.polly.PollyClient;
import software.amazon.awssdk.services.polly.model.*;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.*;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import thodasa.api.http.Ports;

/** Amazon Polly, Kajal (neural, bilingual hi-IN / en-IN). Audio is stored by a hash of its words, so repeats cost nothing. */
public final class PollyNarrator implements Ports.Narrator {
    private final PollyClient polly;
    private final S3Client s3;
    private final S3Presigner presigner;
    private final String bucket;

    public PollyNarrator(PollyClient polly, S3Client s3, S3Presigner presigner, String bucket) {
        this.polly = polly; this.s3 = s3; this.presigner = presigner; this.bucket = bucket;
    }

    @Override public boolean enabled() { return true; }

    public static String keyFor(String text, String lang) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest((lang + "|kajal-neural|" + text).getBytes(StandardCharsets.UTF_8));
            return "narration/" + HexFormat.of().formatHex(h) + ".mp3";
        } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    public static SynthesizeSpeechRequest request(String text, String lang) {
        return SynthesizeSpeechRequest.builder().engine(Engine.NEURAL).voiceId(VoiceId.KAJAL)
            .languageCode(lang.equals("hi") ? LanguageCode.HI_IN : LanguageCode.EN_IN)
            .outputFormat(OutputFormat.MP3).textType(TextType.TEXT).text(text).build();
    }

    @Override public Audio audio(String text, String lang, int seconds) {
        String key = keyFor(text, lang);
        boolean had = exists(key);
        if (!had) {
            byte[] mp3 = polly.synthesizeSpeech(request(text, lang), ResponseTransformer.toBytes()).asByteArray();
            s3.putObject(PutObjectRequest.builder().bucket(bucket).key(key).contentType("audio/mpeg").build(), RequestBody.fromBytes(mp3));
        }
        String url = presigner.presignGetObject(GetObjectPresignRequest.builder().signatureDuration(Duration.ofSeconds(seconds))
            .getObjectRequest(GetObjectRequest.builder().bucket(bucket).key(key).build()).build()).url().toString();
        return new Audio(url, !had);
    }

    private boolean exists(String key) {
        try { s3.headObject(HeadObjectRequest.builder().bucket(bucket).key(key).build()); return true; }
        catch (NoSuchKeyException e) { return false; }
        catch (S3Exception e) { if (e.statusCode() == 404) return false; throw e; }
    }
}
