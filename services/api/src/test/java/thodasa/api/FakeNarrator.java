package thodasa.api;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import thodasa.api.http.Ports;

/** A voice that records what it was asked to say and caches by content, like the real one. */
final class FakeNarrator implements Ports.Narrator {
    final List<String> spoken = new ArrayList<>();   // every text actually synthesized
    final Set<String> cache = new HashSet<>();
    int calls;

    @Override public boolean enabled() { return true; }

    @Override public Audio audio(String text, String lang, int seconds) {
        calls++;
        String key = lang + "|" + text;
        boolean fresh = cache.add(key);
        if (fresh) spoken.add(lang + ": " + text);
        return new Audio("https://fake-audio.test/" + Integer.toHexString(key.hashCode()) + ".mp3", fresh);
    }
}
