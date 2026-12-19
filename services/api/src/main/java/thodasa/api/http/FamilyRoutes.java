package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import thodasa.api.engine.*;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.*;

/** Families, membership, kitchen settings, leaderboard, Dadi Units and the cookbook. */
final class FamilyRoutes {
    private FamilyRoutes() {}

    static void register(Router rt, Ctx c) {
        rt.add("POST", "/families", (r, p) -> create(c, r));
        rt.add("POST", "/families/join", (r, p) -> join(c, r));
        rt.add("POST", "/me/families", (r, p) -> mine(c, r));
        rt.add("GET", "/me/families", (r, p) -> mine(c, r));
        rt.add("GET", "/families/{f}/me", (r, p) -> me(c, r, p.get(0)));
        rt.add("GET", "/families/{f}/members", (r, p) -> members(c, r, p.get(0)));
        rt.add("PUT", "/families/{f}/members/{sub}", (r, p) -> setRole(c, r, p.get(0), p.get(1)));
        rt.add("DELETE", "/families/{f}/members/{sub}", (r, p) -> removeMember(c, r, p.get(0), p.get(1)));
        rt.add("GET", "/families/{f}/invite", (r, p) -> invite(c, r, p.get(0)));
        rt.add("POST", "/families/{f}/invite/rotate", (r, p) -> rotateInvite(c, r, p.get(0)));
        rt.add("GET", "/families/{f}/settings", (r, p) -> Router.ok(settings(c, c.member(r, p.get(0)))));
        rt.add("PUT", "/families/{f}/settings", (r, p) -> putSettings(c, r, p.get(0)));
        rt.add("GET", "/families/{f}/leaderboard", (r, p) -> leaderboard(c, r, p.get(0)));
        rt.add("GET", "/families/{f}/dictionary", (r, p) -> dictionary(c, r, p.get(0)));
        rt.add("GET", "/families/{f}/cookbook", (r, p) -> cookbook(c, r, p.get(0)));
    }

    static JsonNode body(Http.Request r) {
        if (r.body() == null || r.body().isBlank()) return Json.M.createObjectNode();
        try { return Json.M.readTree(r.body()); } catch (Exception e) { throw new ApiError(400, "The request body is not valid JSON."); }
    }

    static String str(JsonNode b, String f, int max) {
        String s = b.hasNonNull(f) ? b.get(f).asText().trim() : "";
        return s.length() > max ? s.substring(0, max) : s;
    }

    /** Short code people can read aloud: no 0/O/1/I. */
    static String code(String seed) {
        String alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        StringBuilder sb = new StringBuilder();
        for (char ch : seed.replace("-", "").toCharArray()) {
            sb.append(alphabet.charAt((Character.digit(ch, 16) + sb.length() * 7 + ch) % alphabet.length()));
            if (sb.length() == 6) break;
        }
        return sb.toString();
    }

    private static Http.Response create(Ctx c, Http.Request r) {
        Http.Claims who = c.claims(r);
        JsonNode b = body(r);
        String name = str(b, "name", 60);
        if (name.isEmpty()) throw new ApiError(400, "Give the family a name.");
        String familyId = c.ids.get().replace("-", "").substring(0, 12);
        String invite = code(c.ids.get());
        String now = c.now();
        List<Write> w = new ArrayList<>();
        w.add(new Upsert(Store.family(familyId), "META", Ctx.attrs("name", name, "inviteCode", invite, "createdBy", who.sub(), "createdAt", now), new Absent()));
        w.add(new Upsert("INVITE#" + invite, "META", Ctx.attrs("familyId", familyId), new Absent()));
        w.add(new Upsert(Store.family(familyId), "MEMBER#" + who.sub(), Ctx.attrs("sub", who.sub(), "role", "FAMILY_ADMIN", "name", str(b, "displayName", 40), "joinedAt", now), new Absent()));
        w.add(Store.put("USER#" + who.sub(), "FAMILY#" + familyId, Ctx.attrs("familyId", familyId, "role", "FAMILY_ADMIN", "name", name)));
        c.commit(w);
        c.directory.setRole(who.sub(), null, "FAMILY_ADMIN");
        return Router.created(Map.of("familyId", familyId, "inviteCode", invite, "role", "FAMILY_ADMIN", "signInAgain", false));
    }

