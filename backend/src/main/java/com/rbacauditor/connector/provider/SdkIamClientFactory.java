package com.rbacauditor.connector.provider;

import com.rbacauditor.connector.domain.ConnectorConfig;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.services.iam.IamClient;

/** Default AWS SDK v2 client factory used by {@link AwsIamConnector} outside tests. */
@Component
public class SdkIamClientFactory implements IamClientFactory {

    @Override
    public IamClient create(ConnectorConfig config) {
        return AwsIamConnector.buildClient(config);
    }
}
