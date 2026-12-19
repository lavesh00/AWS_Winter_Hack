package thodasa.api;

import static org.junit.jupiter.api.Assertions.*;
import static thodasa.api.Harness.*;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.Map;
import org.junit.jupiter.api.Test;
import thodasa.api.http.Http;

class ApiAuthFamilyTest {
    @Test void noTokenIs401AndErrorsUseTheContractShape() {
        Harness h = new Harness();
        Http.Response r = h.call(null, "GET", "/quests", null);
        assertEquals(401, r.status());
        JsonNode e = j(r);
        assertEquals("UNAUTHENTICATED", e.at("/error/code").asText());
        assertTrue(e.at("/error/retryable").isBoolean());
        assertFalse(e.get("requestId").asText().isEmpty());
        assertEquals("no-store", r.headers().get("cache-control"));
    }

    @Test void aCorsPreflightIsAnswered204WithoutATokenAndReadsNothing() {
        Harness h = new Harness();
        for (String path : new String[] {"/me/families", "/quests", "/families/demo/leaderboard", "/anything/at/all"}) {
            Http.Response r = h.call(null, "OPTIONS", path, null, new java.util.HashMap<>());
            assertEquals(204, r.status(), path);
            assertEquals("", r.body(), path);
        }
        // Only OPTIONS is open: the same paths with a real method still need a token.
        assertEquals(401, h.call(null, "GET", "/quests", null).status());
    }

    @Test void noTokenIs401EvenWithoutAFamilyHeader() {
        Harness h = new Harness();
        assertEquals(401, h.call(null, "GET", "/quests", null, new java.util.HashMap<>()).status());
        assertEquals(400, h.call(DADI, "GET", "/quests", null, new java.util.HashMap<>()).status()); // signed in, but no family named
    }

    @Test void aStrangerGetsA404NotA403() {
        Harness h = new Harness();
        Http.Response r = h.call(User.of("eve"), "GET", "/quests", null);
        assertEquals(404, r.status());
        assertEquals(404, h.call(User.of("eve"), "GET", "/families/demo/leaderboard", null).status());
        assertEquals(404, h.call(DADI, "GET", "/quests", null, "x-family-id", "no-such-family").status()); // same answer as a real one he isn't in
    }

    @Test void theMembershipRecordDecidesTheRoleNotTheTokenGroup() {
        Harness h = new Harness();
        // A token with no groups at all: the record says Dadi is the Keeper, so she is. No "sign in again".
        Http.Response r = h.call(User.bare("dadi"), "PATCH", "/quests/q-sample/levels/1", Map.of("title", "x"));
        assertNotEquals(403, r.status());
        assertEquals(200, h.call(User.bare("riya"), "GET", "/quests", null).status());
        // And a Learner with a Keeper group in the token is still a Learner: the record wins in both directions.
        assertEquals(403, h.call(User.with("riya", "KEEPER"), "PUT", "/families/demo/settings", Map.of("katoriL", 0.2)).status());
    }

    @Test void unknownRouteAndMethod() {
        Harness h = new Harness();
        assertEquals(404, h.call(DADI, "GET", "/nope", null).status());
        assertEquals(405, h.call(DADI, "PUT", "/quests", null).status());
    }

    @Test void createFamilyMakesTheCallerAdminAndSetsTheCognitoGroup() {
        Harness h = new Harness();
        JsonNode r = h.ok(h.call(User.bare("newbie"), "POST", "/families", Map.of("name", "Sharma ghar", "displayName", "Nina")));
        assertEquals("FAMILY_ADMIN", r.get("role").asText());
        assertFalse(r.get("signInAgain").asBoolean());
        assertEquals(6, r.get("inviteCode").asText().length());
        assertTrue(h.dir.calls.contains("newbie:null->FAMILY_ADMIN"));
        assertEquals(400, h.call(User.bare("x"), "POST", "/families", Map.of("name", "  ")).status());
    }

    @Test void joiningWithACodeMakesALearnerAndIsIdempotent() {
        Harness h = new Harness();
        JsonNode fam = h.ok(h.call(User.bare("nina"), "POST", "/families", Map.of("name", "Sharma ghar")));
        String code = fam.get("inviteCode").asText();
        JsonNode j1 = h.ok(h.call(User.bare("tara"), "POST", "/families/join", Map.of("code", code.toLowerCase(), "displayName", "Tara")));
        assertEquals("LEARNER", j1.get("role").asText());
        assertEquals("LEARNER", h.ok(h.call(User.bare("tara"), "POST", "/families/join", Map.of("code", code))).get("role").asText());
        assertEquals(404, h.call(User.bare("tara"), "POST", "/families/join", Map.of("code", "ZZZZZZ")).status());
        assertEquals(1, h.ok(h.call(User.bare("tara"), "POST", "/me/families", null)).get("families").size());
    }

