package thodasa.api.engine;

import java.util.List;
import java.util.Optional;

/**
 * Rasoi Live, the other direction: what a cook can tell Dadi about the pan with one tap. Fixed words again, so a status is something Dadi
 * can read at a glance and never free text from a child. They describe what the cook SEES; none says food is done or safe.
 */
public final class Statuses {
    private Statuses() {}

    public record Status(String code, String hi, String en, boolean needsDadi) {}

    public static final List<Status> ALL = List.of(
        new Status("JUST_ADDED", "अभी डाला है।", "I just added it.", false),
        new Status("COLOUR_CHANGING", "रंग बदल रहा है।", "The colour is changing.", false),
        new Status("LOOKS_LIKE_CLIP", "वीडियो जैसा लग रहा है।", "It looks like the video.", false),
        new Status("LEAVING_WATER", "पानी छोड़ रहा है।", "It is leaving water.", false),
        new Status("STICKING", "कढ़ाई में चिपक रहा है।", "It is sticking to the pan.", true),
        new Status("SMOKING", "धुआँ आ रहा है।", "It is smoking.", true),
        new Status("NOT_SURE", "समझ नहीं आ रहा, देखिए।", "I am not sure. Please look.", true));

    public static Optional<Status> find(String code) { return ALL.stream().filter(s -> s.code().equals(code)).findFirst(); }
}
