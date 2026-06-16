import { Command, Args, Flags } from '@oclif/core';
import { loadConfig } from '../core/config.js';
import { runDiff } from '../core/diff-engine.js';
import { createProvider } from '../core/runner.js';
import { printTableOutput } from '../utils/output.js';
import type { SourceConfig, EnvVariable } from '../types/index.js';

function parseSourceArg(arg: string): SourceConfig {
  if (arg.startsWith('local:')) {
    return { type: 'local', name: arg, path: arg.substring(6) };
  }
  if (arg.startsWith('cloudflare:')) {
    const parts = arg.split(':');
    if (parts.length !== 3)
      throw new Error(
        `Invalid cloudflare source format: ${arg}. Expected cloudflare:<project>:<env>`,
      );
    return { type: 'cloudflare', name: arg, project: parts[1], environment: parts[2] };
  }
  if (arg.startsWith('github:')) {
    const repoStr = arg.substring(7);
    return { type: 'github', name: arg, repo: repoStr, kinds: ['secrets', 'variables'] };
  }
  throw new Error(
    `Unsupported source format: ${arg}. Use local:<path>, cloudflare:<project>:<env>, or github:<owner>/<repo>`,
  );
}

export default class Diff extends Command {
  static override description = 'Ad-hoc comparison between any two sources';

  static override args = {
    sourceA: Args.string({ description: 'First source (reference)', required: true }),
    sourceB: Args.string({ description: 'Second source (comparison)', required: true }),
  };

  static override flags = {
    config: Flags.string({ char: 'c', description: 'Path to config file' }),
    org: Flags.boolean({ description: 'Fetch org-level secrets and variables instead of repo-level' }),
    'github-token': Flags.string({ description: 'GitHub API token' }),
    'cloudflare-token': Flags.string({ description: 'Cloudflare API token' }),
    'cloudflare-account-id': Flags.string({ description: 'Cloudflare Account ID' }),
  };

  public async run(): Promise<void> {
    const { args, flags } = await this.parse(Diff);

    let configSources: SourceConfig[] = [];
    if (flags.config) {
      try {
        const config = await loadConfig(flags.config);
        configSources = config.sources;
      } catch (e) {
        // ignore if not found, or maybe warn
      }
    }

    const resolveSource = (arg: string): SourceConfig => {
      const found = configSources.find((s) => s.name === arg);
      if (found) return found;
      return parseSourceArg(arg);
    };

    const sourceA = resolveSource(args.sourceA);
    const sourceB = resolveSource(args.sourceB);

    const globalFlags = {
      org: flags.org,
      githubToken: flags['github-token'],
      cloudflareToken: flags['cloudflare-token'],
      cloudflareAccountId: flags['cloudflare-account-id'],
    };

    const providerA = createProvider(sourceA, globalFlags);
    const providerB = createProvider(sourceB, globalFlags);

    const [varsA, varsB] = await Promise.all([providerA.getVariables(), providerB.getVariables()]);

    const allVariables = [...varsA, ...varsB];
    const sourceAName = `${sourceA.type}:${sourceA.name}`;
    const sourceBName = `${sourceB.type}:${sourceB.name}`;

    const diffResult = runDiff(allVariables, {
      referenceName: sourceAName,
      localSources:
        sourceA.type === 'local' || sourceB.type === 'local'
          ? [
              sourceA.type === 'local' ? sourceAName : '',
              sourceB.type === 'local' ? sourceBName : '',
            ].filter(Boolean)
          : [],
      remoteSources:
        sourceA.type !== 'local' || sourceB.type !== 'local'
          ? [
              sourceA.type !== 'local' ? sourceAName : '',
              sourceB.type !== 'local' ? sourceBName : '',
            ].filter(Boolean)
          : [],
    });

    const result = {
      summary: {
        missing: diffResult.missing.length,
        unused: diffResult.unused.length,
        mismatched: diffResult.mismatched.length,
        orphaned: diffResult.orphaned.length,
      },
      details: diffResult,
    };

    printTableOutput(result, false);
  }
}
