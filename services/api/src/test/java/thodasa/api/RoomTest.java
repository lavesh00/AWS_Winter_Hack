package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import thodasa.api.engine.*;
import thodasa.api.engine.Room.*;

class RoomTest {
    static final Actor KEEPER = new Actor("dadi", Role.KEEPER, "fam1");
    static final Actor RIYA = new Actor("riya", Role.LEARNER, "fam1");
    static final Actor KABIR = new Actor("kabir", Role.LEARNER, "fam1");
    static final Actor STRANGER = new Actor("eve", Role.KEEPER, "OTHER");
    static int k = 0;

    static List<Rung> ladder() {
        List<Rung> l = new ArrayList<>();
        for (int n = 1; n <= 4; n++) l.add(new Rung("r" + n, "" + n, n, "tbsp", null));
        return l;
    }

    static State room() { return Room.newRoom("ABC123", "fam1", List.of(new RoundDef("a01", "thoda sa", ladder()))); }

    static State send(State s, Actor a, Command c) { return Room.apply(s, new Envelope("k" + k++, a, c, "t")).state(); }
    static Command c(CommandType t) { return Command.of(t); }
    static Command guess(String rung, boolean dbl) { return new Command(CommandType.SUBMIT_GUESS, rung, dbl); }
    static Command seal(String rung) { return new Command(CommandType.SEAL, rung, false); }

    @Test void fullRoundPaysByDistance() {
        State s = send(room(), KEEPER, c(CommandType.OPEN_ROUND));
        s = send(s, RIYA, guess("r2", false));
        s = send(s, KABIR, guess("r3", false));
        s = send(s, KEEPER, seal("r2"));
        s = send(s, KEEPER, c(CommandType.REVEAL));
        assertEquals(100, s.ledger.xpOf("riya"));
        assertEquals(50, s.ledger.xpOf("kabir"));
        assertEquals(50, s.ledger.xpOf("dadi")); // keeper stamp
    }

    @Test void doubleOrNothing() {
        State s = send(room(), KEEPER, c(CommandType.OPEN_ROUND));
        s = send(s, RIYA, guess("r2", true));   // exact, doubled
        s = send(s, KABIR, guess("r3", true));  // one off, doubled -> 0
        s = send(s, KEEPER, seal("r2"));
        s = send(s, KEEPER, c(CommandType.REVEAL));
        assertEquals(200, s.ledger.xpOf("riya"));
        assertEquals(0, s.ledger.xpOf("kabir"));
    }

    @Test void sealedAnswerAndOtherGuessesStayPrivateUntilReveal() {
        State s = send(room(), KEEPER, c(CommandType.OPEN_ROUND));
        s = send(s, RIYA, guess("r2", false));
        s = send(s, KEEPER, seal("r4"));
        for (String viewer : new String[] {"kabir", "riya", "dadi"}) {
            PublicView v = Room.publicView(s, viewer);
            assertNull(v.sealedRungId());
            assertNull(v.guessesByPlayer());
            assertNull(v.results());
            String json = Json.write(v);
            assertFalse(json.contains("sealedBy"), json);
            assertFalse(json.contains("\"sealed\""), json);
        }
        assertEquals(1, Room.publicView(s, "kabir").guessCount());   // a count is public, the contents are not
        assertEquals("r2", Room.publicView(s, "riya").myGuess().rungId());
        assertNull(Room.publicView(s, "kabir").myGuess());
        s = send(s, KEEPER, c(CommandType.REVEAL));
        assertEquals("r4", Room.publicView(s, "kabir").sealedRungId());
    }

    @Test void retriedCommandAndSecondGuessChangeNothing() {
        State s = send(room(), KEEPER, c(CommandType.OPEN_ROUND));
        Envelope env = new Envelope("same", RIYA, guess("r1", false), "t");
        Applied a = Room.apply(s, env);
        Applied b = Room.apply(a.state(), env);
        assertTrue(b.replay());
        assertEquals(a.state().version, b.state().version);
        State c2 = send(a.state(), RIYA, guess("r4", true)); // different key, already locked
        assertEquals("r1", c2.guesses.get(0).get("riya").rungId());
    }

