import { minimatch } from 'minimatch';

export function isIgnored(name: string, ignorePatterns: string[]): boolean {
  for (const pattern of ignorePatterns) {
    if (minimatch(name, pattern)) {
      return true;
    }
  }
  return false;
}
