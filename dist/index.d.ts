import { z } from 'zod';

interface EnvVariable {
    name: string;
    value?: string;
    valueAvailable: boolean;
    source: string;
    interpolated?: boolean;
}
interface DiffResult {
    missing: {
        name: string;
        missingIn: string[];
    }[];
    unused: {
        name: string;
        foundIn: string[];
    }[];
    mismatched: {
        name: string;
        referenceValue: string;
        mismatchedIn: {
            source: string;
            value: string;
        }[];
    }[];
    orphaned: {
        name: string;
        foundIn: string[];
    }[];
}
declare const sourceConfigSchema: z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
    type: z.ZodLiteral<"local">;
    name: z.ZodString;
    path: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "local";
    path: string;
    name: string;
}, {
    type: "local";
    path: string;
    name: string;
}>, z.ZodObject<{
    type: z.ZodLiteral<"github">;
    name: z.ZodString;
    repo: z.ZodString;
    kinds: z.ZodDefault<z.ZodArray<z.ZodEnum<["secrets", "variables"]>, "many">>;
}, "strip", z.ZodTypeAny, {
    type: "github";
    name: string;
    repo: string;
    kinds: ("secrets" | "variables")[];
}, {
    type: "github";
    name: string;
    repo: string;
    kinds?: ("secrets" | "variables")[] | undefined;
}>, z.ZodObject<{
    type: z.ZodLiteral<"cloudflare">;
    name: z.ZodString;
    project: z.ZodString;
    environment: z.ZodUnion<[z.ZodEnum<["production", "preview"]>, z.ZodString]>;
}, "strip", z.ZodTypeAny, {
    type: "cloudflare";
    name: string;
    project: string;
    environment: string;
}, {
    type: "cloudflare";
    name: string;
    project: string;
    environment: string;
}>]>;
type SourceConfig = z.infer<typeof sourceConfigSchema>;
declare const envsyncConfigSchema: z.ZodObject<{
    reference: z.ZodDefault<z.ZodString>;
    sources: z.ZodArray<z.ZodDiscriminatedUnion<"type", [z.ZodObject<{
        type: z.ZodLiteral<"local">;
        name: z.ZodString;
        path: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        type: "local";
        path: string;
        name: string;
    }, {
        type: "local";
        path: string;
        name: string;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"github">;
        name: z.ZodString;
        repo: z.ZodString;
        kinds: z.ZodDefault<z.ZodArray<z.ZodEnum<["secrets", "variables"]>, "many">>;
    }, "strip", z.ZodTypeAny, {
        type: "github";
        name: string;
        repo: string;
        kinds: ("secrets" | "variables")[];
    }, {
        type: "github";
        name: string;
        repo: string;
        kinds?: ("secrets" | "variables")[] | undefined;
    }>, z.ZodObject<{
        type: z.ZodLiteral<"cloudflare">;
        name: z.ZodString;
        project: z.ZodString;
        environment: z.ZodUnion<[z.ZodEnum<["production", "preview"]>, z.ZodString]>;
    }, "strip", z.ZodTypeAny, {
        type: "cloudflare";
        name: string;
        project: string;
        environment: string;
    }, {
        type: "cloudflare";
        name: string;
        project: string;
        environment: string;
    }>]>, "many">;
    ignore: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    mapping: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    reference: string;
    sources: ({
        type: "local";
        path: string;
        name: string;
    } | {
        type: "github";
        name: string;
        repo: string;
        kinds: ("secrets" | "variables")[];
    } | {
        type: "cloudflare";
        name: string;
        project: string;
        environment: string;
    })[];
    ignore?: string[] | undefined;
    mapping?: Record<string, string> | undefined;
}, {
    sources: ({
        type: "local";
        path: string;
        name: string;
    } | {
        type: "github";
        name: string;
        repo: string;
        kinds?: ("secrets" | "variables")[] | undefined;
    } | {
        type: "cloudflare";
        name: string;
        project: string;
        environment: string;
    })[];
    reference?: string | undefined;
    ignore?: string[] | undefined;
    mapping?: Record<string, string> | undefined;
}>;
type EnvsyncConfig = z.infer<typeof envsyncConfigSchema>;
interface ScanResult {
    summary: {
        missing: number;
        unused: number;
        mismatched: number;
        orphaned: number;
    };
    details: DiffResult;
}
declare const cloudflarePagesResponseSchema: z.ZodObject<{
    success: z.ZodBoolean;
    errors: z.ZodOptional<z.ZodArray<z.ZodAny, "many">>;
    result: z.ZodOptional<z.ZodObject<{
        deployment_configs: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodObject<{
            env_vars: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
                value: z.ZodString;
            }, "strip", z.ZodTypeAny, {
                value: string;
            }, {
                value: string;
            }>>>;
        }, "strip", z.ZodTypeAny, {
            env_vars?: Record<string, {
                value: string;
            }> | undefined;
        }, {
            env_vars?: Record<string, {
                value: string;
            }> | undefined;
        }>>>>;
    }, "strip", z.ZodTypeAny, {
        deployment_configs?: Record<string, {
            env_vars?: Record<string, {
                value: string;
            }> | undefined;
        } | undefined> | undefined;
    }, {
        deployment_configs?: Record<string, {
            env_vars?: Record<string, {
                value: string;
            }> | undefined;
        } | undefined> | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    success: boolean;
    errors?: any[] | undefined;
    result?: {
        deployment_configs?: Record<string, {
            env_vars?: Record<string, {
                value: string;
            }> | undefined;
        } | undefined> | undefined;
    } | undefined;
}, {
    success: boolean;
    errors?: any[] | undefined;
    result?: {
        deployment_configs?: Record<string, {
            env_vars?: Record<string, {
                value: string;
            }> | undefined;
        } | undefined> | undefined;
    } | undefined;
}>;
declare const githubSecretsResponseSchema: z.ZodObject<{
    total_count: z.ZodNumber;
    secrets: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        name: string;
    }, {
        name: string;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    secrets: {
        name: string;
    }[];
    total_count: number;
}, {
    secrets: {
        name: string;
    }[];
    total_count: number;
}>;
declare const githubVariablesResponseSchema: z.ZodObject<{
    total_count: z.ZodNumber;
    variables: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        value: string;
        name: string;
    }, {
        value: string;
        name: string;
    }>, "many">;
}, "strip", z.ZodTypeAny, {
    variables: {
        value: string;
        name: string;
    }[];
    total_count: number;
}, {
    variables: {
        value: string;
        name: string;
    }[];
    total_count: number;
}>;

