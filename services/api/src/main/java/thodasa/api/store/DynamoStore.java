package thodasa.api.store;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import software.amazon.awssdk.services.dynamodb.DynamoDbClient;
import software.amazon.awssdk.services.dynamodb.model.*;

/**
 * DynamoDB-backed Store (single table, PK/SK, GSI1 for the leaderboard). Not exercised against real DynamoDB in this repo's
 * tests: the contract is covered by MemoryStore tests, and the request shapes by DynamoStoreRequestTest.
 */
public final class DynamoStore implements Store {
    private final DynamoDbClient ddb;
    private final String table;

    public DynamoStore(DynamoDbClient ddb, String table) { this.ddb = ddb; this.table = table; }

    static AttributeValue av(Object o) {
        if (o instanceof String s) return AttributeValue.builder().s(s).build();
        if (o instanceof Boolean b) return AttributeValue.builder().bool(b).build();
        if (o instanceof Number n) return AttributeValue.builder().n(n.toString()).build();
        throw new IllegalArgumentException("unsupported attribute type " + o.getClass());
    }

    static Object plain(AttributeValue v) {
        if (v.s() != null) return v.s();
        if (v.n() != null) { String n = v.n(); return n.contains(".") ? (Object) Double.valueOf(n) : (Object) Long.valueOf(n); }
        if (v.bool() != null) return v.bool();
        return null;
    }

    static Map<String, Object> plain(Map<String, AttributeValue> item) {
        Map<String, Object> out = new LinkedHashMap<>();
        item.forEach((k, v) -> { Object p = plain(v); if (p != null) out.put(k, p); });
        return out;
    }

    @Override public Optional<Map<String, Object>> get(String pk, String sk) {
        GetItemResponse r = ddb.getItem(GetItemRequest.builder().tableName(table).consistentRead(true)
            .key(Map.of("PK", av(pk), "SK", av(sk))).build());
        return r.hasItem() && !r.item().isEmpty() ? Optional.of(plain(r.item())) : Optional.empty();
    }

    @Override public List<Map<String, Object>> query(String pk, String skPrefix) {
        List<Map<String, Object>> out = new ArrayList<>();
        Map<String, AttributeValue> start = null;
        do {
            QueryRequest.Builder q = QueryRequest.builder().tableName(table).consistentRead(true)
                .keyConditionExpression("PK = :p AND begins_with(SK, :s)")
                .expressionAttributeValues(Map.of(":p", av(pk), ":s", av(skPrefix)));
            if (start != null) q.exclusiveStartKey(start);
            QueryResponse r = ddb.query(q.build());
            r.items().forEach(i -> out.add(plain(i)));
            start = r.hasLastEvaluatedKey() ? r.lastEvaluatedKey() : null;
        } while (start != null);
        return out;
    }

    @Override public List<Map<String, Object>> topByXp(String gsi1pk, int limit) {
        QueryResponse r = ddb.query(QueryRequest.builder().tableName(table).indexName("GSI1")
            .keyConditionExpression("GSI1PK = :p").expressionAttributeValues(Map.of(":p", av(gsi1pk)))
            .scanIndexForward(false).limit(limit).build());
        List<Map<String, Object>> out = new ArrayList<>();
        r.items().forEach(i -> out.add(plain(i)));
        return out;
    }

