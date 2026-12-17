package thodasa.api.engine;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;

/**
 * Adding a choice to an amount's ladder. A ladder exists twice: on the quest's amount and on the room's round. They must
 * never disagree, so both change here or neither does. The caller checks the Keeper role.
 */
public final class Choices {
    private Choices() {}

    public record Result(ObjectNode quest, Room.State room, Rung rung) {}

    public static Result add(JsonNode quest, Room.State room, String andaazId, double value, String unit, double katoriL) {
        ObjectNode q = QuestRules.copy(quest);
        ObjectNode a = null;
        for (JsonNode x : q.get("andaaz")) if (x.get("id").asText().equals(andaazId)) a = (ObjectNode) x;
        if (a == null) throw new ApiError(404, "No such amount.");
        String status = a.path("status").asText();
        // A published quest is locked, except for an amount that is still only an AI estimate: Dadi may add her own choice before she checks it.
        if (quest.path("status").asText().equals("published") && !status.equals("ai_estimated")) throw new ApiError(409, "This quest is published. Its choices are locked.");
        if (!status.equals("needs_seal") && !status.equals("ai_estimated")) throw new ApiError(409, "That amount is already sealed. Choices can only be added before sealing.");

        List<Rung> current = Json.M.convertValue(a.get("ladder"), Json.M.getTypeFactory().constructCollectionType(List.class, Rung.class));
        int idx = -1;
        if (room != null) for (int i = 0; i < room.rounds.size(); i++) if (room.rounds.get(i).andaazId.equals(andaazId)) idx = i;
        if (idx >= 0) {
            boolean finished = idx < room.roundIndex || (idx == room.roundIndex && room.phase != Phase.OPEN);
            if (finished) throw new ApiError(409, "That round is already sealed. Choices can only be added before sealing.");
            List<String> a1 = room.rounds.get(idx).ladder.stream().map(r -> r.id).toList();
            List<String> a2 = current.stream().map(r -> r.id).toList();
            if (!a1.equals(a2)) throw new ApiError(409, "The round and the quest disagree about this amount's choices.");
        }

        Measures.Added added;
        try { added = Measures.addRung(current, value, unit, katoriL); }
        catch (IllegalArgumentException e) { throw new ApiError(400, e.getMessage()); }

        a.set("ladder", Json.M.valueToTree(added.ladder()));
        q.put("revision", q.get("revision").asInt() + 1);
        Room.State room2 = room;
        if (idx >= 0) {
            room2 = Json.copy(room, Room.State.class);
            room2.rounds.get(idx).ladder = Json.copy(new LadderBox(added.ladder()), LadderBox.class).ladder;
        }
        return new Result(q, room2, added.rung());
    }

    /** Small holder so a generic list round-trips through Jackson with its element type intact. */
    public static class LadderBox {
        public List<Rung> ladder;
        public LadderBox() {}
        public LadderBox(List<Rung> l) { ladder = l; }
    }
}
