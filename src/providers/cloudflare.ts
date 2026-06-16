import type { SourceProvider } from './types.js';
import type { EnvVariable } from '../types/index.js';
import { cloudflarePagesResponseSchema } from '../types/index.js';

export class CloudflareProvider implements SourceProvider {
  private accountId: string;
  private token: string;
  private project: string;
  private environment: string;

  constructor(
    private name: string,
    project: string,
    environment: string,
    cloudflareToken?: string,
    cloudflareAccountId?: string,
  ) {
    this.project = project;
    this.environment = environment;

    const token = cloudflareToken || process.env.CLOUDFLARE_API_TOKEN;
    const accountId = cloudflareAccountId || process.env.CLOUDFLARE_ACCOUNT_ID;

    if (!token) {
      throw new Error(
        'Cloudflare API token is required. Set CLOUDFLARE_API_TOKEN or use --cloudflare-token flag.',
      );
    }
    if (!accountId) {
      throw new Error(
        'Cloudflare Account ID is required. Set CLOUDFLARE_ACCOUNT_ID or use --cloudflare-account-id flag.',
      );
    }

    this.token = token;
    this.accountId = accountId;
  }

  async getVariables(): Promise<EnvVariable[]> {
    const url = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/pages/projects/${this.project}`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error(`Cloudflare Pages project not found: ${this.project}`);
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error('Cloudflare API token is invalid or has insufficient permissions.');
      }
      if (response.status === 429) {
        throw new Error('Cloudflare API rate limit exceeded.');
      }
      throw new Error(`Cloudflare API error: ${response.status} ${response.statusText}`);
    }

    const rawData = await response.json();
    const data = cloudflarePagesResponseSchema.parse(rawData);

    if (!data.success) {
      throw new Error(`Cloudflare API error: ${JSON.stringify(data.errors)}`);
    }

    const deploymentConfigs = data.result?.deployment_configs;
    const envConfig = deploymentConfigs?.[this.environment];

    if (!envConfig || !envConfig.env_vars) {
      return []; // No variables in this environment
    }

    const envVars = envConfig.env_vars;
    return Object.entries(envVars).map(([key, valueObj]: [string, any]) => ({
      name: key,
      value: valueObj.value,
      valueAvailable: true,
      source: `cloudflare:${this.name}`,
    }));
  }
}
