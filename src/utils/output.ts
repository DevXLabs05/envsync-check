import Table from 'cli-table3';
import chalk from 'chalk';
import type { DiffResult, ScanResult } from '../types/index.js';

export function getRedactedValue(value: string | undefined, reveal: boolean): string {
  if (value === undefined) return '<hidden>';
  if (reveal) return value;
  return '********';
}

export function printTableOutput(result: ScanResult, reveal: boolean) {
  const { summary, details } = result;

  console.log(chalk.bold('Environment Sync Check Summary'));
  console.log(
    `Missing: ${chalk.red(summary.missing)} | Unused: ${chalk.yellow(summary.unused)} | Mismatched: ${chalk.magenta(summary.mismatched)} | Orphaned: ${chalk.cyan(summary.orphaned)}\n`,
  );

  if (details.missing.length > 0) {
    console.log(chalk.red.bold('Missing Variables'));
    const table = new Table({ head: ['Variable Name', 'Missing In'] });
    details.missing.forEach((m) => table.push([m.name, m.missingIn.join(', ')]));
    console.log(table.toString(), '\n');
  }

  if (details.unused.length > 0) {
    console.log(chalk.yellow.bold('Unused Variables (Not in reference)'));
    const table = new Table({ head: ['Variable Name', 'Found In'] });
    details.unused.forEach((u) => table.push([u.name, u.foundIn.join(', ')]));
    console.log(table.toString(), '\n');
  }

  if (details.mismatched.length > 0) {
    console.log(chalk.magenta.bold('Mismatched Variables'));
    const table = new Table({
      head: ['Variable Name', 'Reference Value', 'Mismatched Source', 'Mismatched Value'],
    });
    details.mismatched.forEach((m) => {
      m.mismatchedIn.forEach((mismatch) => {
        table.push([
          m.name,
          getRedactedValue(m.referenceValue, reveal),
          mismatch.source,
          getRedactedValue(mismatch.value, reveal),
        ]);
      });
    });
    console.log(table.toString(), '\n');
  }

  if (details.orphaned.length > 0) {
    console.log(chalk.cyan.bold('Orphaned Variables (Only in remote)'));
    const table = new Table({ head: ['Variable Name', 'Remote Sources'] });
    details.orphaned.forEach((o) => table.push([o.name, o.foundIn.join(', ')]));
    console.log(table.toString(), '\n');
  }
}

export function printCiOutput(result: ScanResult) {
  const { summary, details } = result;

  console.log('Environment Sync Check Summary');
  console.log(
    `Missing: ${summary.missing} | Unused: ${summary.unused} | Mismatched: ${summary.mismatched} | Orphaned: ${summary.orphaned}\n`,
  );

  if (details.missing.length > 0) {
    console.log('--- MISSING VARIABLES ---');
    details.missing.forEach((m) =>
      console.log(`${m.name} is missing in: ${m.missingIn.join(', ')}`),
    );
    console.log('');
  }

  if (details.unused.length > 0) {
    console.log('--- UNUSED VARIABLES ---');
    details.unused.forEach((u) =>
      console.log(`${u.name} is found in: ${u.foundIn.join(', ')} but not in reference`),
    );
    console.log('');
  }

  if (details.mismatched.length > 0) {
    console.log('--- MISMATCHED VARIABLES ---');
    details.mismatched.forEach((m) => {
      m.mismatchedIn.forEach((mismatch) => {
        console.log(`${m.name} has a mismatch in ${mismatch.source}`);
      });
    });
    console.log('');
  }

  if (details.orphaned.length > 0) {
    console.log('--- ORPHANED VARIABLES ---');
    details.orphaned.forEach((o) =>
      console.log(`${o.name} is orphaned, found only in: ${o.foundIn.join(', ')}`),
    );
    console.log('');
  }
}
