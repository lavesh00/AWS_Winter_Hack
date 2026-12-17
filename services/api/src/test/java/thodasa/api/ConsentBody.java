package thodasa.api;

import java.util.List;
import java.util.Map;

final class ConsentBody {
    static final List<String> ALL = List.of("own_or_permission", "hands_only", "processing", "expiry_delete");

    static Map<String, Object> ok() {
        return Map.of("fileName", "halwa.mp4", "mime", "video/mp4", "sizeBytes", 5_000_000, "durationSec", 42.5, "consent", ALL);
    }
}
