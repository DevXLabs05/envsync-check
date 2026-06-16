import { z } from 'zod';

export interface EnvVariable {
  name: string;
  value?: string;
  valueAvailable: boolean;
  source: string;
  interpolated?: boolean;
}

export interface DiffResult {
  missing: { name: string; missingIn: string[] }[];
  unused: { name: string; foundIn: string[] }[];
  mismatched: {
    name: string;
    referenceValue: string;
    mismatchedIn: { source: string; value: string }[];
  }[];
  orphaned: { name: string; foundIn: string[] }[];
}

export const sourceConfigSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('local'),
    name: z.string(),
    path: z.string(),
  }),
  z.object({
    type: z.literal('github'),
    name: z.string(),
    repo: z.string(),
    kinds: z.array(z.enum(['secrets', 'variables'])).default(['secrets', 'variables']),
  }),
  z.object({
    type: z.literal('cloudflare'),
    name: z.string(),
    project: z.string(),
    environment: z.enum(['production', 'preview']).or(z.string()),
  }),
]);

export type SourceConfig = z.infer<typeof sourceConfigSchema>;

export const envsyncConfigSchema = z.object({
  reference: z.string().default('.env.example'),
  sources: z.array(sourceConfigSchema),
  ignore: z.array(z.string()).optional(),
  mapping: z.record(z.string(), z.string()).optional(),
});

export type EnvsyncConfig = z.infer<typeof envsyncConfigSchema>;

export interface ScanResult {
  summary: {
    missing: number;
    unused: number;
    mismatched: number;
    orphaned: number;
  };
  details: DiffResult;
}

export const cloudflarePagesResponseSchema = z.object({
  success: z.boolean(),
  errors: z.array(z.any()).optional(),
  result: z.object({
    deployment_configs: z.record(z.string(), z.object({
      env_vars: z.record(z.string(), z.object({
        value: z.string(),
      })).optional(),
    }).optional()).optional(),
  }).optional(),
});

export const githubSecretsResponseSchema = z.object({
  total_count: z.number(),
  secrets: z.array(z.object({
    name: z.string(),
  })),
});

export const githubVariablesResponseSchema = z.object({
  total_count: z.number(),
  variables: z.array(z.object({
    name: z.string(),
    value: z.string(),
  })),
});

