package thodasa.api.engine;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The publish gate and the Keeper's edits, over the quest document (contracts/quest.schema.json). Port of
 * services/pipeline/thodasa/quest_builder.py and apps/web/src/engine/quest.ts. Every function returns a NEW quest and
 * the caller checks the Keeper role. None of these ever sets an amount from a model: a new amount always starts
 * unsealed and gets no AI guess.
 */
public final class QuestRules {
    private QuestRules() {}

    static final String SEAL_REASON = "amount needs Dadi's seal";
    public record Gate(boolean ok, List<String> reasons) {}

    private static final Map<String, List<Rung>> LADDERS = loadLadders();

    @SuppressWarnings("unchecked")
    private static Map<String, List<Rung>> loadLadders() {
        try (InputStream in = QuestRules.class.getResourceAsStream("/ladders.json")) {
            if (in == null) throw new IllegalStateException("ladders.json missing from the jar");
            Map<String, List<Map<String, Object>>> raw = Json.M.readValue(in, Map.class);
            Map<String, List<Rung>> out = new HashMap<>();
            raw.forEach((kind, rungs) -> {
                List<Rung> list = new ArrayList<>();
                for (int i = 0; i < rungs.size(); i++) {
                    Map<String, Object> r = rungs.get(i);
                    list.add(new Rung("r" + (i + 1), (String) r.get("label"), ((Number) r.get("value")).doubleValue(), (String) r.get("unit"), null));
                }
                out.put(kind, list);
            });
            return out;
        } catch (IOException e) { throw new IllegalStateException(e); }
    }

    public static Set<String> ladderKinds() { return LADDERS.keySet(); }

    public static List<Rung> ladderOf(String kind) {
        List<Rung> l = LADDERS.get(kind);
        if (l == null) throw new ApiError(400, "unknown ladder");
        List<Rung> out = new ArrayList<>();
        for (Rung r : l) out.add(new Rung(r.id, r.label, r.value, r.unit, null));
        return out;
    }

    public static ObjectNode copy(JsonNode q) { return (ObjectNode) q.deepCopy(); }

    private static String text(JsonNode n, String f) { return n.hasNonNull(f) ? n.get(f).asText() : ""; }

    private static ObjectNode andaazById(JsonNode q, String id) {
        for (JsonNode a : q.get("andaaz")) if (a.get("id").asText().equals(id)) return (ObjectNode) a;
        return null;
    }

    /** A level is ready only when evidence exists, no review reason is open, and all its amounts are sealed. */
    static void refreshLevels(ObjectNode q) {
        for (JsonNode ln : q.get("levels")) {
            ObjectNode L = (ObjectNode) ln;
            if (text(L, "status").equals("rejected")) continue;
            ArrayNode reasons = Json.M.createArrayNode();
            for (JsonNode r : L.get("reviewReasons")) if (!r.asText().equals(SEAL_REASON)) reasons.add(r.asText());
            boolean unsealed = false;
            for (JsonNode ref : L.get("andaazRefs")) {
                ObjectNode a = andaazById(q, ref.asText());
                if (a != null && text(a, "status").equals("needs_seal")) unsealed = true;
            }
            boolean evidence = !text(L, "quote").isEmpty() || L.hasNonNull("audioRange");
            L.put("status", evidence && reasons.isEmpty() && !unsealed ? "ready" : "needs_review");
            if (unsealed) reasons.add(SEAL_REASON);
            L.set("reviewReasons", reasons);
        }
    }

    public static Gate canPublish(JsonNode q) {
        List<String> reasons = new ArrayList<>();
        List<JsonNode> live = new ArrayList<>();
        for (JsonNode L : q.get("levels")) if (!text(L, "status").equals("rejected")) live.add(L);
        if (live.isEmpty()) reasons.add("no levels");
        for (JsonNode L : live) {
            if (!text(L, "status").equals("ready")) {
                List<String> rs = new ArrayList<>();
                for (JsonNode r : L.get("reviewReasons")) rs.add(r.asText());
                reasons.add("level " + L.get("n").asInt() + " needs review: " + (rs.isEmpty() ? "unresolved" : String.join("; ", rs)));
            }
        }
        java.util.Set<String> ref = new java.util.HashSet<>();
        for (JsonNode L : live) for (JsonNode r : L.get("andaazRefs")) ref.add(r.asText());
        for (JsonNode a : q.get("andaaz")) {
            if (ref.contains(a.get("id").asText()) && text(a, "status").equals("needs_seal"))
                reasons.add("amount for '" + text(a, "spokenPhrase") + "' not sealed by the Keeper");
        }
        if (q.has("candidates")) for (JsonNode c : q.get("candidates")) {
            if (text(c, "status").equals("suggested")) reasons.add("'" + text(c, "text") + "' might be a vague amount; add it or dismiss it");
        }
        return new Gate(reasons.isEmpty(), reasons);
    }