    private static Http.Response join(Ctx c, Http.Request r) {
        Http.Claims who = c.claims(r);
        JsonNode b = body(r);
        String invite = str(b, "code", 12).toUpperCase();
        Map<String, Object> inv = c.store.get("INVITE#" + invite, "META").orElseThrow(() -> new ApiError(404, "That invite code was not found."));
        String familyId = (String) inv.get("familyId");
        var existing = c.memberItem(familyId, who.sub());
        if (existing.isPresent()) return Router.ok(Map.of("familyId", familyId, "role", existing.get().get("role")));
        Map<String, Object> fam = c.store.get(Store.family(familyId), "META").orElseThrow(() -> new ApiError(404, "That invite code was not found."));
        c.commit(List.of(
            new Upsert(Store.family(familyId), "MEMBER#" + who.sub(), Ctx.attrs("sub", who.sub(), "role", "LEARNER", "name", str(b, "displayName", 40), "joinedAt", c.now()), new Absent()),
            Store.put("USER#" + who.sub(), "FAMILY#" + familyId, Ctx.attrs("familyId", familyId, "role", "LEARNER", "name", fam.get("name")))));
        c.directory.setRole(who.sub(), null, "LEARNER");
        return Router.ok(Map.of("familyId", familyId, "role", "LEARNER"));
    }

