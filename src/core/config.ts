import fs from 'node:fs/promises';
import yaml from 'yaml';
import { envsyncConfigSchema, type EnvsyncConfig } from '../types/index.js';

export async function loadConfig(configPath: string): Promise<EnvsyncConfig> {
  const content = await fs.readFile(configPath, 'utf-8');
  let parsed: unknown;

  if (configPath.endsWith('.yaml') || configPath.endsWith('.yml')) {
    parsed = yaml.parse(content);
  } else if (configPath.endsWith('.json')) {
    parsed = JSON.parse(content);
  } else {
    throw new Error('Config file must be .yaml, .yml or .json');
  }

  return envsyncConfigSchema.parse(parsed);
}