interface SourceProvider {
    getVariables(): Promise<EnvVariable[]>;
}

declare class LocalProvider implements SourceProvider {
    private name;
    private filePath;
    constructor(name: string, filePath: string);
    getVariables(): Promise<EnvVariable[]>;
}

declare class GithubProvider implements SourceProvider {
    private name;
    private repoString;
    private kinds;
    private githubToken?;
    private octokit;
    private owner;
    private repo;
    private isOrgMode;
    constructor(name: string, repoString: string, kinds: ('secrets' | 'variables')[], githubToken?: string | undefined, orgMode?: boolean);
    getVariables(): Promise<EnvVariable[]>;
}

declare class CloudflareProvider implements SourceProvider {
    private name;
    private accountId;
    private token;
    private project;
    private environment;
    constructor(name: string, project: string, environment: string, cloudflareToken?: string, cloudflareAccountId?: string);
    getVariables(): Promise<EnvVariable[]>;
}

interface DiffEngineOptions {
    referenceName: string;
    ignorePatterns?: string[];
    mapping?: Record<string, string>;
    localSources: string[];
    remoteSources: string[];
}
declare function runDiff(allVariables: EnvVariable[], options: DiffEngineOptions): DiffResult;

declare function loadConfig(configPath: string): Promise<EnvsyncConfig>;

interface GlobalFlags {
    githubToken?: string;
    cloudflareToken?: string;
    cloudflareAccountId?: string;
    org?: boolean;
}
declare function createProvider(config: SourceConfig, flags?: GlobalFlags): SourceProvider;
declare function runScan(config: EnvsyncConfig, limitSource?: string, flags?: GlobalFlags): Promise<ScanResult>;

export { CloudflareProvider, type DiffEngineOptions, type DiffResult, type EnvVariable, type EnvsyncConfig, GithubProvider, type GlobalFlags, LocalProvider, type ScanResult, type SourceConfig, type SourceProvider, cloudflarePagesResponseSchema, createProvider, envsyncConfigSchema, githubSecretsResponseSchema, githubVariablesResponseSchema, loadConfig, runDiff, runScan, sourceConfigSchema };
