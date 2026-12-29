import type { Connector, ConnectorType } from './types';

export const DEFAULT_GITHUB_BASE_URL = 'https://api.github.com';
export const MAX_CONNECTOR_NAME_LENGTH = 60;

export const CONNECTOR_TYPE_ORDER: ConnectorType[] = ['AWS_IAM', 'GITHUB_ORG'];

export const CONNECTOR_TYPE_META: Record<
  ConnectorType,
  { label: string; shortLabel: string; provider: string; source: string; description: string }
> = {
  AWS_IAM: {
    label: 'AWS IAM',
    shortLabel: 'AWS',
    provider: 'Amazon Web Services',
    source: 'connector_aws_iam',
    description: 'Users, groups, roles, managed and inline policies, and role trust relationships.',
  },
  GITHUB_ORG: {
    label: 'GitHub organization',
    shortLabel: 'GitHub',
    provider: 'GitHub',
    source: 'connector_github_org',
    description: 'Members, owners, teams, repositories, and team repository permissions.',
  },
};

export interface ConnectorFormValues {
  type: ConnectorType;
  name: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  organization: string;
  token: string;
  baseUrl: string;
}

export type ConnectorFormField = Exclude<keyof ConnectorFormValues, 'type'>;

export type ConnectorFormErrors = Partial<Record<ConnectorFormField, string>>;

export function createEmptyConnectorForm(type: ConnectorType = 'AWS_IAM'): ConnectorFormValues {
  return {
    type,
    name: '',
    region: '',
    accessKeyId: '',
    secretAccessKey: '',
    sessionToken: '',
    organization: '',
    token: '',
    baseUrl: '',
  };
}

const REGION_PATTERN = /^[a-z]{2}(-[a-z0-9]+)+-\d+$/i;
const ORGANIZATION_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;

export function validateConnectorForm(values: ConnectorFormValues): ConnectorFormErrors {
  const errors: ConnectorFormErrors = {};
  const name = values.name.trim();
  if (!name) {
    errors.name = 'Connector name is required.';
  } else if (name.length > MAX_CONNECTOR_NAME_LENGTH) {
    errors.name = `Connector name must be at most ${MAX_CONNECTOR_NAME_LENGTH} characters.`;
  } else if (CONTROL_CHARACTER_PATTERN.test(name)) {
    errors.name = 'Connector name must not contain control characters.';
  }

  if (values.type === 'AWS_IAM') {
    const region = values.region.trim();
    if (!region) {
      errors.region = 'AWS region is required.';
    } else if (!REGION_PATTERN.test(region)) {
      errors.region = 'Use an AWS region such as us-east-1.';
    }

    const accessKeyId = values.accessKeyId.trim();
    if (!accessKeyId) {
      errors.accessKeyId = 'AWS access key ID is required.';
    } else if (accessKeyId.length < 8 || accessKeyId.length > 128 || /\s/.test(accessKeyId)) {
      errors.accessKeyId = 'AWS access key ID must be 8-128 characters without whitespace.';
    }

    const secretAccessKey = values.secretAccessKey.trim();
    if (!secretAccessKey) {
      errors.secretAccessKey = 'AWS secret access key is required.';
    } else if (secretAccessKey.length > 256) {
      errors.secretAccessKey = 'AWS secret access key is too long.';
    }

    if (values.sessionToken.trim().length > 2048) {
      errors.sessionToken = 'AWS session token is too long.';
    }
  } else {
    const organization = values.organization.trim();
    if (!organization) {
      errors.organization = 'GitHub organization is required.';
    } else if (!ORGANIZATION_PATTERN.test(organization)) {
      errors.organization = 'Use the organization login (letters, digits, hyphens; max 39 characters).';
    }

    const token = values.token.trim();
    if (!token) {
      errors.token = 'GitHub access token is required.';
    } else if (/\s/.test(token)) {
      errors.token = 'GitHub access token must not contain whitespace.';
    } else if (token.length > 512) {
      errors.token = 'GitHub access token is too long.';
    }

    const baseUrl = values.baseUrl.trim();
    if (baseUrl) {
      if (baseUrl.length > 300) {
        errors.baseUrl = 'GitHub API base URL is too long.';
      } else {
        let parsed: URL | null = null;
        try {
          parsed = new URL(baseUrl);
        } catch {
          parsed = null;
        }
        if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
          errors.baseUrl = 'GitHub API base URL must be an absolute http or https URL.';
        } else if (parsed.search || parsed.hash || baseUrl.includes('?') || baseUrl.includes('#')) {
          errors.baseUrl = 'GitHub API base URL must not contain a query string or fragment.';
        } else if (parsed.username || parsed.password) {
          errors.baseUrl = 'GitHub API base URL must not contain embedded credentials.';
        }
      }
    }
  }

  return errors;
}

export function buildConnectorConfig(values: ConnectorFormValues): Record<string, string> {
  if (values.type === 'AWS_IAM') {
    const config: Record<string, string> = {
      region: values.region.trim().toLowerCase(),
      accessKeyId: values.accessKeyId.trim(),
      secretAccessKey: values.secretAccessKey.trim(),
    };
    const sessionToken = values.sessionToken.trim();
    if (sessionToken) {
      config.sessionToken = sessionToken;
    }
    return config;
  }

  const config: Record<string, string> = {
    organization: values.organization.trim(),
    token: values.token.trim(),
  };
  const baseUrl = values.baseUrl.trim().replace(/\/+$/, '');
  if (baseUrl) {
    config.baseUrl = baseUrl;
  }
  return config;
}

export function connectorSummaryText(connector: Connector): string {
  const summary = connector.summary ?? {};
  if (connector.type === 'AWS_IAM') {
    const region = typeof summary.region === 'string' ? summary.region : '';
    return region ? `Region ${region}` : CONNECTOR_TYPE_META.AWS_IAM.label;
  }
  const organization = typeof summary.organization === 'string' ? summary.organization : '';
  const baseUrl = typeof summary.baseUrl === 'string' ? summary.baseUrl : '';
  const parts: string[] = [
    organization ? `Organization ${organization}` : CONNECTOR_TYPE_META.GITHUB_ORG.label,
  ];
  if (baseUrl && baseUrl !== DEFAULT_GITHUB_BASE_URL) {
    parts.push(baseUrl);
  }
  return parts.join(' · ');
}
