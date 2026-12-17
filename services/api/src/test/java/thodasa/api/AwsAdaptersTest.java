package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import com.amazonaws.services.lambda.runtime.events.APIGatewayV2HTTPEvent;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItem;
import thodasa.api.http.Http;
import thodasa.api.store.Store.*;

/** No AWS account here, so these assert the REQUESTS we would send to DynamoDB and how API Gateway events are read. */
class AwsAdaptersTest {
    @Test void groupsAreParsedFromApiGatewayStyleStrings() {
        assertEquals(Set.of("KEEPER", "LEARNER"), thodasa.api.aws.EventMapper.groups("[KEEPER LEARNER]"));
        assertEquals(Set.of("KEEPER"), thodasa.api.aws.EventMapper.groups("KEEPER"));
        assertEquals(Set.of("A", "B"), thodasa.api.aws.EventMapper.groups("[\"A\",\"B\"]"));
        assertTrue(thodasa.api.aws.EventMapper.groups(null).isEmpty());
        assertTrue(thodasa.api.aws.EventMapper.groups("[]").isEmpty());
    }

    @Test void anApiGatewayEventBecomesARequestWithClaimsAndLowercaseHeaders() {
        APIGatewayV2HTTPEvent e = new APIGatewayV2HTTPEvent();
        e.setRawPath("/rooms/ABC123/commands");
        e.setHeaders(Map.of("X-Family-Id", "fam1", "Idempotency-Key", "abcdefgh1"));
        e.setBody("{\"type\":\"REVEAL\"}");
        e.setQueryStringParameters(Map.of("reason", "revoke"));
        var http = APIGatewayV2HTTPEvent.RequestContext.Http.builder().withMethod("POST").build();
        var jwt = APIGatewayV2HTTPEvent.RequestContext.Authorizer.JWT.builder().withClaims(Map.of("sub", "u-1", "cognito:groups", "[KEEPER]")).build();
        e.setRequestContext(APIGatewayV2HTTPEvent.RequestContext.builder().withHttp(http)
            .withAuthorizer(APIGatewayV2HTTPEvent.RequestContext.Authorizer.builder().withJwt(jwt).build()).build());
        Http.Request r = thodasa.api.aws.EventMapper.toRequest(e);
        assertEquals("POST", r.method());
        assertEquals("fam1", r.header("x-family-id"));
        assertEquals("abcdefgh1", r.header("Idempotency-Key"));
        assertEquals("u-1", r.claims().sub());
        assertEquals(Set.of("KEEPER"), r.claims().groups());
        assertEquals("revoke", r.query("reason"));
    }

    @Test void noAuthorizerMeansNoIdentity() {
        APIGatewayV2HTTPEvent e = new APIGatewayV2HTTPEvent();
        e.setRawPath("/quests");
        e.setRequestContext(APIGatewayV2HTTPEvent.RequestContext.builder().withHttp(APIGatewayV2HTTPEvent.RequestContext.Http.builder().withMethod("GET").build()).build());
        assertNull(thodasa.api.aws.EventMapper.toRequest(e).claims());
    }

    @Test void aVersionedUpsertBecomesAConditionalUpdate() {
        List<TransactWriteItem> req = thodasa.api.store.DynamoStoreAccess.toRequest("T", List.of(
            new Upsert("ROOM#X", "STATE", Map.of("doc", "{}", "v", 4L), new Version(3))));
        var u = req.get(0).update();
        assertEquals("T", u.tableName());
        assertEquals("#v = :ev", u.conditionExpression());
        assertEquals("3", u.expressionAttributeValues().get(":ev").n());
        assertTrue(u.updateExpression().startsWith("SET "));
        assertEquals("ROOM#X", u.key().get("PK").s());
    }

