package thodasa.api.aws;

import software.amazon.awssdk.services.cognitoidentityprovider.CognitoIdentityProviderClient;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminAddUserToGroupRequest;
import software.amazon.awssdk.services.cognitoidentityprovider.model.AdminRemoveUserFromGroupRequest;
import thodasa.api.http.Ports;

/**
 * Keeps the Cognito group in step with the family role. The membership record in DynamoDB stays authoritative, so a failure
 * here is logged, not fatal: the user is told to sign in again, and an admin can retry the role change.
 */
public final class CognitoDirectory implements Ports.Directory {
    private final CognitoIdentityProviderClient idp;
    private final String poolId;

    public CognitoDirectory(CognitoIdentityProviderClient idp, String poolId) { this.idp = idp; this.poolId = poolId; }

    @Override public void setRole(String sub, String oldRole, String newRole) {
        try {
            if (oldRole != null && !oldRole.equals(newRole)) idp.adminRemoveUserFromGroup(AdminRemoveUserFromGroupRequest.builder().userPoolId(poolId).username(sub).groupName(oldRole).build());
            if (newRole != null && !"LEARNER".equals(newRole)) idp.adminAddUserToGroup(AdminAddUserToGroupRequest.builder().userPoolId(poolId).username(sub).groupName(newRole).build());
        } catch (RuntimeException e) {
            System.err.println("could not update Cognito group for " + sub + ": " + e);
        }
    }
}
