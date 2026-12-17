package thodasa.api.store;

import java.util.List;
import software.amazon.awssdk.services.dynamodb.model.TransactWriteItem;

public final class DynamoStoreAccess {
    private DynamoStoreAccess() {}
    public static List<TransactWriteItem> toRequest(String table, List<Store.Write> writes) { return DynamoStore.toRequest(table, writes); }
}
