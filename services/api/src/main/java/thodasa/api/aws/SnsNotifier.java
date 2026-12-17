package thodasa.api.aws;

import software.amazon.awssdk.services.sns.SnsClient;
import software.amazon.awssdk.services.sns.model.PublishRequest;
import thodasa.api.http.Ports;

/** Publishes the family digest to one SNS topic. People opt in by confirming their own email subscription to that topic. */
public final class SnsNotifier implements Ports.Notifier {
    static final int MAX_SUBJECT = 100;
    private final SnsClient sns;
    private final String topicArn;

    public SnsNotifier(SnsClient sns, String topicArn) { this.sns = sns; this.topicArn = topicArn; }

    @Override public boolean enabled() { return true; }

    public static PublishRequest request(String topicArn, String subject, String body) {
        String s = subject.replaceAll("[\\r\\n]+", " ");
        return PublishRequest.builder().topicArn(topicArn).subject(s.length() > MAX_SUBJECT ? s.substring(0, MAX_SUBJECT) : s).message(body).build();
    }

    @Override public void publish(String subject, String body) { sns.publish(request(topicArn, subject, body)); }
}
