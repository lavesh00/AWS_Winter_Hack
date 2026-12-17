package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import thodasa.api.engine.ApiError;
import thodasa.api.engine.Role;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.Upsert;
import thodasa.api.store.Store.Version;

/**
 * Hindi and English step narration (Amazon Polly). The caller names a step and a language; the SERVER chooses the words from
 * the quest. So this cannot be used as a free text-to-speech service, and a model never writes what is spoken. A voice is
 * optional: when it is off or fails, the app falls back to the browser's own voice.
 */
final class NarrationRoutes {
    private NarrationRoutes() {}

    static final int MAX_CHARS = 600;           // one step's words; about one cent of neural voice at most
    static final int DAILY_CHARS = 5_000;       // per family per day, counted only when new audio is actually made
    static final int URL_SECONDS = 900;

    static void register(Router rt, Ctx c) {
        rt.add("POST", "/quests/{id}/levels/{n}/narration", (r, p) -> narrate(c, r, p.get(0), p.get(1)));
    }

    private static Http.Response narrate(Ctx c, Http.Request r, String questId, String n) {
        Caller me = c.memberFromHeader(r);
        String lang = FamilyRoutes.str(FamilyRoutes.body(r), "lang", 4);
        if (!lang.equals("hi") && !lang.equals("en")) throw new ApiError(400, "lang must be \"hi\" or \"en\".");
        if (!c.narrator.enabled()) throw new ApiError(503, "UNAVAILABLE", "The Polly voice is switched off for this deployment. The browser voice is used instead.");

        int level;
        try { level = Integer.parseInt(n); } catch (NumberFormatException e) { throw new ApiError(400, "Step number must be a number."); }
        Ctx.QuestDoc d = c.loadQuest(me.familyId(), questId);
        // A Learner only hears published steps. The Keeper may preview her own while reviewing.
        if (me.role() == Role.LEARNER && !d.quest().path("status").asText().equals("published")) throw new ApiError(409, "Dadi has not published this quest yet.");
        JsonNode step = null;
        for (JsonNode L : d.quest().path("levels")) if (L.path("n").asInt() == level && !L.path("status").asText().equals("rejected")) step = L;
        if (step == null) throw new ApiError(404, "No such step.");

        String hi = step.path("quote").asText("").trim(), en = step.path("instruction").asText("").trim();
        String text = lang.equals("hi") ? (hi.isEmpty() ? en : hi) : (en.isEmpty() ? hi : en);
        if (text.isEmpty()) throw new ApiError(409, "This step has no words to read.");
        if (text.length() > MAX_CHARS) throw new ApiError(400, "This step is too long to read aloud. Shorten the wording in Review.");

        Optional<String> why = c.guard.blocked(text);
        if (why.isPresent()) {
            c.commit(List.of(c.audit(me, "NARRATION_BLOCKED", false, questId + " step " + level)));
            throw new ApiError(409, "BLOCKED", why.get());
        }

        String day = c.now().substring(0, 10);
        var usage = c.store.get(Store.family(me.familyId()), "NARR#" + day);
        long used = usage.map(m -> ((Number) m.getOrDefault("chars", 0L)).longValue()).orElse(0L);
        long v = usage.map(m -> ((Number) m.getOrDefault("v", 0L)).longValue()).orElse(0L);
        if (used + text.length() > DAILY_CHARS) throw new ApiError(429, "RATE_LIMITED", "Today's voice limit for this family is used up. The browser voice still works.");

        Ports.Narrator.Audio a = c.narrator.audio(text, lang, URL_SECONDS);
        if (a.synthesized()) {
            try {
                long ttl = Instant.parse(c.now()).plusSeconds(3 * 86_400L).getEpochSecond();
                c.commit(List.of(new Upsert(Store.family(me.familyId()), "NARR#" + day, Ctx.attrs("chars", used + text.length(), "v", v + 1, "ttl", ttl), new Version(v))));
            } catch (ApiError ignored) { /* a racing request already counted: the cap is a ceiling, not an invoice */ }
        }
        return Router.ok(Map.of("url", a.url(), "expiresInSeconds", URL_SECONDS, "cached", !a.synthesized(), "chars", text.length(),
            "voice", "Amazon Polly, Kajal (neural)", "lang", lang));
    }
}
