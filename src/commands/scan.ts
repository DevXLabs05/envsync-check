import { Command, Flags } from '@oclif/core';
import { loadConfig } from '../core/config.js';
import { runScan } from '../core/runner.js';
import { printTableOutput } from '../utils/output.js';
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

export default class Scan extends Command {
  static override description = 'Scan for environment variable drift based on config file';

  static override flags = {
    config: Flags.string({
      char: 'c',
      description: 'Path to config file',
      default: 'envsync.config.yaml',
    }),
    json: Flags.boolean({ description: 'Output structured JSON instead of table' }),
    reveal: Flags.boolean({
      description: 'Show variable values where available (requires interactive confirmation)',
    }),
    source: Flags.string({ description: 'Limit scan to a specific named source from config' }),
    org: Flags.boolean({ description: 'Fetch org-level secrets and variables instead of repo-level' }),
    'github-token': Flags.string({ description: 'GitHub API token' }),
    'cloudflare-token': Flags.string({ description: 'Cloudflare API token' }),
    'cloudflare-account-id': Flags.string({ description: 'Cloudflare Account ID' }),
  };

  public async run(): Promise<void> {
    const { flags } = await this.parse(Scan);

    let reveal = flags.reveal;

    if (reveal) {
      if (!process.stdout.isTTY) {
        this.warn('Cannot use --reveal in non-interactive environment. Values will remain hidden.');
        reveal = false;
      } else {
        const rl = readline.createInterface({ input, output });
        const answer = await rl.question(
          'Are you sure you want to display variable values? (y/N) ',
        );
        rl.close();
        if (answer.toLowerCase() !== 'y') {
          reveal = false;
        }
      }
    }

    try {
      const config = await loadConfig(flags.config);
      const globalFlags = {
        org: flags.org,
        githubToken: flags['github-token'],
        cloudflareToken: flags['cloudflare-token'],
        cloudflareAccountId: flags['cloudflare-account-id'],
      };
      const result = await runScan(config, flags.source, globalFlags);

      if (flags.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        printTableOutput(result, reveal);
      }
    } catch (error: any) {
      this.error(error.message);
    }
  }
}
