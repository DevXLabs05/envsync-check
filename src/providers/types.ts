import type { EnvVariable } from '../types/index.js';

export interface SourceProvider {
  getVariables(): Promise<EnvVariable[]>;
}
