package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import org.junit.jupiter.api.Test;
import thodasa.api.engine.*;
import thodasa.api.engine.Room.*;

/** Runs the same contracts/measures-vectors.json as the TypeScript and Python mirrors. */
class MeasuresTest {
    static final JsonNode V = Fixtures.contract("measures-vectors.json");

    @Test void toLitersVectors() {
        for (JsonNode c : V.get("toLiters")) {
            Double got = Measures.toLiters(c.get("value").asDouble(), c.get("unit").asText(), c.get("katoriL").asDouble());
            if (c.get("liters").isNull()) assertNull(got, c.toString()); else assertEquals(c.get("liters").asDouble(), got, 1e-9, c.toString());
        }
    }

    @Test void addRungVectors() {
        for (JsonNode c : V.get("addRung")) {
            List<Rung> ladder = QuestRules.ladderOf(c.get("ladder").asText());
            double v = c.get("value").asDouble();
            String unit = c.get("unit").asText();
            if (!c.get("ok").asBoolean()) {
                assertThrows(IllegalArgumentException.class, () -> Measures.addRung(ladder, v, unit, Measures.DEFAULT_KATORI_L), c.get("name").asText());
                continue;
            }
            Measures.Added r = Measures.addRung(ladder, v, unit, Measures.DEFAULT_KATORI_L);
            assertEquals(Json.M.convertValue(c.get("order"), List.class), r.ladder().stream().map(x -> x.id).toList(), c.get("name").asText());
            assertEquals(c.get("newId").asText(), r.rung().id);
            assertEquals(c.get("newLabel").asText(), r.rung().label);
            assertEquals(Boolean.TRUE, r.rung().custom);
        }
    }

    @Test void katoriRange() {
        boolean[] want = {false, true, true, true, false, false};
        double[] in = {0.04, 0.05, 0.15, 0.5, 0.51, Double.NaN};
        for (int i = 0; i < in.length; i++) assertEquals(want[i], Measures.validKatori(in[i]), "" + in[i]);
    }

    @Test void capIsEnforcedAndOriginalLadderIsUntouched() {
        List<Rung> l = QuestRules.ladderOf("spoon");
        String snap = Json.write(l);
        for (double v : new double[] {5, 7, 8, 9}) l = Measures.addRung(l, v, "tbsp", 0.15).ladder();
        assertEquals(8, l.size());
        List<Rung> full = l;
        assertThrows(IllegalArgumentException.class, () -> Measures.addRung(full, 10, "tbsp", 0.15));
        assertEquals(snap, Json.write(QuestRules.ladderOf("spoon")));
    }

    // ---- both ladder copies move together --------------------------------------------------------------------

    static State roomFor(JsonNode quest) {
        List<RoundDef> rounds = new java.util.ArrayList<>();
        for (JsonNode a : quest.get("andaaz")) rounds.add(new RoundDef(a.get("id").asText(), a.get("spokenPhrase").asText(),
            Json.M.convertValue(a.get("ladder"), Json.M.getTypeFactory().constructCollectionType(List.class, Rung.class))));
        return Room.newRoom("R", "f", rounds);
    }

    @Test void choiceChangesTheQuestAndTheRoomIdentically() {
        JsonNode q = Fixtures.sampleQuest();
        String id = q.get("andaaz").get(0).get("id").asText();
        Choices.Result r = Choices.add(q, roomFor(q), id, 6, "tbsp", 0.15);
        assertEquals(Json.write(r.quest().get("andaaz").get(0).get("ladder")), Json.write(r.room().rounds.get(0).ladder));
        assertEquals(q.get("andaaz").get(0).get("ladder").size() + 1, r.room().rounds.get(0).ladder.size());
        assertEquals(q.get("revision").asInt() + 1, r.quest().get("revision").asInt());
    }

