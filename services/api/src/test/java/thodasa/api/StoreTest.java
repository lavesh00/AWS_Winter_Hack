package thodasa.api;

import thodasa.api.store.MemoryStore;
import thodasa.api.store.Store;

/** The contract against the in-memory store used by the local server and the HTTP tests. */
class StoreTest extends StoreContract {
    @Override Store store() { return new MemoryStore(); }
}
