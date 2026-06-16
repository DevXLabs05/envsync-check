import { describe, it, expect, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import path from 'node:path';

describe('E2E: ci command', () => {
  const binPath = path.resolve(__dirname, '../../bin/run.js');

  it('should exit with 0 for a clean fixture', () => {
    const cwd = path.resolve(__dirname, '../fixtures/clean');
    try {
      execSync(`node "${binPath}" ci --config envsync.config.yaml`, { cwd, encoding: 'utf-8' });
    } catch (e: any) {
      expect(e.status).toBe(0);
    }
  });

  it('should exit with 1 for a missing fixture', () => {
    const cwd = path.resolve(__dirname, '../fixtures/missing');
    let error: any;
    try {
      execSync(`node "${binPath}" ci --config envsync.config.yaml --fail-on missing`, {
        cwd,
        encoding: 'utf-8',
      });
    } catch (e) {
      error = e;
    }
    expect(error).toBeDefined();
    expect(error.status).toBe(1);
    expect(error.stdout.toString()).toContain('BAR is missing in: local:local-env');
  });
});
