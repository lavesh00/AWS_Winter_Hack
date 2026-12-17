package thodasa.api.aws;

import com.amazonaws.services.lambda.runtime.Context;
import com.amazonaws.services.lambda.runtime.RequestHandler;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPResponse;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.services.bedrockruntime.BedrockRuntimeClient;
import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.polly.PollyClient;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.sns.SnsClient;
import thodasa.api.http.Api;
import thodasa.api.http.Ctx;
import thodasa.api.http.Http;
import thodasa.api.http.Ports;
import thodasa.api.store.DynamoStore;

/**
 * API Gateway (HTTP API, Cognito JWT authorizer) -> this Lambda. Wiring only: every rule lives in the engine and the routes.
 * Environment: TABLE_NAME, RAW_BUCKET, USER_POOL_ID, DEMO_CLIP_KEY (optional); NARRATION_ENABLED + NARRATION_BUCKET (optional voice),
 * GUARDRAIL_ID + GUARDRAIL_VERSION (optional safety check on spoken text), DIGEST_TOPIC_ARN (optional family digest). Region comes from the Lambda runtime.
 */
public class LambdaHandler implements RequestHandler<APIGatewayV2HTTPEvent, APIGatewayV2HTTPResponse> {
    private static final Api API = build();

    private static Api build() {
        var http = UrlConnectionHttpClient.builder();
        S3Client s3 = S3Client.builder().httpClientBuilder(http).build();
        // Narration costs per character, so it only exists when the deployment says so. Otherwise the browser voice is used.
        Map<String, String> env = System.getenv();
        boolean voice = "true".equals(env.get("NARRATION_ENABLED")) && env.get("NARRATION_BUCKET") != null;
        Ports.Narrator narrator = voice
            ? new PollyNarrator(PollyClient.builder().httpClientBuilder(http).build(), s3, S3Presigner.create(), env.get("NARRATION_BUCKET")) : Ports.Narrator.OFF;
        String guardrail = env.getOrDefault("GUARDRAIL_ID", "");
        Ports.TextGuard guard = voice && !guardrail.isBlank()
            ? new BedrockGuard(BedrockRuntimeClient.builder().httpClientBuilder(http).build(), guardrail, env.getOrDefault("GUARDRAIL_VERSION", "DRAFT")) : Ports.TextGuard.NONE;
        String topic = env.getOrDefault("DIGEST_TOPIC_ARN", "");
        Ports.Notifier notifier = topic.isBlank() ? Ports.Notifier.OFF : new SnsNotifier(SnsClient.builder().httpClientBuilder(http).build(), topic);
        Ctx ctx = new Ctx(
            new DynamoStore(DynamoDbClient.builder().httpClientBuilder(http).build(), System.getenv("TABLE_NAME")),
            new S3Uploads(s3, S3Presigner.create(), System.getenv("RAW_BUCKET"), System.getenv().getOrDefault("DEMO_CLIP_KEY", "demo/clip.mp4")),
            new S3Blobs(s3),
            new CognitoDirectory(CognitoIdentityProviderClient.builder().httpClientBuilder(http).build(), System.getenv("USER_POOL_ID")),
            narrator, guard, notifier,
            () -> Instant.now().toString(), () -> UUID.randomUUID().toString());
        return new Api(ctx);
    }

    @Override
    public APIGatewayV2HTTPResponse handleRequest(APIGatewayV2HTTPEvent e, Context context) {
        Http.Response out = API.handle(EventMapper.toRequest(e));
        APIGatewayV2HTTPResponse r = new APIGatewayV2HTTPResponse();
        r.setStatusCode(out.status());
        r.setBody(out.body());
        r.setHeaders(new HashMap<>(out.headers()));
        return r;
    }
}
