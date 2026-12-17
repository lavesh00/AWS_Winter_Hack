package thodasa.api.aws;

import java.util.Optional;
import software.amazon.awssdk.services.bedrockruntime.BedrockRuntimeClient;
import software.amazon.awssdk.services.bedrockruntime.model.*;
import thodasa.api.http.Ports;

/**
 * Runs a Bedrock Guardrail over text before it is spoken. It fails CLOSED: if the check cannot run, the text is not spoken
 * (the app falls back to the browser voice, which says the same words with no AI in the loop).
 */
public final class BedrockGuard implements Ports.TextGuard {
    private final BedrockRuntimeClient bedrock;
    private final String id, version;

    public BedrockGuard(BedrockRuntimeClient bedrock, String id, String version) { this.bedrock = bedrock; this.id = id; this.version = version; }

    public static ApplyGuardrailRequest request(String id, String version, String text) {
        return ApplyGuardrailRequest.builder().guardrailIdentifier(id).guardrailVersion(version).source(GuardrailContentSource.OUTPUT)
            .content(GuardrailContentBlock.fromText(GuardrailTextBlock.builder().text(text).build())).build();
    }

    @Override public Optional<String> blocked(String text) {
        try {
            ApplyGuardrailResponse r = bedrock.applyGuardrail(request(id, version, text));
            return r.action() == GuardrailAction.GUARDRAIL_INTERVENED ? Optional.of("The safety filter did not allow this text to be read aloud.") : Optional.empty();
        } catch (RuntimeException e) {
            System.err.println("guardrail check failed: " + e);
            return Optional.of("The safety check is not available right now, so this was not read aloud.");
        }
    }
}