    @Test void adminsAndKeepersChangeRolesAndSomeoneAlwaysKeepsRunningTheFamily() {
        Harness h = new Harness();
        assertEquals(403, h.call(RIYA, "PUT", "/families/demo/members/kabir", Map.of("role", "KEEPER")).status()); // a Learner may not
        assertEquals(200, h.call(ADMIN, "PUT", "/families/demo/members/riya", Map.of("role", "KEEPER")).status());
        assertTrue(h.dir.calls.contains("riya:LEARNER->KEEPER"));
        assertEquals(200, h.call(DADI, "PUT", "/families/demo/members/kabir", Map.of("role", "KEEPER")).status()); // a Keeper may too
        assertEquals(403, h.call(DADI, "PUT", "/families/demo/members/kabir", Map.of("role", "FAMILY_ADMIN")).status()); // but only an Admin makes an Admin
        assertEquals(403, h.call(DADI, "PUT", "/families/demo/members/admin", Map.of("role", "LEARNER")).status());  // or removes one
        assertEquals(403, h.call(DADI, "DELETE", "/families/demo/members/admin", null).status());
        assertEquals(400, h.call(ADMIN, "PUT", "/families/demo/members/riya", Map.of("role", "JUDGE_DEMO")).status());
        assertEquals(404, h.call(ADMIN, "PUT", "/families/demo/members/ghost", Map.of("role", "KEEPER")).status());
        // Demote everyone who runs the family except one: allowed. The last one: refused.
        assertEquals(200, h.call(ADMIN, "PUT", "/families/demo/members/riya", Map.of("role", "LEARNER")).status());
        assertEquals(200, h.call(ADMIN, "PUT", "/families/demo/members/kabir", Map.of("role", "LEARNER")).status());
        assertEquals(200, h.call(ADMIN, "PUT", "/families/demo/members/dadi", Map.of("role", "LEARNER")).status());
        assertEquals(409, h.call(ADMIN, "PUT", "/families/demo/members/admin", Map.of("role", "LEARNER")).status());
    }

    @Test void aNewRoleWorksOnTheVeryNextRequestWithTheSameToken() {
        Harness h = new Harness();
        assertEquals(403, h.call(User.bare("riya"), "PUT", "/families/demo/settings", Map.of("katoriL", 0.2)).status());
        assertEquals(200, h.call(DADI, "PUT", "/families/demo/members/riya", Map.of("role", "KEEPER")).status());
        assertEquals(200, h.call(User.bare("riya"), "PUT", "/families/demo/settings", Map.of("katoriL", 0.2)).status()); // same token, no groups
        assertEquals(200, h.call(DADI, "PUT", "/families/demo/members/riya", Map.of("role", "LEARNER")).status());
        assertEquals(403, h.call(User.bare("riya"), "PUT", "/families/demo/settings", Map.of("katoriL", 0.15)).status()); // and it ends at once too
    }

    @Test void theInviteCodeCanBeReadAgainAndRenewed() {
        Harness h = new Harness();
        JsonNode fam = h.ok(h.call(User.bare("nina"), "POST", "/families", Map.of("name", "Sharma ghar", "displayName", "Nina")));
        String f = fam.get("familyId").asText(), code = fam.get("inviteCode").asText();
        assertEquals(code, h.ok(h.call(User.with("nina", "FAMILY_ADMIN"), "GET", "/families/" + f + "/invite", null)).get("inviteCode").asText()); // not only at creation
        h.ok(h.call(User.bare("tara"), "POST", "/families/join", Map.of("code", code, "displayName", "Tara")));
        assertEquals(403, h.call(User.bare("tara"), "GET", "/families/" + f + "/invite", null).status()); // a Learner may not read it
        String fresh = h.ok(h.call(User.bare("nina"), "POST", "/families/" + f + "/invite/rotate", null)).get("inviteCode").asText();
        assertNotEquals(code, fresh);
        assertEquals(fresh, h.ok(h.call(User.bare("nina"), "GET", "/families/" + f + "/invite", null)).get("inviteCode").asText());
        assertEquals(404, h.call(User.bare("omar"), "POST", "/families/join", Map.of("code", code)).status()); // the old code is dead
        assertEquals("LEARNER", h.ok(h.call(User.bare("omar"), "POST", "/families/join", Map.of("code", fresh))).get("role").asText());
        assertEquals(1, h.auditCount(f, "ROTATE_INVITE", true));
    }

