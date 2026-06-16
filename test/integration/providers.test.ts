import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { GithubProvider } from '../../src/providers/github.js';
import { CloudflareProvider } from '../../src/providers/cloudflare.js';

const server = setupServer(
  http.get('https://api.github.com/repos/owner/repo/actions/secrets', () => {
    return HttpResponse.json({ total_count: 1, secrets: [{ name: 'FAKE_SECRET' }] });
  }),
  http.get('https://api.github.com/repos/owner/repo/actions/variables', () => {
    return HttpResponse.json({
      total_count: 1,
      variables: [{ name: 'FAKE_VAR', value: 'FAKE_VALUE_123' }],
    });
  }),
  http.get('https://api.cloudflare.com/client/v4/accounts/acct_123/pages/projects/my-proj', () => {
    return HttpResponse.json({
      success: true,
      result: {
        deployment_configs: {
          production: {
            env_vars: {
              FAKE_CF_VAR: { value: 'FAKE_VALUE_123' },
            },
          },
        },
      },
    });
  }),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('GitHub Provider', () => {
  it('should fetch secrets and variables', async () => {
    const provider = new GithubProvider('gh', 'owner/repo', ['secrets', 'variables'], 'fake-token');
    const vars = await provider.getVariables();
    expect(vars).toHaveLength(2);
    expect(vars.find((v) => v.name === 'FAKE_SECRET')?.valueAvailable).toBe(false);
    expect(vars.find((v) => v.name === 'FAKE_VAR')?.value).toBe('FAKE_VALUE_123');
  });

  it('should throw on auth failure', async () => {
    server.use(
      http.get('https://api.github.com/repos/owner/repo/actions/secrets', () => {
        return new HttpResponse(null, { status: 401 });
      }),
    );
    const provider = new GithubProvider('gh', 'owner/repo', ['secrets'], 'fake-token');
    await expect(provider.getVariables()).rejects.toThrow(/insufficient scopes or is invalid/);
  });

  it('should throw on repo not found', async () => {
    server.use(
      http.get('https://api.github.com/repos/owner/missing-repo/actions/secrets', () => {
        return new HttpResponse(null, { status: 404 });
      }),
    );
    const provider = new GithubProvider('gh', 'owner/missing-repo', ['secrets'], 'fake-token');
    await expect(provider.getVariables()).rejects.toThrow(/repository or org not found/);
  });
});

describe('Cloudflare Provider', () => {
  it('should fetch variables', async () => {
    const provider = new CloudflareProvider(
      'cf',
      'my-proj',
      'production',
      'fake-token',
      'acct_123',
    );
    const vars = await provider.getVariables();
    expect(vars).toHaveLength(1);
    expect(vars[0].name).toBe('FAKE_CF_VAR');
    expect(vars[0].value).toBe('FAKE_VALUE_123');
  });

  it('should handle empty result (no variables)', async () => {
    server.use(
      http.get(
        'https://api.cloudflare.com/client/v4/accounts/acct_123/pages/projects/empty-proj',
        () => {
          return HttpResponse.json({
            success: true,
            result: {
              deployment_configs: {
                production: {}, // No env_vars
              },
            },
          });
        },
      ),
    );
    const provider = new CloudflareProvider(
      'cf',
      'empty-proj',
      'production',
      'fake-token',
      'acct_123',
    );
    const vars = await provider.getVariables();
    expect(vars).toHaveLength(0);
  });

  it('should throw on project not found', async () => {
    server.use(
      http.get(
        'https://api.cloudflare.com/client/v4/accounts/acct_123/pages/projects/my-proj',
        () => {
          return new HttpResponse(null, { status: 404 });
        },
      ),
    );
    const provider = new CloudflareProvider(
      'cf',
      'my-proj',
      'production',
      'fake-token',
      'acct_123',
    );
    await expect(provider.getVariables()).rejects.toThrow(/project not found/);
  });

  it('should throw on auth failure', async () => {
    server.use(
      http.get(
        'https://api.cloudflare.com/client/v4/accounts/acct_123/pages/projects/my-proj',
        () => {
          return new HttpResponse(null, { status: 403 });
        },
      ),
    );
    const provider = new CloudflareProvider(
      'cf',
      'my-proj',
      'production',
      'fake-token',
      'acct_123',
    );
    await expect(provider.getVariables()).rejects.toThrow(
      /invalid or has insufficient permissions/,
    );
  });

  it('should throw on rate limit', async () => {
    server.use(
      http.get(
        'https://api.cloudflare.com/client/v4/accounts/acct_123/pages/projects/my-proj',
        () => {
          return new HttpResponse(null, { status: 429 });
        },
      ),
    );
    const provider = new CloudflareProvider(
      'cf',
      'my-proj',
      'production',
      'fake-token',
      'acct_123',
    );
    await expect(provider.getVariables()).rejects.toThrow(/rate limit exceeded/);
  });
});