    private static void bump(ObjectNode q) {
        q.put("revision", q.get("revision").asInt() + 1);
        if (!text(q, "status").equals("published")) q.put("status", canPublish(q).ok() ? "ready" : "needs_review");
    }

    private static void assertEditable(JsonNode q) {
        if (text(q, "status").equals("published")) throw new ApiError(409, "This quest is published. Its steps, amounts and choices are locked.");
    }

    /**
     * True when Dadi's answer may still be recorded for this amount. Before publishing any amount can be sealed. After it, only an
     * amount that is still an AI estimate can: the pipeline publishes automatically with estimates and she verifies them later.
     */
    public static boolean sealable(JsonNode quest, String andaazId) {
        ObjectNode a = andaazById(quest, andaazId);
        if (a == null) return false;
        return !text(quest, "status").equals("published") || text(a, "status").equals("ai_estimated");
    }

    /**
     * Keeper-only (the caller checks the role). rungId null = "yes, the AI estimate is right". Records HOW she arrived at it
     * (sealed from scratch, confirmed the estimate, or corrected it), which is what the agreement measure is built on.
     */
    public static ObjectNode seal(JsonNode quest, String andaazId, String rungId, String sub, String at) {
        ObjectNode q = copy(quest);
        ObjectNode a = andaazById(q, andaazId);
        if (a == null) throw new ApiError(404, "unknown amount");
        if (!sealable(quest, andaazId)) assertEditable(quest);
        String aiRung = a.hasNonNull("aiGuess") ? text(a.get("aiGuess"), "rungId") : null;
        if (rungId == null) {
            if (aiRung == null || aiRung.isEmpty()) throw new ApiError(400, "There is no AI estimate to confirm. Choose an amount.");
            rungId = aiRung;
        }
        boolean onLadder = false;
        for (JsonNode r : a.get("ladder")) if (r.get("id").asText().equals(rungId)) onLadder = true;
        if (!onLadder) throw new ApiError(400, "rung not on this ladder");
        ObjectNode sealed = Json.M.createObjectNode();
        sealed.put("rungId", rungId); sealed.put("sealedBy", sub); sealed.put("sealedAt", at);
        sealed.put("via", aiRung == null ? "sealed" : aiRung.equals(rungId) ? "confirmed_ai" : "corrected_ai");
        a.set("keeperSealed", sealed);
        a.put("status", "sealed");
        refreshLevels(q);
        bump(q);
        return q;
    }

    /** Keeper-only: confirm every amount that is still an AI estimate, at the estimate. Returns the quest unchanged when none are left. */
    public static ObjectNode confirmAll(JsonNode quest, String sub, String at) {
        ObjectNode q = copy(quest);
        boolean any = false;
        for (JsonNode a : quest.get("andaaz")) {
            if (!text(a, "status").equals("ai_estimated")) continue;
            q = seal(q, a.get("id").asText(), null, sub, at);
            any = true;
        }
        if (!any) throw new ApiError(409, "Nothing left to confirm: every amount is already Dadi's.");
        return q;
    }

    /** How often Dadi agreed with the AI. Only amounts she has verified count; "rate" is null until she has verified one. */
    public record Agreement(int estimated, int verified, int confirmed, int corrected, Double rate) {}

    public static Agreement agreement(JsonNode quest) {
        int estimated = 0, confirmed = 0, corrected = 0;
        for (JsonNode a : quest.get("andaaz")) {
            if (!a.hasNonNull("aiGuess")) continue;
            estimated++;
            String via = a.hasNonNull("keeperSealed") ? text(a.get("keeperSealed"), "via") : "";
            if (via.equals("confirmed_ai")) confirmed++; else if (via.equals("corrected_ai")) corrected++;
        }
        int verified = confirmed + corrected;
        return new Agreement(estimated, verified, confirmed, corrected, verified == 0 ? null : Math.round(1000.0 * confirmed / verified) / 10.0);
    }

