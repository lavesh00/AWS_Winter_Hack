package thodasa.api.engine;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;

/** One shared mapper. Unknown fields are ignored on read so older stored items keep loading. */
public final class Json {
    private Json() {}

    public static final ObjectMapper M = new ObjectMapper()
        .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
        .configure(SerializationFeature.FAIL_ON_EMPTY_BEANS, false)
        .setSerializationInclusion(JsonInclude.Include.NON_NULL);

    public static String write(Object o) {
        try { return M.writeValueAsString(o); } catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }

    public static <T> T read(String s, Class<T> c) {
        try { return M.readValue(s, c); } catch (JsonProcessingException e) { throw new IllegalArgumentException("bad json: " + e.getOriginalMessage()); }
    }

    public static <T> T read(String s, com.fasterxml.jackson.core.type.TypeReference<T> t) {
        try { return M.readValue(s, t); } catch (JsonProcessingException e) { throw new IllegalArgumentException("bad json: " + e.getOriginalMessage()); }
    }

    /** Deep copy, so a reducer can mutate its copy and leave the caller's state untouched. */
    public static <T> T copy(T o, Class<T> c) { return M.convertValue(o, c); }
}
