package thodasa.api;

import thodasa.api.store.Store;

/**
 * The same contract, run against the real DynamoStore on DynamoDB Local (a real DynamoDB engine, in this JVM, no AWS account).
 * What it proves: the transactions, condition expressions, GSI leaderboard query and ADD updates behave as the memory store does.
 * What it does not prove: IAM, throttling, or anything that only exists in the AWS Region.
 */
class DynamoStoreLocalTest extends StoreContract {
    @Override Store store() { return DynamoLocal.newStore(); }
}
