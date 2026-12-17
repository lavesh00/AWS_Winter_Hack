package thodasa.api.engine;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Thoda Sa? room: LOBBY > OPEN > SEALED > REVEALED > DONE (per round). Port of apps/web/src/engine/room.ts.
 * The reducer never mutates its input. Authorisation is checked here (fail closed), never trusted from the client.
 * {@link #publicView} is the ONLY shape allowed to leave the server: it carries neither the sealed amount before
 * REVEALED nor other players' guesses before REVEALED.
 */
public final class Room {
    private Room() {}

    public static class RoundDef {
        public String andaazId;
        public String spokenPhrase;
        public List<Rung> ladder = new ArrayList<>();
        public RoundDef() {}
        public RoundDef(String andaazId, String spokenPhrase, List<Rung> ladder) {
            this.andaazId = andaazId; this.spokenPhrase = spokenPhrase; this.ladder = ladder;
        }
    }

    public record Guess(String rungId, @JsonProperty("double") boolean dbl, String at) {}
    public record Sealed(String rungId, String by, String at) {}
    public record RoundResult(String sub, int distance, int xp, boolean duplicate) {}
    public record AuditRow(String at, String sub, Role role, String command, boolean allowed, String reason) {}

    public static class State {
        public String code;
        public String familyId;
        public long version = 1;
        public Phase phase = Phase.LOBBY;
        public int roundIndex = -1;
        public List<RoundDef> rounds = new ArrayList<>();
        public Map<Integer, Map<String, Guess>> guesses = new LinkedHashMap<>();
        public Map<Integer, Sealed> sealed = new LinkedHashMap<>(); // private until REVEALED
        public Map<Integer, List<RoundResult>> results = new LinkedHashMap<>();
        public Map<String, Boolean> seen = new LinkedHashMap<>(); // idempotency keys
        public Ledger ledger = new Ledger();
        public List<AuditRow> audit = new ArrayList<>();
    }

    public enum CommandType { OPEN_ROUND, SUBMIT_GUESS, SEAL, REVEAL, COMPLETE }

    public record Command(CommandType type, String rungId, @JsonProperty("double") boolean dbl) {
        public static Command of(CommandType t) { return new Command(t, null, false); }
    }

    public record Actor(String sub, Role role, String familyId) {}
    public record Envelope(String key, Actor actor, Command cmd, String now) {}
    public record Applied(State state, boolean replay) {}

    public static State newRoom(String code, String familyId, List<RoundDef> rounds) {
        State s = new State();
        s.code = code; s.familyId = familyId; s.rounds = rounds;
        return s;
    }

    private static boolean can(Role role, CommandType cmd) {
        return switch (cmd) {
            case OPEN_ROUND, COMPLETE -> role == Role.KEEPER || role == Role.FAMILY_ADMIN || role == Role.JUDGE_DEMO;
            case SUBMIT_GUESS -> role == Role.LEARNER || role == Role.JUDGE_DEMO;
            case SEAL, REVEAL -> role == Role.KEEPER || role == Role.JUDGE_DEMO;
        };
    }

    public static Applied apply(State state, Envelope env) {
        Actor actor = env.actor();
        Command cmd = env.cmd();
        if (!actor.familyId().equals(state.familyId)) throw new ApiError(404, "room not found"); // never reveal other families
        if (state.seen.containsKey(env.key())) return new Applied(state, true);
        if (!can(actor.role(), cmd.type())) throw new ApiError(403, actor.role() + " may not " + cmd.type());

        State next = Json.copy(state, State.class);
        next.seen.put(env.key(), true);
        RoundDef round = state.roundIndex >= 0 && state.roundIndex < state.rounds.size() ? state.rounds.get(state.roundIndex) : null;

        switch (cmd.type()) {
            case OPEN_ROUND -> {
                if (state.phase != Phase.LOBBY && state.phase != Phase.REVEALED) throw new ApiError(409, "cannot open a round while " + state.phase);
                int idx = state.roundIndex + 1;
                if (idx >= state.rounds.size()) throw new ApiError(409, "no more rounds");
                next.phase = Phase.OPEN;
                next.roundIndex = idx;
                return done(next, env, "round opened");
            }
            case SUBMIT_GUESS -> {
                if (state.phase != Phase.OPEN) throw new ApiError(409, "guesses are closed (" + state.phase + ")");
                requireRung(round, cmd.rungId());
                Map<String, Guess> all = next.guesses.computeIfAbsent(state.roundIndex, k -> new LinkedHashMap<>());
                if (all.containsKey(actor.sub())) return new Applied(next, true); // immutable once submitted
                all.put(actor.sub(), new Guess(cmd.rungId(), cmd.dbl(), env.now()));
                return done(next, env, "guess locked");
            }
            case SEAL -> {
                if (state.phase != Phase.OPEN) throw new ApiError(409, "can only seal an open round (" + state.phase + ")");
                requireRung(round, cmd.rungId());
                next.ledger.grant(Rules.ActionId.stamp(state.code, state.roundIndex), actor.sub(), Rules.KEEPER_STAMP, "Keeper stamp", env.now());
                next.phase = Phase.SEALED;
                next.sealed.put(state.roundIndex, new Sealed(cmd.rungId(), actor.sub(), env.now()));
                return done(next, env, "sealed");
            }
            case REVEAL -> {
                if (state.phase != Phase.SEALED) throw new ApiError(409, "nothing sealed to reveal (" + state.phase + ")");
                int truth = indexOf(round.ladder, state.sealed.get(state.roundIndex).rungId());
                List<RoundResult> out = new ArrayList<>();
                for (Map.Entry<String, Guess> e : state.guesses.getOrDefault(state.roundIndex, Map.of()).entrySet()) {
                    int distance = Math.abs(indexOf(round.ladder, e.getValue().rungId()) - truth);
                    Ledger.Result r = next.ledger.grant(Rules.ActionId.guess(state.code, state.roundIndex, e.getKey()), e.getKey(),
                        Rules.guessXp(distance, e.getValue().dbl()), distance == 0 ? "exact guess" : "close guess", env.now());
                    out.add(new RoundResult(e.getKey(), distance, r.granted(), r.duplicate()));
                }
                next.phase = Phase.REVEALED;
                next.results.put(state.roundIndex, out);
                return done(next, env, "revealed");
            }
            case COMPLETE -> {
                if (state.phase != Phase.REVEALED) throw new ApiError(409, "finish the current reveal first");
                next.phase = Phase.DONE;
                return done(next, env, "complete");
            }
        }
        throw new IllegalStateException("unreachable");
    }

    private static Applied done(State next, Envelope env, String reason) {
        next.version += 1;
        next.audit.add(new AuditRow(env.now(), env.actor().sub(), env.actor().role(), env.cmd().type().name(), true, reason));
        return new Applied(next, false);
    }

    private static void requireRung(RoundDef round, String rungId) {
        if (round == null || rungId == null || indexOf(round.ladder, rungId) < 0) throw new ApiError(400, "rung not on this ladder");
    }

    private static int indexOf(List<Rung> ladder, String id) {
        for (int i = 0; i < ladder.size(); i++) if (ladder.get(i).id.equals(id)) return i;
        return -1;
    }

    /** Denied attempts are audited too. Returns a new state; the caller persists it. */
    public static State recordDenied(State state, Envelope env, String reason) {
        State s = Json.copy(state, State.class);
        s.audit.add(new AuditRow(env.now(), env.actor().sub(), env.actor().role(), env.cmd().type().name(), false, reason));
        return s;
    }

    /** Which amounts the rounds are about. Never carries a ladder or an answer: only the current round's ladder is in the view. */
    public record RoundSummary(String andaazId, String spokenPhrase) {}

    public record PublicView(String code, long version, Phase phase, int roundIndex, int roundCount, List<RoundSummary> rounds, RoundDef round,
                             int guessCount, Guess myGuess, String sealedRungId, Map<String, Guess> guessesByPlayer, List<RoundResult> results) {}

    public static PublicView publicView(State s, String viewerSub) {
        int i = s.roundIndex;
        boolean revealed = s.phase == Phase.REVEALED || s.phase == Phase.DONE;
        Map<String, Guess> all = s.guesses.getOrDefault(i, Map.of());
        List<RoundSummary> rounds = s.rounds.stream().map(r -> new RoundSummary(r.andaazId, r.spokenPhrase)).toList();
        return new PublicView(s.code, s.version, s.phase, i, s.rounds.size(), rounds, i >= 0 ? s.rounds.get(i) : null, all.size(),
            all.get(viewerSub), revealed && s.sealed.containsKey(i) ? s.sealed.get(i).rungId() : null,
            revealed ? all : null, revealed ? s.results.get(i) : null);
    }
}
