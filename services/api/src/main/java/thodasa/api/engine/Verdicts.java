package thodasa.api.engine;

import java.util.List;
import java.util.Optional;

/** Rasoi Live: the one-tap verdicts. The words are fixed here so a voice can only ever say these. */
public final class Verdicts {
    private Verdicts() {}

    public record Verdict(String code, String hi, String en) {}

    public static final List<Verdict> ALL = List.of(
        new Verdict("SHABAASH", "शाबाश!", "Shabaash! Well done."),
        new Verdict("THODA_AUR_BHUNO", "थोड़ा और भूनो।", "Roast it a little longer."),
        new Verdict("AANCH_KAM_KARO", "आँच कम करो।", "Lower the flame."),
        new Verdict("CHALATE_RAHO", "चलाते रहो।", "Keep stirring."),
        new Verdict("RUKO_DHYAN_SE", "रुको, ध्यान से।", "Wait. Go carefully."),
        new Verdict("AGLA_STEP", "अब अगला कदम।", "Now the next step."));

    public static Optional<Verdict> find(String code) { return ALL.stream().filter(v -> v.code().equals(code)).findFirst(); }

    public static final int PER_MINUTE = 12;
}
