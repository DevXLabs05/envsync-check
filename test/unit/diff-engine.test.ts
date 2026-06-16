import { describe, it, expect } from 'vitest';
import { runDiff } from '../../src/core/diff-engine.js';
import type { EnvVariable } from '../../src/types/index.js';

describe('Diff Engine', () => {
  it('should detect missing variables', () => {
    const vars: EnvVariable[] = [{ name: 'FOO', valueAvailable: true, source: 'local-ref' }];
    const result = runDiff(vars, {
      referenceName: 'local-ref',
      localSources: ['local-ref', 'local-env'],
      remoteSources: [],
    });
    expect(result.missing).toHaveLength(1);
    expect(result.missing[0].name).toBe('FOO');
    expect(result.missing[0].missingIn).toContain('local-env');
  });

  it('should detect unused variables', () => {
    const vars: EnvVariable[] = [{ name: 'BAR', valueAvailable: true, source: 'local-env' }];
    const result = runDiff(vars, {
      referenceName: 'local-ref',
      localSources: ['local-ref', 'local-env'],
      remoteSources: [],
    });
    expect(result.unused).toHaveLength(1);
    expect(result.unused[0].name).toBe('BAR');
  });

  it('should detect mismatched variables', () => {
    const vars: EnvVariable[] = [
      { name: 'FOO', valueAvailable: true, source: 'local-ref', value: '1' },
      { name: 'FOO', valueAvailable: true, source: 'local-env', value: '2' },
    ];
    const result = runDiff(vars, {
      referenceName: 'local-ref',
      localSources: ['local-ref', 'local-env'],
      remoteSources: [],
    });
    expect(result.mismatched).toHaveLength(1);
    expect(result.mismatched[0].name).toBe('FOO');
    expect(result.mismatched[0].mismatchedIn[0].value).toBe('2');
  });

  it('should not compare mismatched when value not available', () => {
    const vars: EnvVariable[] = [
      { name: 'FOO', valueAvailable: true, source: 'local-ref', value: '1' },
      { name: 'FOO', valueAvailable: false, source: 'github-secrets' },
    ];
    const result = runDiff(vars, {
      referenceName: 'local-ref',
      localSources: ['local-ref'],
      remoteSources: ['github-secrets'],
    });
    expect(result.mismatched).toHaveLength(0);
  });

  it('should detect orphaned variables', () => {
    const vars: EnvVariable[] = [
      { name: 'ORPHAN', valueAvailable: false, source: 'github-secrets' },
    ];
    const result = runDiff(vars, {
      referenceName: 'local-ref',
      localSources: ['local-ref', 'local-env'],
      remoteSources: ['github-secrets'],
    });
    expect(result.orphaned).toHaveLength(1);
    expect(result.orphaned[0].name).toBe('ORPHAN');
  });

  it('should respect mapping', () => {
    const vars: EnvVariable[] = [
      { name: 'REF_FOO', valueAvailable: true, source: 'local-ref', value: '1' },
      { name: 'REMOTE_FOO', valueAvailable: true, source: 'github-vars', value: '2' },
    ];
    const result = runDiff(vars, {
      referenceName: 'local-ref',
      localSources: ['local-ref'],
      remoteSources: ['github-vars'],
      mapping: { REF_FOO: 'REMOTE_FOO' },
    });
    expect(result.mismatched).toHaveLength(1);
    expect(result.mismatched[0].name).toBe('REF_FOO');
    expect(result.missing).toHaveLength(0);
    expect(result.unused).toHaveLength(0);
  });
});
