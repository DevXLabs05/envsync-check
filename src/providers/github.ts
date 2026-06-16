import { execSync } from 'node:child_process';
import { Octokit } from '@octokit/rest';
import type { SourceProvider } from './types.js';
import type { EnvVariable } from '../types/index.js';
import { githubSecretsResponseSchema, githubVariablesResponseSchema } from '../types/index.js';

export class GithubProvider implements SourceProvider {
  private octokit: Octokit;
  private owner: string;
  private repo: string;
  private isOrgMode: boolean;

  constructor(
    private name: string,
    private repoString: string,
    private kinds: ('secrets' | 'variables')[],
    private githubToken?: string,
    orgMode?: boolean
  ) {
    const [owner, repo] = repoString.split('/');
    if (!owner) {
      throw new Error(`Invalid GitHub repo format: ${repoString}. Expected owner/repo`);
    }
    this.owner = owner;
    this.repo = repo || ''; // If orgMode is true, repo might not be strictly needed, but let's keep the split
    this.isOrgMode = !!orgMode;

    if (!this.isOrgMode && !this.repo) {
      throw new Error(`Invalid GitHub repo format: ${repoString}. Expected owner/repo`);
    }

    let token = this.githubToken || process.env.GITHUB_TOKEN;
    if (!token) {
      try {
        // Fallback to GitHub CLI
        token = execSync('gh auth token', { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      } catch (e) {
        // ignore
      }
    }

    if (!token) {
      throw new Error('GitHub token is required. Set GITHUB_TOKEN or use --github-token flag, or ensure gh cli is authenticated.');
    }

    this.octokit = new Octokit({ auth: token });
  }

  async getVariables(): Promise<EnvVariable[]> {
    const variables: EnvVariable[] = [];

    try {
      if (this.kinds.includes('secrets')) {
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          let data: any;
          if (this.isOrgMode) {
            const response = await this.octokit.rest.actions.listOrgSecrets({
              org: this.owner,
              per_page: 100,
              page,
            });
            data = githubSecretsResponseSchema.parse(response.data);
          } else {
            const response = await this.octokit.rest.actions.listRepoSecrets({
              owner: this.owner,
              repo: this.repo,
              per_page: 100,
              page,
            });
            data = githubSecretsResponseSchema.parse(response.data);
          }

          for (const secret of data.secrets) {
            variables.push({
              name: secret.name,
              valueAvailable: false,
              source: `github:${this.name}`,
            });
          }

          if (data.secrets.length < 100) hasMore = false;
          page++;
        }
      }

      if (this.kinds.includes('variables')) {
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          let data: any;
          if (this.isOrgMode) {
            const response = await this.octokit.rest.actions.listOrgVariables({
              org: this.owner,
              per_page: 100,
              page,
            });
            data = githubVariablesResponseSchema.parse(response.data);
          } else {
            const response = await this.octokit.rest.actions.listRepoVariables({
              owner: this.owner,
              repo: this.repo,
              per_page: 100,
              page,
            });
            data = githubVariablesResponseSchema.parse(response.data);
          }

          for (const variable of data.variables) {
            variables.push({
              name: variable.name,
              value: variable.value,
              valueAvailable: true,
              source: `github:${this.name}`,
            });
          }

          if (data.variables.length < 100) hasMore = false;
          page++;
        }
      }

      return variables;
    } catch (error: any) {
      if (error.status === 404) {
        throw new Error(`GitHub repository or org not found: ${this.owner}${this.repo ? '/' + this.repo : ''}`);
      }
      if (error.status === 403 || error.status === 401) {
        // Check for rate limit
        if (error.response?.headers && error.response.headers['x-ratelimit-remaining'] === '0') {
          throw new Error('GitHub API rate limit exceeded.');
        }
        throw new Error(`GitHub token has insufficient scopes or is invalid. Error: ${error.message}`);
      }
      throw new Error(`GitHub API error: ${error.message}`);
    }
  }
}