    @Test void absentMeansMustNotExistButVersionZeroAlsoAcceptsAnItemTheApiNeverVersioned() {
        var absent = thodasa.api.store.DynamoStoreAccess.toRequest("T", List.of(new Upsert("A", "B", Map.of("x", "1"), new Absent()))).get(0).update();
        assertEquals("attribute_not_exists(PK)", absent.conditionExpression());
        // The pipeline writes a quest item with no version. The Keeper's first edit must not be refused for that.
        var zero = thodasa.api.store.DynamoStoreAccess.toRequest("T", List.of(new Upsert("A", "B", Map.of("x", "1"), new Version(0)))).get(0).update();
        assertEquals("attribute_not_exists(PK) OR attribute_not_exists(#v)", zero.conditionExpression());
        assertEquals("v", zero.expressionAttributeNames().get("#v"));
        assertNull(thodasa.api.store.DynamoStoreAccess.toRequest("T", List.of(new Upsert("A", "B", Map.of("x", "1"), new Any()))).get(0).update().conditionExpression());
    }

    @Test void pollyIsAskedForTheNeuralKajalVoiceInTheRightLanguageAndNothingElse() {
        var hi = thodasa.api.aws.PollyNarrator.request("नमस्ते", "hi");
        assertEquals("Kajal", hi.voiceIdAsString());
        assertEquals("neural", hi.engineAsString());
        assertEquals("hi-IN", hi.languageCodeAsString());
        assertEquals("mp3", hi.outputFormatAsString());
        assertEquals("text", hi.textTypeAsString(), "plain text: no SSML a caller could smuggle in");
        assertEquals("en-IN", thodasa.api.aws.PollyNarrator.request("Add milk", "en").languageCodeAsString());
    }

    @Test void theDigestGoesToOneTopicWithAOneLineSubjectOfLimitedLength() {
        var r = thodasa.api.aws.SnsNotifier.request("arn:aws:sns:ap-south-1:111122223333:digest", "Winter\r\ndigest", "body");
        assertEquals("arn:aws:sns:ap-south-1:111122223333:digest", r.topicArn());
        assertEquals("Winter digest", r.subject());
        assertEquals("body", r.message());
        assertEquals(100, thodasa.api.aws.SnsNotifier.request("arn:x", "x".repeat(300), "b").subject().length());
    }

    @Test void narrationAudioIsStoredByWhatItSays_soRepeatsAreFree() {
        String a = thodasa.api.aws.PollyNarrator.keyFor("पहले घी डालो", "hi");
        assertEquals(a, thodasa.api.aws.PollyNarrator.keyFor("पहले घी डालो", "hi"));
        assertNotEquals(a, thodasa.api.aws.PollyNarrator.keyFor("पहले घी डालो", "en"));
        assertNotEquals(a, thodasa.api.aws.PollyNarrator.keyFor("पहले दूध डालो", "hi"));
        assertTrue(a.startsWith("narration/") && a.endsWith(".mp3"));
    }

    @Test void theGuardrailChecksTheTextAsOutputAndNothingElse() {
        var r = thodasa.api.aws.BedrockGuard.request("gr-1", "3", "stir until thick");
        assertEquals("gr-1", r.guardrailIdentifier());
        assertEquals("3", r.guardrailVersion());
        assertEquals("OUTPUT", r.sourceAsString());
        assertEquals("stir until thick", r.content().get(0).text().text());
    }

    @Test void anXpGrantIsALedgerPutThatMustNotExistPlusAnAddOnTheFamilyTotal() {
        List<TransactWriteItem> req = thodasa.api.store.DynamoStoreAccess.toRequest("T", List.of(new GrantXp("fam", "ROOM#R#ROUND#0#STAMP", "dadi", 50, "Keeper stamp", "t")));
        assertEquals(2, req.size());
        var put = req.get(0).put();
        assertEquals("attribute_not_exists(PK)", put.conditionExpression());
        assertEquals("XPLEDGER#ROOM#R#ROUND#0#STAMP", put.item().get("PK").s());
        var upd = req.get(1).update();
        assertEquals("FAMILY#fam", upd.key().get("PK").s());
        assertEquals("XP#dadi", upd.key().get("SK").s());
        assertTrue(upd.updateExpression().contains("ADD xp :n, GSI1SK :n"));
        assertEquals("FAMILY#fam#XP", upd.expressionAttributeValues().get(":g").s());
    }

    @Test void primaryKeyAttributesAreNeverInTheSetClause() {
        var u = thodasa.api.store.DynamoStoreAccess.toRequest("T", List.of(new Upsert("A", "B", Map.of("PK", "A", "SK", "B", "doc", "{}"), new Any()))).get(0).update();
        assertEquals(1, u.expressionAttributeNames().size());
    }
}