    /** Builds the TransactWriteItems request. Split out so its shape can be asserted without a live table. */
    static List<TransactWriteItem> toRequest(String table, List<Write> writes) {
        Store.checkBatch(writes);
        List<TransactWriteItem> out = new ArrayList<>();
        // DynamoDB allows one operation per item per transaction, so every grant to the same person becomes ONE update of their total.
        Map<String, GrantXp> firstGrant = new LinkedHashMap<>();
        Map<String, Long> totals = new LinkedHashMap<>();
        for (Write w : writes) {
            switch (w) {
                case Upsert u -> {
                    Map<String, String> names = new LinkedHashMap<>();
                    Map<String, AttributeValue> vals = new LinkedHashMap<>();
                    List<String> sets = new ArrayList<>();
                    int i = 0;
                    for (Map.Entry<String, Object> e : u.attrs().entrySet()) {
                        if (e.getKey().equals("PK") || e.getKey().equals("SK")) continue;
                        names.put("#a" + i, e.getKey()); vals.put(":a" + i, av(e.getValue())); sets.add("#a" + i + " = :a" + i); i++;
                    }
                    if (sets.isEmpty()) { names.put("#a0", "touched"); vals.put(":a0", av(true)); sets.add("#a0 = :a0"); } // an update needs something to set
                    String cond = switch (u.cond()) {
                        case Any a -> null;
                        case Absent a -> "attribute_not_exists(PK)";
                        case Version v -> {
                            names.put("#v", "v");
                            // Version 0 means "never edited through the API": no item yet, or one the pipeline wrote without a version.
                            if (v.expected() == 0) yield "attribute_not_exists(PK) OR attribute_not_exists(#v)";
                            vals.put(":ev", av(v.expected()));
                            yield "#v = :ev";
                        }
                    };
                    Update.Builder b = Update.builder().tableName(table).key(Map.of("PK", av(u.pk()), "SK", av(u.sk())))
                        .updateExpression("SET " + String.join(", ", sets));
                    if (!names.isEmpty()) b.expressionAttributeNames(names);
                    if (!vals.isEmpty()) b.expressionAttributeValues(vals);
                    if (cond != null) b.conditionExpression(cond);
                    out.add(TransactWriteItem.builder().update(b.build()).build());
                }
                case Delete d -> out.add(TransactWriteItem.builder().delete(software.amazon.awssdk.services.dynamodb.model.Delete.builder().tableName(table)
                    .key(Map.of("PK", av(d.pk()), "SK", av(d.sk()))).build()).build());
                case GrantXp g -> {
                    Map<String, AttributeValue> ledger = new HashMap<>();
                    ledger.put("PK", av("XPLEDGER#" + g.actionId())); ledger.put("SK", av("GRANT"));
                    ledger.put("sub", av(g.sub())); ledger.put("familyId", av(g.familyId())); ledger.put("amount", av((long) g.amount()));
                    ledger.put("reason", av(g.reason())); ledger.put("at", av(g.at()));
                    out.add(TransactWriteItem.builder().put(Put.builder().tableName(table).item(ledger)
                        .conditionExpression("attribute_not_exists(PK)").build()).build());
                    String who = g.familyId() + "|" + g.sub();
                    firstGrant.putIfAbsent(who, g);
                    totals.merge(who, (long) g.amount(), Long::sum);
                }
            }
        }
        for (Map.Entry<String, GrantXp> e : firstGrant.entrySet()) {
            GrantXp g = e.getValue();
            // GSI1SK is a number and the sort key of the leaderboard index, so ADD keeps the index in step with xp.
            out.add(TransactWriteItem.builder().update(Update.builder().tableName(table)
                .key(Map.of("PK", av(Store.family(g.familyId())), "SK", av("XP#" + g.sub())))
                .updateExpression("ADD xp :n, GSI1SK :n SET GSI1PK = :g, #s = :sub")
                .expressionAttributeNames(Map.of("#s", "sub"))
                .expressionAttributeValues(Map.of(":n", av(totals.get(e.getKey())), ":g", av(Store.xpPk(g.familyId())), ":sub", av(g.sub())))
                .build()).build());
        }
        return out;
    }

    @Override public void transact(List<Write> writes) {
        if (writes.isEmpty()) return;
        List<TransactWriteItem> req = toRequest(table, writes);
        if (req.size() > 100) throw new IllegalArgumentException("a transaction holds at most 100 items");
        try {
            ddb.transactWriteItems(TransactWriteItemsRequest.builder().transactItems(req).build());
        } catch (TransactionCanceledException e) {
            throw new ConflictException("transaction cancelled: " + e.cancellationReasons().stream().map(r -> String.valueOf(r.code())).toList());
        }
    }
}
