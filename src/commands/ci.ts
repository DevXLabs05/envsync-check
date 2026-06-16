import { Command, Flags } from '@oclif/core';
import { loadConfig } from '../core/config.js';
import { runScan } from '../core/runner.js';
import { printCiOutput } from '../utils/output.js';

export default class Ci extends Command {
  static override description = 'Run environment sync check for CI environments';

  static override flags = {
    config: Flags.string({
      char: 'c',
      description: 'Path to config file',
      default: 'envsync.config.yaml',
    }),
    'fail-on': Flags.string({
      description: 'Conditions to fail on (comma separated or multiple flags)',
      multiple: true,
      options: ['missing', 'unused', 'mismatch', 'orphaned'],
    }),
    org: Flags.boolean({ description: 'Fetch org-level secrets and variables instead of repo-level' }),
    'github-token': Flags.string({ description: 'GitHub API token' }),
    'cloudflare-token': Flags.string({ description: 'Cloudflare API token' }),
    'cloudflare-account-id': Flags.string({ description: 'Cloudflare Account ID' }),
  };

  public async run(): Promise<void> {
    const { flags } = await this.parse(Ci);

    try {
      const config = await loadConfig(flags.config);
      const globalFlags = {
        org: flags.org,
        githubToken: flags['github-token'],
        cloudflareToken: flags['cloudflare-token'],
        cloudflareAccountId: flags['cloudflare-account-id'],
      };
      const result = await runScan(config, undefined, globalFlags);

      printCiOutput(result);

      let failOn = flags['fail-on'];
      if (!failOn || failOn.length === 0) {
        failOn = ['missing', 'mismatch'];
      }

      let shouldFail = false;
      const failures: string[] = [];

      if (failOn.includes('missing') && result.summary.missing > 0) {
        shouldFail = true;
        failures.push('Missing variables');
      }
      if (failOn.includes('unused') && result.summary.unused > 0) {
        shouldFail = true;
        failures.push('Unused variables');
      }
      if (failOn.includes('mismatch') && result.summary.mismatched > 0) {
        shouldFail = true;
        failures.push('Mismatched variables');
      }
      if (failOn.includes('orphaned') && result.summary.orphaned > 0) {
        shouldFail = true;
        failures.push('Orphaned variables');
      }

      if (shouldFail) {
        this.error(`CI check failed due to: ${failures.join(', ')}`, { exit: 1 });
      } else {
        this.log('CI check passed successfully.');
      }
    } catch (error: any) {
      this.error(error.message, { exit: 1 });
    }
  }
}
