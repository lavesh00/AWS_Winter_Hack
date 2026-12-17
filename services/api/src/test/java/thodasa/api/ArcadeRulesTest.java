package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import thodasa.api.engine.ArcadeRules;

/** The same golden vectors the TypeScript arcade engine passes. */
class ArcadeRulesTest {
    static final JsonNode V = Fixtures.contract("arcade-vectors.json");

    @Test void bands() {
        for (JsonNode v : V.get("band")) {
            ArcadeRules.Band b = ArcadeRules.band(v.get("pouredL").asDouble(), v.get("targetL").asDouble());
            assertEquals(v.get("band").asText(), b.id(), v.toString());
            assertEquals(v.get("points").asInt(), b.points(), v.toString());
        }
    }

    @Test void xp() {
        for (JsonNode v : V.get("xp")) assertEquals(v.get("xp").asInt(), ArcadeRules.xp(v.get("points").asInt(), v.get("max").asInt()), v.toString());
    }
}
