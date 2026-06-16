import type { EnvVariable, DiffResult } from '../types/index.js';
import { isIgnored } from '../utils/glob.js';

export interface DiffEngineOptions {
  referenceName: string;
  ignorePatterns?: string[];
  mapping?: Record<string, string>;
  localSources: string[];
  remoteSources: string[];
}

export function runDiff(allVariables: EnvVariable[], options: DiffEngineOptions): DiffResult {
  const { referenceName, ignorePatterns = [], mapping = {}, localSources, remoteSources } = options;

  const result: DiffResult = {
    missing: [],
    unused: [],
    mismatched: [],
    orphaned: [],
  };

  const variablesByName = new Map<string, EnvVariable[]>();
  const invertedMapping: Record<string, string> = {};
  for (const [refName, mappedName] of Object.entries(mapping)) {
    invertedMapping[mappedName] = refName;
  }

  for (const variable of allVariables) {
    const canonicalName = invertedMapping[variable.name] || variable.name;

    if (isIgnored(canonicalName, ignorePatterns)) {
      continue;
    }

    if (!variablesByName.has(canonicalName)) {
      variablesByName.set(canonicalName, []);
    }
    variablesByName.get(canonicalName)!.push(variable);
  }

  const allSourceNames = [...localSources, ...remoteSources];

  for (const [name, vars] of variablesByName.entries()) {
    const refVar = vars.find((v) => v.source === referenceName);

    if (refVar) {
      const missingIn = allSourceNames.filter(
        (src) => src !== referenceName && !vars.some((v) => v.source === src),
      );
      if (missingIn.length > 0) {
        result.missing.push({ name, missingIn });
      }
    }

    if (!refVar) {
      const foundIn = vars.map((v) => v.source);
      result.unused.push({ name, foundIn });
    }

    if (refVar && refVar.valueAvailable) {
      const mismatchedIn: { source: string; value: string }[] = [];
      for (const v of vars) {
        if (v.source === referenceName) continue;
        if (v.valueAvailable && v.value !== refVar.value) {
          mismatchedIn.push({ source: v.source, value: v.value! });
        }
      }
      if (mismatchedIn.length > 0) {
        result.mismatched.push({ name, referenceValue: refVar.value!, mismatchedIn });
      }
    }

    const hasRemote = vars.some((v) => remoteSources.includes(v.source));
    const hasLocal = vars.some(
      (v) => localSources.includes(v.source) || v.source === referenceName,
    );

    if (hasRemote && !hasLocal) {
      const foundIn = vars.filter((v) => remoteSources.includes(v.source)).map((v) => v.source);
      result.orphaned.push({ name, foundIn });
    }
  }

  return result;
}