    @Test void twoHundredVotesScoreOnceEvenIfRevealIsRetried() {
        State s = send(room(), KEEPER, c(CommandType.OPEN_ROUND));
        for (int i = 0; i < 200; i++) s = send(s, new Actor("p" + i, Role.LEARNER, "fam1"), guess("r2", false));
        s = send(s, KEEPER, seal("r2"));
        Envelope env = new Envelope("reveal", KEEPER, c(CommandType.REVEAL), "t");
        Applied first = Room.apply(s, env);
        Applied again = Room.apply(first.state(), env);
        int total = again.state().ledger.grants.values().stream().filter(g -> g.reason().contains("guess")).mapToInt(Ledger.Grant::amount).sum();
        assertEquals(200 * 100, total);
    }

    @Test void failsClosedOnRolesAndPhases() {
        State s = send(room(), KEEPER, c(CommandType.OPEN_ROUND));
        assertEquals(403, thrown(() -> Room.apply(s, new Envelope("x1", RIYA, seal("r1"), "t"))).status);
        assertTrue(thrown(() -> Room.apply(s, new Envelope("x2", KEEPER, guess("r1", false), "t"))).getMessage().contains("may not"));
        assertTrue(thrown(() -> Room.apply(s, new Envelope("x3", KEEPER, c(CommandType.REVEAL), "t"))).getMessage().contains("nothing sealed"));
        assertTrue(thrown(() -> Room.apply(s, new Envelope("x4", RIYA, guess("zzz", false), "t"))).getMessage().contains("rung"));
        State sealed = send(s, KEEPER, seal("r1"));
        assertTrue(thrown(() -> Room.apply(sealed, new Envelope("x5", RIYA, guess("r1", false), "t"))).getMessage().contains("closed"));
    }

    @Test void otherFamiliesGetA404NotA403() {
        assertEquals(404, thrown(() -> Room.apply(room(), new Envelope("y", STRANGER, c(CommandType.OPEN_ROUND), "t"))).status);
    }

    @Test void theInputStateIsNeverMutated() {
        State before = room();
        String snap = Json.write(before);
        Room.apply(before, new Envelope("m", KEEPER, c(CommandType.OPEN_ROUND), "t"));
        assertEquals(snap, Json.write(before));
    }

    @Test void roleMatrix() {
        Object[][] rows = {
            {Role.KEEPER, CommandType.SEAL, true}, {Role.LEARNER, CommandType.SEAL, false}, {Role.LEARNER, CommandType.REVEAL, false},
            {Role.LEARNER, CommandType.SUBMIT_GUESS, true}, {Role.KEEPER, CommandType.SUBMIT_GUESS, false}, {Role.FAMILY_ADMIN, CommandType.SEAL, false},
            {Role.JUDGE_DEMO, CommandType.SEAL, true}, {Role.JUDGE_DEMO, CommandType.SUBMIT_GUESS, true}, {Role.LEARNER, CommandType.OPEN_ROUND, false},
        };
        for (Object[] r : rows) {
            State s = room();
            Command cmd = new Command((CommandType) r[1], "r1", false);
            Actor a = new Actor("x", (Role) r[0], "fam1");
            boolean allowed;
            try { Room.apply(s, new Envelope("rm" + k++, a, cmd, "t")); allowed = true; }
            catch (ApiError e) { allowed = e.status != 403; } // a 409 means the role was allowed but the phase was wrong
            assertEquals(r[2], allowed, r[0] + " " + r[1]);
        }
    }

    @Test void roomStateSurvivesAJsonRoundTrip() {
        State s = send(room(), KEEPER, c(CommandType.OPEN_ROUND));
        s = send(s, RIYA, guess("r2", true));
        s = send(s, KEEPER, seal("r2"));
        State back = Json.read(Json.write(s), State.class);
        assertEquals(Json.write(s), Json.write(back));
        assertEquals("r2", back.guesses.get(0).get("riya").rungId());
        assertTrue(back.guesses.get(0).get("riya").dbl());
    }

    static ApiError thrown(Runnable r) {
        try { r.run(); } catch (ApiError e) { return e; }
        throw new AssertionError("expected ApiError");
    }
}
