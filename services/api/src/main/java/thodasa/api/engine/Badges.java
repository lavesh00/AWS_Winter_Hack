package thodasa.api.engine;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The sixteen badges and the Sardi Pass. A badge is earned from a COUNT of distinct events (each event has an id, so replaying a
 * request can never count twice). Badges and tiers are cosmetic: they never grant XP and never unlock a rule.
 */
public final class Badges {
    private Badges() {}

    public record Def(String id, String name, String key, int need, String how) {}

    public static final List<Def> DEFS = List.of(
        new Def("first_tadka", "First Tadka", "levels", 1, "Finish your first cook-along step."),
        new Def("andaaz_sniper", "Andaaz Sniper", "exact", 3, "Guess 3 amounts exactly in Thoda Sa?."),
        new Def("dadi_approved", "Dadi Approved", "boss3", 1, "Earn 3 stars from Dadi on a photo."),
        new Def("party_host", "Family Party Host", "hosted", 1, "Host a Thoda Sa? room."),
        new Def("midnight_chef", "Midnight Hostel Chef", "midnight", 1, "Finish a step between midnight and 4 AM."),
        new Def("halwa_champion", "Gajar Halwa Champion", "halwa", 1, "Finish a gajar halwa quest."),
        new Def("unit_whisperer", "Unit Whisperer", "calUnits", 10, "Calibrate 10 of Dadi's units against real spoons."),
        new Def("zero_waste_katori", "Zero Waste Katori", "katoriCal", 1, "Calibrate Dadi's katori."),
        new Def("rasoi_live_duo", "Rasoi Live Duo", "duo", 1, "Cook while Dadi guides you live."),
        new Def("sardi_tier3", "Sardi Pass Tier 3", "sardi", 3, "Reach tier 3 of the Sardi Pass."),
        new Def("lohri_legend", "Lohri Legend", "lohri", 1, "Finish a Lohri quest during Lohri."),
        new Def("sankranti_sweet_tooth", "Sankranti Sweet Tooth", "sankranti", 1, "Finish a Sankranti quest during Sankranti."),
        new Def("recipe_saved", "Recipe Saved", "saved", 1, "Publish a recipe for the family."),
        new Def("perfectionist", "Perfectionist", "perfect", 1, "Pass Dadi Approval on the first photo."),
        new Def("early_bird", "Early Bird", "early", 1, "Finish a step between 4 and 8 AM."),
        new Def("saathi", "Saathi", "saathi", 1, "Finish a recipe someone else in the family filmed."));

    public record Tier(int n, String name, int xp, String reward) {}

    public static final List<Tier> SARDI = List.of(
        new Tier(1, "Kambal", 300, "Kesar card frame"),
        new Tier(2, "Angeethi", 700, "Dadi's voice pack"),
        new Tier(3, "Sunehri Kadhai", 1300, "Golden kadhai frame"));

    public static int sardiTier(int xp) {
        int t = 0;
        for (Tier x : SARDI) if (xp >= x.xp()) t = x.n();
        return t;
    }

    public record Status(String id, String name, String how, boolean earned, int have, int need) {}

    /** `tally` maps a key to the ids of the distinct events counted so far. */
    public static List<Status> evaluate(Map<String, Set<String>> tally, int xp) {
        List<Status> out = new ArrayList<>();
        for (Def d : DEFS) {
            int have = d.key().equals("sardi") ? sardiTier(xp) : tally.getOrDefault(d.key(), Set.of()).size();
            out.add(new Status(d.id(), d.name(), d.how(), have >= d.need(), Math.min(have, d.need()), d.need()));
        }
        return out;
    }
}