    @Test void aLockedGuessStaysValidAndANewChoiceCanBeSealedAndScored() {
        JsonNode q = Fixtures.sampleQuest();
        String id = q.get("andaaz").get(0).get("id").asText();
        Actor dadi = new Actor("dadi", Role.KEEPER, "f"), riya = new Actor("riya", Role.LEARNER, "f");
        State room = Room.apply(roomFor(q), new Envelope("1", dadi, Command.of(CommandType.OPEN_ROUND), "t")).state();
        room = Room.apply(room, new Envelope("2", riya, new Command(CommandType.SUBMIT_GUESS, "r4", false), "t")).state(); // the old largest
        Choices.Result r = Choices.add(q, room, id, 6, "tbsp", 0.15);
        State s = Room.apply(r.room(), new Envelope("3", dadi, new Command(CommandType.SEAL, r.rung().id, false), "t")).state();
        s = Room.apply(s, new Envelope("4", dadi, Command.of(CommandType.REVEAL), "t")).state();
        assertEquals(1, s.results.get(0).get(0).distance());   // 4 tbsp is one step from 6 tbsp
        assertEquals(50, s.results.get(0).get(0).xp());
    }

    @Test void refusedOnceSealedRevealedOrPublished() {
        JsonNode q = Fixtures.sampleQuest();
        String id = q.get("andaaz").get(0).get("id").asText();
        Actor dadi = new Actor("dadi", Role.KEEPER, "f");
        JsonNode sealedQuest = QuestRules.seal(q, id, "r1", "dadi", "t");
        assertEquals(409, assertThrows(ApiError.class, () -> Choices.add(sealedQuest, roomFor(q), id, 6, "tbsp", 0.15)).status);
        State room = Room.apply(roomFor(q), new Envelope("1", dadi, Command.of(CommandType.OPEN_ROUND), "t")).state();
        room = Room.apply(room, new Envelope("2", dadi, new Command(CommandType.SEAL, "r1", false), "t")).state();
        State sealedRoom = room;
        assertEquals(409, assertThrows(ApiError.class, () -> Choices.add(q, sealedRoom, id, 6, "tbsp", 0.15)).status);
        com.fasterxml.jackson.databind.node.ObjectNode pub = (com.fasterxml.jackson.databind.node.ObjectNode) q.deepCopy();
        pub.put("status", "published");
        assertEquals(409, assertThrows(ApiError.class, () -> Choices.add(pub, roomFor(q), id, 6, "tbsp", 0.15)).status);
    }

    @Test void aLaterRoundStaysOpenWhileAnEarlierOneFinished() {
        JsonNode q = Fixtures.sampleQuest();
        Actor dadi = new Actor("dadi", Role.KEEPER, "f");
        State room = Room.apply(roomFor(q), new Envelope("1", dadi, Command.of(CommandType.OPEN_ROUND), "t")).state();
        room = Room.apply(room, new Envelope("2", dadi, new Command(CommandType.SEAL, "r1", false), "t")).state();
        room = Room.apply(room, new Envelope("3", dadi, Command.of(CommandType.REVEAL), "t")).state();
        assertNotNull(Choices.add(q, room, q.get("andaaz").get(1).get("id").asText(), 6, "tbsp", 0.15));
    }

    @Test void badInputAndDisagreeingCopiesAreRefused() {
        JsonNode q = Fixtures.sampleQuest();
        String id = q.get("andaaz").get(0).get("id").asText();
        assertEquals(404, assertThrows(ApiError.class, () -> Choices.add(q, roomFor(q), "nope", 6, "tbsp", 0.15)).status);
        assertEquals(400, assertThrows(ApiError.class, () -> Choices.add(q, roomFor(q), id, -1, "tbsp", 0.15)).status);
        State room = roomFor(q);
        room.rounds.get(0).ladder = room.rounds.get(0).ladder.subList(0, 3);
        assertEquals(409, assertThrows(ApiError.class, () -> Choices.add(q, room, id, 6, "tbsp", 0.15)).status);
    }
}
