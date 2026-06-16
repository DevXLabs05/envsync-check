import { describe, it, expect } from 'vitest';
import { envsyncConfigSchema } from '../../src/types/index.js';

describe('Config Validation', () => {
  it('should validate a correct config', () => {
    const config = {
      reference: '.env.example',
      sources: [
        { type: 'local', name: 'local-env', path: '.env' },
        { type: 'github', name: 'gh', repo: 'owner/repo', kinds: ['secrets'] },
      ],
      ignore: ['NODE_ENV'],
      mapping: { FOO: 'BAR' },
    };
    const parsed = envsyncConfigSchema.parse(config);
    expect(parsed.reference).toBe('.env.example');
    expect(parsed.sources).toHaveLength(2);
  });

  it('should fail on invalid source type', () => {
    const config = {
      reference: '.env',
      sources: [{ type: 'unknown', name: 'foo' }],
    };
    expect(() => envsyncConfigSchema.parse(config)).toThrow();
  });

  it('should use default reference if not provided', () => {
    const config = {
      sources: [],
    };
    const parsed = envsyncConfigSchema.parse(config);
    expect(parsed.reference).toBe('.env.example');
  });
});

import { loadConfig } from '../../src/core/config.js';
import * as fs from 'node:fs/promises';
import { vi } from 'vitest';

vi.mock('node:fs/promises');

describe('loadConfig', () => {
  it('should parse yaml', async () => {
    vi.mocked(fs.readFile).mockResolvedValueOnce('reference: .env.example\nsources: []');
    const config = await loadConfig('envsync.config.yaml');
    expect(config.reference).toBe('.env.example');
  });

  it('should parse json', async () => {
    vi.mocked(fs.readFile).mockResolvedValueOnce('{"reference": ".env.example", "sources": []}');
    const config = await loadConfig('envsync.config.json');
    expect(config.reference).toBe('.env.example');
  });

  it('should throw on invalid extension', async () => {
    vi.mocked(fs.readFile).mockResolvedValueOnce('');
    await expect(loadConfig('envsync.config.txt')).rejects.toThrow('Config file must be .yaml, .yml or .json');
  });
});