    private static Http.Response mine(Ctx c, Http.Request r) {
        Http.Claims who = c.claims(r);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> m : c.store.query("USER#" + who.sub(), "FAMILY#"))
            out.add(Ctx.attrs("familyId", m.get("familyId"), "name", m.get("name"), "role", m.get("role")));
        return Router.ok(Map.of("families", out));
    }

    /** Who the server thinks you are in this family: the role it will enforce, and your XP. */
    private static Http.Response me(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        int xp = c.store.get(Store.family(f), "XP#" + me.sub()).map(m -> ((Number) m.get("xp")).intValue()).orElse(0);
        Rules.RankInfo rank = Rules.rankFor(xp);
        String fname = c.store.get(Store.family(f), "META").map(m -> (String) m.get("name")).orElse("");
        return Router.ok(Ctx.attrs("sub", me.sub(), "role", me.role().name(), "name", me.name(), "familyId", f, "familyName", fname, "xp", xp,
            "rank", rank.name(), "nextRank", rank.nextName(), "nextRankAt", rank.nextAt()));
    }

    /**
     * Everyone in the family can see who is in it, with their role. Admins and Keepers also get each person's id, when they joined
     * and their XP, because they manage the list. A Learner sees names and roles, and which row is them.
     */
    private static Http.Response members(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        boolean manager = Ctx.manages(me);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> m : c.store.query(Store.family(f), "MEMBER#")) {
            String sub = (String) m.get("sub");
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("name", m.getOrDefault("name", ""));
            row.put("role", m.get("role"));
            row.put("you", sub.equals(me.sub()));
            if (manager || sub.equals(me.sub())) row.put("sub", sub);
            if (manager) {
                row.put("joinedAt", m.get("joinedAt"));
                row.put("xp", c.store.get(Store.family(f), "XP#" + sub).map(x -> ((Number) x.get("xp")).intValue()).orElse(0));
            }
            out.add(row);
        }
        return Router.ok(Map.of("members", out, "canManage", manager));
    }

    /** How many people could still run the family (Admin or Keeper) if `sub` stopped being one. */
    private static long otherManagers(Ctx c, String f, String sub) {
        return c.store.query(Store.family(f), "MEMBER#").stream()
            .filter(m -> !sub.equals(m.get("sub")) && ("FAMILY_ADMIN".equals(m.get("role")) || "KEEPER".equals(m.get("role")))).count();
    }

    private static Http.Response setRole(Ctx c, Http.Request r, String f, String sub) {
        Caller me = c.member(r, f);
        Ctx.require(me, Role.FAMILY_ADMIN, Role.KEEPER);
        String want = str(body(r), "role", 20);
        if (!List.of("KEEPER", "LEARNER", "FAMILY_ADMIN").contains(want)) throw new ApiError(400, "Role must be KEEPER, LEARNER or FAMILY_ADMIN.");
        Map<String, Object> target = c.memberItem(f, sub).orElseThrow(() -> new ApiError(404, "member not found"));
        String old = (String) target.get("role");
        if (old.equals(want)) return Router.ok(Map.of("sub", sub, "role", want, "signInAgain", false));
        // Only an Admin may make an Admin or take the Admin role away. A Keeper manages Learners and other Keepers.
        if ((want.equals("FAMILY_ADMIN") || old.equals("FAMILY_ADMIN")) && me.role() != Role.FAMILY_ADMIN) {
            c.commit(List.of(c.audit(me, "SET_ROLE", false, "only an Admin can grant or remove the Admin role")));
            throw new ApiError(403, "Only an Admin can grant or remove the Admin role.");
        }
        boolean wasManager = old.equals("FAMILY_ADMIN") || old.equals("KEEPER");
        if (wasManager && want.equals("LEARNER") && otherManagers(c, f, sub) == 0) throw new ApiError(409, "A family needs at least one Admin or Keeper. Make someone else one first.");
        c.commit(List.of(
            Store.put(Store.family(f), "MEMBER#" + sub, Ctx.attrs("role", want)),
            Store.put("USER#" + sub, "FAMILY#" + f, Ctx.attrs("role", want)),
            c.audit(me, "SET_ROLE", true, sub + ": " + old + " -> " + want)));
        c.directory.setRole(sub, old, want);
        return Router.ok(Map.of("sub", sub, "role", want, "signInAgain", false)); // takes effect at once: the record decides, not the token
    }

    /** Take someone out of the family, or leave it yourself. Their XP row goes too, so nobody lingers on the board. */
    private static Http.Response removeMember(Ctx c, Http.Request r, String f, String sub) {
        Caller me = c.member(r, f);
        boolean self = sub.equals(me.sub());
        if (!self) Ctx.require(me, Role.FAMILY_ADMIN, Role.KEEPER);
        Map<String, Object> target = c.memberItem(f, sub).orElseThrow(() -> new ApiError(404, "member not found"));
        String old = (String) target.get("role");
        if (!self && old.equals("FAMILY_ADMIN") && me.role() != Role.FAMILY_ADMIN) throw new ApiError(403, "Only an Admin can remove an Admin.");
        boolean wasManager = old.equals("FAMILY_ADMIN") || old.equals("KEEPER");
        if (wasManager && otherManagers(c, f, sub) == 0) throw new ApiError(409, "A family needs at least one Admin or Keeper. Make someone else one first.");
        c.commit(List.of(
            new Delete(Store.family(f), "MEMBER#" + sub),
            new Delete("USER#" + sub, "FAMILY#" + f),
            new Delete(Store.family(f), "XP#" + sub),
            c.audit(me, self ? "LEAVE_FAMILY" : "REMOVE_MEMBER", true, sub + " (" + old + ")")));
        c.directory.setRole(sub, old, null);
        return Router.ok(Map.of("removed", sub));
    }

    // ---- invite code ---------------------------------------------------------------------------------------

    /** The code to share. Admins and Keepers can read it any time, not just when the family is created. */
    private static Http.Response invite(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        Ctx.require(me, Role.FAMILY_ADMIN, Role.KEEPER);
        String code = c.store.get(Store.family(f), "META").map(m -> (String) m.get("inviteCode")).orElseThrow(() -> new ApiError(404, "family not found"));
        return Router.ok(Map.of("inviteCode", code));
    }

    /** A new code, and the old one stops working at once. For when a code was shared too widely. People already in stay in. */
    private static Http.Response rotateInvite(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        Ctx.require(me, Role.FAMILY_ADMIN, Role.KEEPER);
        String old = c.store.get(Store.family(f), "META").map(m -> (String) m.get("inviteCode")).orElseThrow(() -> new ApiError(404, "family not found"));
        String fresh = code(c.ids.get());
        List<Write> w = new ArrayList<>();
        w.add(new Upsert("INVITE#" + fresh, "META", Ctx.attrs("familyId", f), new Absent()));
        w.add(Store.put(Store.family(f), "META", Ctx.attrs("inviteCode", fresh)));
        if (old != null && !old.equals(fresh)) w.add(new Delete("INVITE#" + old, "META"));
        w.add(c.audit(me, "ROTATE_INVITE", true, "new invite code issued"));
        c.commit(w);
        return Router.ok(Map.of("inviteCode", fresh));
    }

    // ---- kitchen settings ---------------------------------------------------------------------------------

    static double katoriL(Ctx c, String familyId) {
        Object v = c.store.get(Store.family(familyId), "META").map(m -> m.get("katoriL")).orElse(null);
        return v instanceof Number n ? n.doubleValue() : Measures.DEFAULT_KATORI_L;
    }

    private static Map<String, Object> settings(Ctx c, Caller me) {
        double k = katoriL(c, me.familyId());
        return Map.of("katoriL", k, "katoriIsDefault", Math.abs(k - Measures.DEFAULT_KATORI_L) < 1e-9, "tbspMl", 15, "tspMl", 5);
    }

    private static Http.Response putSettings(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        if (me.role() != Role.KEEPER) { c.commit(List.of(c.audit(me, "SET_KATORI", false, me.role() + " may not change kitchen measures"))); throw new ApiError(403, "Only the Keeper can set the katori size."); }
        JsonNode b = body(r);
        if (!b.hasNonNull("katoriL") || !b.get("katoriL").isNumber()) throw new ApiError(400, "Send katoriL as a number of litres.");
        double k = b.get("katoriL").asDouble();
        if (!Measures.validKatori(k)) throw new ApiError(400, "A katori is between 0.05 and 0.5 litres. Check the number.");
        c.commit(List.of(Store.put(Store.family(f), "META", Ctx.attrs("katoriL", k)), c.audit(me, "SET_KATORI", true, "katori = " + k + " L")));
        return Router.ok(settings(c, me));
    }

    // ---- reading -----------------------------------------------------------------------------------------

    private static Http.Response leaderboard(Ctx c, Http.Request r, String f) {
        c.member(r, f); // family-only: never a public board
        List<Map<String, Object>> out = new ArrayList<>();
        int rank = 0;
        for (Map<String, Object> m : c.store.topByXp(Store.xpPk(f), 20)) {
            String sub = (String) m.get("sub");
            int xp = ((Number) m.get("xp")).intValue();
            String name = c.memberItem(f, sub).map(x -> (String) x.getOrDefault("name", "")).orElse("");
            out.add(Ctx.attrs("rank", ++rank, "sub", sub, "name", name, "xp", xp, "title", Rules.rankFor(xp).name()));
        }
        return Router.ok(Map.of("leaderboard", out));
    }

    private static Http.Response dictionary(Ctx c, Http.Request r, String f) {
        c.member(r, f);
        List<Units.Sample> samples = new ArrayList<>();
        for (Map<String, Object> item : c.store.query(Store.family(f), "QUEST#")) {
            if (!(item.get("doc") instanceof String d)) continue;
            JsonNode q = Ctx.parse(d);
            for (JsonNode a : q.get("andaaz")) {
                JsonNode rung = QuestRules.sealedRung(a);
                if (rung == null) continue;
                samples.add(new Units.Sample(a.get("cueId").asText(), a.hasNonNull("ingredient") ? a.get("ingredient").asText() : null, rung.get("value").asDouble(), rung.get("unit").asText()));
            }
        }
        List<Units.Sample> measured = new ArrayList<>();
        for (Map<String, Object> m : c.store.query(Store.family(f), "CAL#"))
            measured.add(new Units.Sample((String) m.get("phrase"), (String) m.get("ingredient"), ((Number) m.get("value")).doubleValue(), (String) m.get("unit")));
        // "entries" = what Dadi sealed in games; "calibrated" = what she measured with real spoons. Kept apart so each says where it came from.
        return Router.ok(Map.of("entries", Units.build(samples), "calibrated", Units.build(measured)));
    }

    private static Http.Response cookbook(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> item : c.store.query(Store.family(f), "QUEST#")) {
            if (!(item.get("doc") instanceof String d)) continue;
            JsonNode q = Ctx.parse(d);
            if (!q.get("status").asText().equals("published")) continue;
            String id = q.get("questId").asText();
            boolean finished = c.store.get(Store.family(f), "RUN#" + id + "#" + me.sub()).map(x -> Json.read((String) x.get("doc"), CookRules.Run.class).finished).orElse(false);
            out.add(Ctx.attrs("questId", id, "title", q.get("title").asText(), "titleHi", q.hasNonNull("titleHi") ? q.get("titleHi").asText() : null, "finished", finished));
        }
        return Router.ok(Map.of("cards", out));
    }
}
