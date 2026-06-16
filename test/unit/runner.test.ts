import { describe, it, expect, vi } from 'vitest';
import { runScan, createProvider } from '../../src/core/runner.js';
import type { SourceConfig } from '../../src/types/index.js';

describe('runner', () => {
  it('should create providers', () => {
    const localConf: SourceConfig = { type: 'local', name: 'loc', path: '.env' };
    const p1 = createProvider(localConf);
    expect(p1.getVariables).toBeDefined();

    const ghConf: SourceConfig = { type: 'github', name: 'gh', repo: 'o/r', kinds: ['secrets'], org: false };
    const p2 = createProvider(ghConf, { githubToken: 'fake' });
    expect(p2.getVariables).toBeDefined();

    const cfConf: SourceConfig = { type: 'cloudflare', name: 'cf', project: 'p', environment: 'production' };
    const p3 = createProvider(cfConf, { cloudflareToken: 'fake', cloudflareAccountId: 'fake' });
    expect(p3.getVariables).toBeDefined();
  });

  it('should throw on unknown provider', () => {
    expect(() => createProvider({ type: 'unknown' as any, name: 'u' })).toThrow(/Unknown source type/);
  });

  it('should run scan successfully', async () => {
    const config = {
      reference: 'loc',
      sources: [
        { type: 'local' as const, name: 'loc', path: '.env' },
      ],
      ignore: [],
      mapping: {},
    };

    // We can test this by importing the local provider and mocking its getVariables
    const { LocalProvider } = await import('../../src/providers/local.js');
    const spy = vi.spyOn(LocalProvider.prototype, 'getVariables').mockResolvedValue([
      { name: 'FOO', value: '1', valueAvailable: true, source: 'local:loc' },
    ]);

    const result = await runScan(config);
    expect(result.summary.missing).toBe(0);
    expect(result.details.mismatched).toHaveLength(0);
    spy.mockRestore();
  });

  it('should throw if reference is not found', async () => {
    const config = {
      reference: 'missing-ref',
      sources: [
        { type: 'local' as const, name: 'loc', path: '.env' },
      ],
      ignore: [],
      mapping: {},
    };

    const { LocalProvider } = await import('../../src/providers/local.js');
    const spy = vi.spyOn(LocalProvider.prototype, 'getVariables').mockResolvedValue([]);
    await expect(runScan(config)).rejects.toThrow(/Reference source missing-ref not found/);
    spy.mockRestore();
  });

  it('should throw if provider fails', async () => {
    const config = {
      reference: 'loc',
      sources: [
        { type: 'local' as const, name: 'loc', path: '.env' },
      ],
      ignore: [],
      mapping: {},
    };

    const { LocalProvider } = await import('../../src/providers/local.js');
    const spy = vi.spyOn(LocalProvider.prototype, 'getVariables').mockRejectedValue(new Error('Read error'));
    await expect(runScan(config)).rejects.toThrow(/Failed to fetch from loc: Read error/);
    spy.mockRestore();
  });
});