    public record LevelPatch(String title, String instruction, String ingredient, Boolean confirmClip, Boolean rejected) {}

    /** Keeper-only edit: reword a step, name its ingredient, confirm its clip, reject it, or bring it back. */
    public static ObjectNode editLevel(JsonNode quest, int n, LevelPatch p) {
        // A quest the pipeline published by itself had no human review, so Dadi may still fix a step's wording or reject a wrong one.
        if (!quest.path("autoPublished").asBoolean(false)) assertEditable(quest);
        ObjectNode q = copy(quest);
        ObjectNode L = null;
        for (JsonNode l : q.get("levels")) if (l.get("n").asInt() == n) L = (ObjectNode) l;
        if (L == null) throw new ApiError(404, "no such step");
        if (Boolean.TRUE.equals(p.rejected())) {
            L.put("status", "rejected");
        } else {
            if (Boolean.FALSE.equals(p.rejected()) && text(L, "status").equals("rejected")) L.put("status", "needs_review");
            if (p.title() != null && !p.title().isBlank()) L.put("title", p.title().substring(0, Math.min(80, p.title().length())));
            if (p.instruction() != null && !p.instruction().isBlank()) L.put("instruction", p.instruction());
            if (p.ingredient() != null && !p.ingredient().isBlank()) {
                L.put("ingredient", p.ingredient());
                L.set("reviewReasons", filter(L.get("reviewReasons"), r -> !r.startsWith("ingredient not identified")));
                for (JsonNode a : q.get("andaaz")) {
                    if (a.get("levelN").asInt() == n && !a.hasNonNull("ingredient")) ((ObjectNode) a).put("ingredient", p.ingredient());
                }
            }
            if (Boolean.TRUE.equals(p.confirmClip())) {
                L.set("reviewReasons", filter(L.get("reviewReasons"), r -> !r.startsWith("visual analysis unavailable")
                    && !r.contains("clip range") && !r.contains("fits two actions")));
            }
            if (!Boolean.FALSE.equals(p.rejected()) || !text(L, "status").equals("rejected")) refreshLevels(q);
        }
        bump(q);
        return q;
    }

    private static ArrayNode filter(JsonNode arr, java.util.function.Predicate<String> keep) {
        ArrayNode out = Json.M.createArrayNode();
        for (JsonNode r : arr) if (keep.test(r.asText())) out.add(r.asText());
        return out;
    }

    public static JsonNode sealedRung(JsonNode andaaz) {
        if (!andaaz.hasNonNull("keeperSealed")) return null;
        String id = andaaz.get("keeperSealed").get("rungId").asText();
        for (JsonNode r : andaaz.get("ladder")) if (r.get("id").asText().equals(id)) return r;
        return null;
    }

    // ---- phrases the lexicon did not list -----------------------------------------------------------------------

    private static ObjectNode newAmount(ObjectNode q, String phrase, int levelN, String kind, String ingredient, JsonNode quote,
                                        JsonNode audioRange, String origin) {
        String p = phrase == null ? "" : phrase.trim();
        if (p.isEmpty()) throw new ApiError(400, "phrase is empty");
        ObjectNode lvl = null;
        for (JsonNode l : q.get("levels")) if (l.get("n").asInt() == levelN) lvl = (ObjectNode) l;
        if (lvl == null) throw new ApiError(400, "no such step");
        String id = String.format("a%02d", q.get("andaaz").size() + 1);
        ObjectNode a = Json.M.createObjectNode();
        a.put("id", id); a.put("n", q.get("andaaz").size() + 1); a.put("cueId", "keeper_added");
        a.put("spokenPhrase", p.substring(0, Math.min(80, p.length())));
        a.set("quote", quote);
        a.set("audioRange", audioRange);
        a.set("visualRange", lvl.get("visualRange") == null ? Json.M.nullNode() : lvl.get("visualRange"));
        String ing = ingredient == null ? "" : ingredient.trim();
        if (!ing.isEmpty()) a.put("ingredient", ing); else a.set("ingredient", lvl.get("ingredient") == null ? Json.M.nullNode() : lvl.get("ingredient"));
        a.put("ladderKind", kind);
        a.set("ladder", Json.M.valueToTree(ladderOf(kind)));
        a.putNull("aiGuess"); a.putNull("keeperSealed");
        a.put("status", "needs_seal"); a.put("levelN", levelN); a.put("origin", origin);
        ((ArrayNode) q.get("andaaz")).add(a);
        ((ArrayNode) lvl.get("andaazRefs")).add(id);
        return a;
    }

