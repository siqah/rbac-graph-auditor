package com.rbacauditor.connector;

import software.amazon.awssdk.services.iam.IamClient;

/** Creates an AWS IAM client for one sync. Overridable in tests with a mocked client. */
@FunctionalInterface
public interface IamClientFactory {
    IamClient create(ConnectorConfig config);
}