    @Test void peopleCanBeRemovedOrLeaveAndTheLastManagerCannot() {
        Harness h = new Harness();
        assertEquals(403, h.call(RIYA, "DELETE", "/families/demo/members/kabir", null).status());
        assertEquals(200, h.call(ADMIN, "DELETE", "/families/demo/members/kabir", null).status());
        assertEquals(3, h.ok(h.call(DADI, "GET", "/families/demo/members", null)).get("members").size());
        assertEquals(404, h.call(User.of("kabir"), "GET", "/families/demo/me", null).status()); // he is out
        assertEquals(200, h.call(RIYA, "DELETE", "/families/demo/members/riya", null).status()); // a Learner may leave
        assertEquals(200, h.call(ADMIN, "DELETE", "/families/demo/members/admin", null).status()); // Dadi still keeps the family
        assertEquals(409, h.call(DADI, "DELETE", "/families/demo/members/dadi", null).status()); // but not the last one
        assertEquals(404, h.call(ADMIN, "DELETE", "/families/demo/members/ghost", null).status());
    }

    @Test void katoriSizeIsTheKeepersAndAudited() {
        Harness h = new Harness();
        assertEquals(0.15, h.ok(h.call(RIYA, "GET", "/families/demo/settings", null)).get("katoriL").asDouble(), 1e-9);
        assertTrue(h.ok(h.call(RIYA, "GET", "/families/demo/settings", null)).get("katoriIsDefault").asBoolean());
        assertEquals(403, h.call(RIYA, "PUT", "/families/demo/settings", Map.of("katoriL", 0.2)).status());
        assertEquals(1, h.auditCount("SET_KATORI", false));
        assertEquals(400, h.call(DADI, "PUT", "/families/demo/settings", Map.of("katoriL", 2)).status());
        assertEquals(400, h.call(DADI, "PUT", "/families/demo/settings", Map.of("nope", 1)).status());
        JsonNode s = h.ok(h.call(DADI, "PUT", "/families/demo/settings", Map.of("katoriL", 0.2)));
        assertEquals(0.2, s.get("katoriL").asDouble(), 1e-9);
        assertFalse(s.get("katoriIsDefault").asBoolean());
        assertEquals(0.2, h.ok(h.call(RIYA, "GET", "/families/demo/settings", null)).get("katoriL").asDouble(), 1e-9);
    }

    @Test void meSaysWhatRoleTheServerWillEnforceAndHowMuchXp() {
        Harness h = new Harness();
        JsonNode m = h.ok(h.call(RIYA, "GET", "/families/demo/me", null));
        assertEquals("LEARNER", m.get("role").asText());
        assertEquals(0, m.get("xp").asInt());
        assertEquals("Hostel Maggi Survivor", m.get("rank").asText());
        assertEquals(300, m.get("nextRankAt").asInt());
        assertEquals("KEEPER", h.ok(h.call(DADI, "GET", "/families/demo/me", null)).get("role").asText());
        assertEquals(404, h.call(User.of("eve"), "GET", "/families/demo/me", null).status());
    }

    @Test void everyoneSeesWhoIsInTheFamilyButOnlyManagersSeeTheDetail() {
        Harness h = new Harness();
        JsonNode asLearner = h.ok(h.call(RIYA, "GET", "/families/demo/members", null));
        assertEquals(4, asLearner.get("members").size());
        assertFalse(asLearner.get("canManage").asBoolean());
        for (JsonNode m : asLearner.get("members")) {
            assertTrue(m.has("name") && m.has("role"));
            assertEquals(m.get("you").asBoolean(), m.has("sub")); // only her own id
            assertFalse(m.has("joinedAt"));
        }
        JsonNode asKeeper = h.ok(h.call(DADI, "GET", "/families/demo/members", null));
        assertTrue(asKeeper.get("canManage").asBoolean());
        for (JsonNode m : asKeeper.get("members")) assertTrue(m.has("sub") && m.has("joinedAt") && m.has("xp"));
    }
}
