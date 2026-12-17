package thodasa.api.http;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import thodasa.api.engine.*;
import thodasa.api.http.Ctx.Caller;
import thodasa.api.store.Store;
import thodasa.api.store.Store.GrantXp;
import thodasa.api.store.Store.Write;

/**
 * Dadi Units calibration. Only the Keeper measures: she pours what she means by a word, measures it with real spoons, and
 * types the real amount. The dictionary then shows "mutthi of atta = 3.5 tbsp, 4 samples". No model supplies a number.
 */
final class CalibrationRoutes {
    private CalibrationRoutes() {}

    static void register(Router rt, Ctx c) {
        rt.add("GET", "/families/{f}/calibration", (r, p) -> list(c, r, p.get(0)));
        rt.add("POST", "/families/{f}/calibration", (r, p) -> add(c, r, p.get(0)));
    }

    private static String day(Ctx c) { return Streaks.istDay(c.now()).toString(); }

    private static Http.Response list(Ctx c, Http.Request r, String f) {
        c.member(r, f);
        List<Map<String, Object>> rows = new ArrayList<>();
        List<Units.Sample> samples = new ArrayList<>();
        for (Map<String, Object> m : c.store.query(Store.family(f), "CAL#")) {
            rows.add(Ctx.attrs("id", m.get("id"), "phrase", m.get("phrase"), "ingredient", m.get("ingredient"), "value", m.get("value"), "unit", m.get("unit"), "at", m.get("at")));
            samples.add(new Units.Sample((String) m.get("phrase"), (String) m.get("ingredient"), ((Number) m.get("value")).doubleValue(), (String) m.get("unit")));
        }
        int paidToday = paidToday(c, f);
        List<Map<String, Object>> recent = rows.size() > 30 ? rows.subList(rows.size() - 30, rows.size()) : rows;
        return Router.ok(Map.of("entries", Units.build(samples), "recent", recent, "suggested", Calibration.SUGGESTED, "units", Calibration.UNITS,
            "paidRoundsLeftToday", Math.max(0, Calibration.PAID_ROUNDS_PER_DAY - paidToday), "xpPerRound", Rules.CALIBRATION_ROUND));
    }

    private static int paidToday(Ctx c, String f) {
        int n = 0;
        String today = day(c);
        for (Map<String, Object> m : c.store.query(Store.family(f), "CAL#"))
            if (Boolean.TRUE.equals(m.get("paid")) && today.equals(m.get("day"))) n++;
        return n;
    }

    private static Http.Response add(Ctx c, Http.Request r, String f) {
        Caller me = c.member(r, f);
        if (me.role() != Role.KEEPER) {
            c.commit(List.of(c.audit(me, "CALIBRATE", false, "only the Keeper measures her own units")));
            throw new ApiError(403, "Only the Keeper can calibrate her units.");
        }
        JsonNode b = FamilyRoutes.body(r);
        Calibration.Clean s = Calibration.validate(FamilyRoutes.str(b, "phrase", 60), FamilyRoutes.str(b, "ingredient", 60),
            b.hasNonNull("value") && b.get("value").isNumber() ? b.get("value").asDouble() : null, FamilyRoutes.str(b, "unit", 10));
        String today = day(c);
        boolean repeat = false;
        for (Map<String, Object> m : c.store.query(Store.family(f), "CAL#"))
            if (today.equals(m.get("day")) && s.phrase().equals(m.get("phrase")) && java.util.Objects.equals(s.ingredient(), m.get("ingredient"))
                && ((Number) m.get("value")).doubleValue() == s.value() && s.unit().equals(m.get("unit"))) repeat = true;
        boolean paid = Calibration.paid(paidToday(c, f), repeat);

        String id = c.now() + "-" + c.ids.get().substring(0, 8);
        List<Write> w = new ArrayList<>();
        w.add(Store.put(Store.family(f), "CAL#" + id, Ctx.attrs("id", id, "phrase", s.phrase(), "ingredient", s.ingredient(), "value", s.value(), "unit", s.unit(),
            "at", c.now(), "day", today, "paid", paid, "by", me.sub())));
        if (paid) w.add(new GrantXp(f, Rules.ActionId.calibration("CAL-" + id, 1), me.sub(), Rules.CALIBRATION_ROUND, "Calibration round", c.now()));
        w.add(c.audit(me, "CALIBRATE", true, s.phrase() + " = " + s.value() + " " + s.unit()));
        c.commit(w);

        Map<String, String> ev = new LinkedHashMap<>();
        ev.put("calUnits", s.phrase() + "|" + (s.ingredient() == null ? "" : s.ingredient()));
        if (s.phrase().contains("katori")) ev.put("katoriCal", s.phrase());
        Tally.bump(c, f, me.sub(), ev);
        return Router.created(Map.of("id", id, "xpGranted", paid ? Rules.CALIBRATION_ROUND : 0,
            "note", paid ? "Saved to Dadi's units." : repeat ? "Saved. The same measurement today does not pay twice." : "Saved. Today's paid rounds are used up; it still counts in the dictionary."));
    }
}
