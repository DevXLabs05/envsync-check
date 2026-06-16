import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import type { SourceProvider } from './types.js';
import type { EnvVariable } from '../types/index.js';

export class LocalProvider implements SourceProvider {
  constructor(
    private name: string,
    private filePath: string,
  ) {}

  async getVariables(): Promise<EnvVariable[]> {
    try {
      const content = await fs.readFile(path.resolve(this.filePath), 'utf-8');
      const parsed = dotenv.parse(content);

      return Object.entries(parsed).map(([key, value]) => {
        // Simple interpolation detection: $VAR or ${VAR}
        const hasInterpolation = /\$([a-zA-Z_][a-zA-Z0-9_]*)|\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/.test(
          value,
        );
        return {
          name: key,
          value,
          valueAvailable: true,
          source: `local:${this.name}`,
          interpolated: hasInterpolation,
        };
      });
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        throw new Error(`Local env file not found: ${this.filePath}`);
      }
      throw error;
    }
  }
}
