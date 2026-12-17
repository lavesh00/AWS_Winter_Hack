package thodasa.api;

import com.amazonaws.services.dynamodbv2.local.embedded.DynamoDBEmbedded;
import java.util.UUID;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.*;
import thodasa.api.store.DynamoStore;
import thodasa.api.store.Store;

/** One DynamoDB Local engine per test JVM, and a fresh table with the production key schema and GSI1 for every store asked for. */
final class DynamoLocal {
    private static DynamoDbClient client;

    private DynamoLocal() {}

    private static synchronized DynamoDbClient client() {
        if (client == null) client = DynamoDBEmbedded.create().dynamoDbClient();
        return client;
    }

    /** Same shape as the table in infra/lib/thodasa-stack.ts: PK/SK strings, GSI1 = (GSI1PK string, GSI1SK number). */
    static Store newStore() {
        String table = "t" + UUID.randomUUID().toString().replace("-", "");
        client().createTable(CreateTableRequest.builder().tableName(table).billingMode(BillingMode.PAY_PER_REQUEST)
            .attributeDefinitions(
                AttributeDefinition.builder().attributeName("PK").attributeType(ScalarAttributeType.S).build(),
                AttributeDefinition.builder().attributeName("SK").attributeType(ScalarAttributeType.S).build(),
                AttributeDefinition.builder().attributeName("GSI1PK").attributeType(ScalarAttributeType.S).build(),
                AttributeDefinition.builder().attributeName("GSI1SK").attributeType(ScalarAttributeType.N).build())
            .keySchema(KeySchemaElement.builder().attributeName("PK").keyType(KeyType.HASH).build(),
                KeySchemaElement.builder().attributeName("SK").keyType(KeyType.RANGE).build())
            .globalSecondaryIndexes(GlobalSecondaryIndex.builder().indexName("GSI1")
                .keySchema(KeySchemaElement.builder().attributeName("GSI1PK").keyType(KeyType.HASH).build(),
                    KeySchemaElement.builder().attributeName("GSI1SK").keyType(KeyType.RANGE).build())
                .projection(Projection.builder().projectionType(ProjectionType.ALL).build()).build())
            .build());
        return new DynamoStore(client(), table);
    }
}
