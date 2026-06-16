import type { EnvsyncConfig, ScanResult, EnvVariable, SourceConfig } from '../types/index.js';
import { LocalProvider, GithubProvider, CloudflareProvider, type SourceProvider } from '../providers/index.js';
import { runDiff } from './diff-engine.js';

export interface GlobalFlags {
  githubToken?: string;
  cloudflareToken?: string;
  cloudflareAccountId?: string;
  org?: boolean;
}

export function createProvider(config: SourceConfig, flags: GlobalFlags = {}): SourceProvider {
  switch (config.type) {
    case 'local':
      return new LocalProvider(config.name, config.path);
    case 'github':
      return new GithubProvider(config.name, config.repo, config.kinds, flags.githubToken, flags.org);
    case 'cloudflare':
      return new CloudflareProvider(config.name, config.project, config.environment, flags.cloudflareToken, flags.cloudflareAccountId);
    default:
      throw new Error(`Unknown source type`);
  }
}

export async function runScan(config: EnvsyncConfig, limitSource?: string, flags: GlobalFlags = {}): Promise<ScanResult> {
  const providers: SourceProvider[] = [];
  const localSources: string[] = [];
  const remoteSources: string[] = [];

  let sourcesToRun = config.sources;
  if (limitSource) {
    sourcesToRun = config.sources.filter(s => s.name === limitSource);
    if (sourcesToRun.length === 0) {
      throw new Error(`Source ${limitSource} not found in config`);
    }
  }

  // Ensure reference is always loaded if we are not specifically skipping it
  const refSource = config.sources.find(s => ('path' in s && s.path === config.reference) || s.name === config.reference);
  if (refSource && limitSource && limitSource !== refSource.name) {
    // We still need the reference source for comparison!
    if (!sourcesToRun.some(s => s.name === refSource.name)) {
      sourcesToRun.push(refSource);
    }
  }

  for (const source of sourcesToRun) {
    providers.push(createProvider(source, flags));
    const sourceIdentifier = `${source.type}:${source.name}`;
    if (source.type === 'local') {
      localSources.push(sourceIdentifier);
    } else {
      remoteSources.push(sourceIdentifier);
    }
  }

  const allVariables: EnvVariable[] = [];

  // Fetch concurrently
  const results = await Promise.allSettled(providers.map(p => p.getVariables()));
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === 'fulfilled') {
      allVariables.push(...result.value);
    } else {
      console.error(`Failed to fetch from provider ${sourcesToRun[i].name}:`, result.reason.message);
      throw new Error(`Failed to fetch from ${sourcesToRun[i].name}: ${result.reason.message}`);
    }
  }

  // Determine reference name in the engine
  let referenceName = '';
  const refConfig = config.sources.find(s => ('path' in s && s.path === config.reference) || s.name === config.reference);
  if (refConfig) {
    referenceName = `${refConfig.type}:${refConfig.name}`;
  } else {
    throw new Error(`Reference source ${config.reference} not found in configured sources.`);
  }

  const diffResult = runDiff(allVariables, {
    referenceName,
    ignorePatterns: config.ignore,
    mapping: config.mapping,
    localSources,
    remoteSources,
  });

  return {
    summary: {
      missing: diffResult.missing.length,
      unused: diffResult.unused.length,
      mismatched: diffResult.mismatched.length,
      orphaned: diffResult.orphaned.length,
    },
    details: diffResult,
  };
}