    private static ObjectNode openCandidate(ObjectNode q, String id) {
        if (q.has("candidates")) for (JsonNode c : q.get("candidates")) {
            if (c.get("id").asText().equals(id) && text(c, "status").equals("suggested")) return (ObjectNode) c;
        }
        throw new ApiError(404, "no such open suggestion");
    }

    private static ObjectNode recount(ObjectNode q) { refreshLevels(q); bump(q); return q; }

    public static ObjectNode promoteCandidate(JsonNode quest, String candidateId, String kind, String ingredient) {
        assertEditable(quest);
        ObjectNode q = copy(quest);
        ObjectNode c = openCandidate(q, candidateId);
        ObjectNode a = newAmount(q, text(c, "text"), c.get("levelN").asInt(), kind, ingredient, c.get("quote"), c.get("audioRange"), "suggested");
        c.put("status", "added");
        c.put("addedAs", a.get("id").asText());
        return recount(q);
    }

    public static ObjectNode dismissCandidate(JsonNode quest, String candidateId) {
        assertEditable(quest);
        ObjectNode q = copy(quest);
        openCandidate(q, candidateId).put("status", "dismissed");
        return recount(q);
    }

    private static final java.util.Set<String> BARE = java.util.Set.of("add", "stir", "wait", "prep", "prepare", "serve", "pour", "mix", "cook", "other", "chop", "heat", "put", "grate", "cut");

    /** A step is shown as a sentence. Quests made before the pipeline wrote sentences have a bare verb ("add"), so build one here. */
    public static String stepText(JsonNode l, String cat) {
        String t = l.path("instruction").asText("").trim();
        if (t.split("\\s+").length >= 2 && !BARE.contains(t.toLowerCase())) return t;
        String ing = l.path("ingredient").asText("").trim();
        return switch (cat) {
            case "add" -> ing.isEmpty() ? "Add the next ingredient" : "Add the " + ing;
            case "stir" -> "Keep stirring";
            case "wait" -> "Let it cook";
            case "prep" -> ing.isEmpty() ? "Prepare the ingredients" : "Prepare the " + ing;
            case "serve" -> "Serve it";
            default -> t.isEmpty() || BARE.contains(t.toLowerCase()) ? "Next step" : t;
        };
    }

    /**
     * Only a step that puts something in can have an amount. Preparing and serving never do. A step that stirs or waits has one only
     * when it also names an ingredient ("add the cardamom and stir"); a plain stir has none.
     */
    public static boolean measurable(JsonNode level) {
        String cat = level.path("category").asText("other");
        if (cat.equals("serve") || cat.equals("prep")) return false;
        if (cat.equals("stir") || cat.equals("wait")) return !level.path("ingredient").asText("").isBlank();
        return true;
    }

    public static ObjectNode addManualAmount(JsonNode quest, String phrase, int levelN, String kind, String ingredient) {
        assertEditable(quest);
        ObjectNode q = copy(quest);
        ObjectNode lvl = null;
        for (JsonNode l : q.get("levels")) if (l.get("n").asInt() == levelN) lvl = (ObjectNode) l;
        if (lvl == null) throw new ApiError(400, "no such step");
        if (!measurable(lvl)) throw new ApiError(400, "That step only stirs, waits, prepares or serves, so it has no amount. Amounts belong to steps that add an ingredient.");
        JsonNode range = lvl.hasNonNull("audioRange") ? lvl.get("audioRange") : lvl.get("visualRange");
        if (range == null || range.isNull()) throw new ApiError(400, "that step has no time range to attach the amount to");
        newAmount(q, phrase, levelN, kind, ingredient, lvl.get("quote"), range, "keeper_added");
        return recount(q);
    }

    /** Publish gate. Returns the published quest, or 409 with the first reason (and all of them in the message). */
    public static ObjectNode publish(JsonNode quest) {
        if (text(quest, "status").equals("published")) throw new ApiError(409, "Already published.");
        Gate g = canPublish(quest);
        if (!g.ok()) throw new ApiError(409, "CANNOT_PUBLISH", String.join(" | ", g.reasons()));
        ObjectNode q = copy(quest);
        q.put("status", "published");
        return q;
    }
}
