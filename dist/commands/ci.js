// src/commands/ci.ts
import { Command, Flags } from "@oclif/core";

// src/core/config.ts
import fs from "fs/promises";
import yaml from "yaml";

// src/types/index.ts
import { z } from "zod";
var sourceConfigSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("local"),
    name: z.string(),
    path: z.string()
  }),
  z.object({
    type: z.literal("github"),
    name: z.string(),
    repo: z.string(),
    kinds: z.array(z.enum(["secrets", "variables"])).default(["secrets", "variables"])
  }),
  z.object({
    type: z.literal("cloudflare"),
    name: z.string(),
    project: z.string(),
    environment: z.enum(["production", "preview"]).or(z.string())
  })
]);
var envsyncConfigSchema = z.object({
  reference: z.string().default(".env.example"),
  sources: z.array(sourceConfigSchema),
  ignore: z.array(z.string()).optional(),
  mapping: z.record(z.string(), z.string()).optional()
});
var cloudflarePagesResponseSchema = z.object({
  success: z.boolean(),
  errors: z.array(z.any()).optional(),
  result: z.object({
    deployment_configs: z.record(z.string(), z.object({
      env_vars: z.record(z.string(), z.object({
        value: z.string()
      })).optional()
    }).optional()).optional()
  }).optional()
});
var githubSecretsResponseSchema = z.object({
  total_count: z.number(),
  secrets: z.array(z.object({
    name: z.string()
  }))
});
var githubVariablesResponseSchema = z.object({
  total_count: z.number(),
  variables: z.array(z.object({
    name: z.string(),
    value: z.string()
  }))
});

// src/core/config.ts
async function loadConfig(configPath) {
  const content = await fs.readFile(configPath, "utf-8");
  let parsed;
  if (configPath.endsWith(".yaml") || configPath.endsWith(".yml")) {
    parsed = yaml.parse(content);
  } else if (configPath.endsWith(".json")) {
    parsed = JSON.parse(content);
  } else {
    throw new Error("Config file must be .yaml, .yml or .json");
  }
  return envsyncConfigSchema.parse(parsed);
}

// src/providers/local.ts
import fs2 from "fs/promises";
import path from "path";
import dotenv from "dotenv";
var LocalProvider = class {
  constructor(name, filePath) {
    this.name = name;
    this.filePath = filePath;
  }
  name;
  filePath;
  async getVariables() {
    try {
      const content = await fs2.readFile(path.resolve(this.filePath), "utf-8");
      const parsed = dotenv.parse(content);
      return Object.entries(parsed).map(([key, value]) => {
        const hasInterpolation = /\$([a-zA-Z_][a-zA-Z0-9_]*)|\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}/.test(
          value
        );
        return {
          name: key,
          value,
          valueAvailable: true,
          source: `local:${this.name}`,
          interpolated: hasInterpolation
        };
      });
    } catch (error) {
      if (error.code === "ENOENT") {
        throw new Error(`Local env file not found: ${this.filePath}`);
      }
      throw error;
    }
  }
};

// src/providers/github.ts
import { execSync } from "child_process";
import { Octokit } from "@octokit/rest";
var GithubProvider = class {
  constructor(name, repoString, kinds, githubToken, orgMode) {
    this.name = name;
    this.repoString = repoString;
    this.kinds = kinds;
    this.githubToken = githubToken;
    const [owner, repo] = repoString.split("/");
    if (!owner) {
      throw new Error(`Invalid GitHub repo format: ${repoString}. Expected owner/repo`);
    }
    this.owner = owner;
    this.repo = repo || "";
    this.isOrgMode = !!orgMode;
    if (!this.isOrgMode && !this.repo) {
      throw new Error(`Invalid GitHub repo format: ${repoString}. Expected owner/repo`);
    }
    let token = this.githubToken || process.env.GITHUB_TOKEN;
    if (!token) {
      try {
        token = execSync("gh auth token", { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim();
      } catch (e) {
      }
    }
    if (!token) {
      throw new Error("GitHub token is required. Set GITHUB_TOKEN or use --github-token flag, or ensure gh cli is authenticated.");
    }
    this.octokit = new Octokit({ auth: token });
  }
  name;
  repoString;
  kinds;
  githubToken;
  octokit;
  owner;
  repo;
  isOrgMode;
  async getVariables() {
    const variables = [];
    try {
      if (this.kinds.includes("secrets")) {
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          let data;
          if (this.isOrgMode) {
            const response = await this.octokit.rest.actions.listOrgSecrets({
              org: this.owner,
              per_page: 100,
              page
            });
            data = githubSecretsResponseSchema.parse(response.data);
          } else {
            const response = await this.octokit.rest.actions.listRepoSecrets({
              owner: this.owner,
              repo: this.repo,
              per_page: 100,
              page
            });
            data = githubSecretsResponseSchema.parse(response.data);
          }
          for (const secret of data.secrets) {
            variables.push({
              name: secret.name,
              valueAvailable: false,
              source: `github:${this.name}`
            });
          }
          if (data.secrets.length < 100) hasMore = false;
          page++;
        }
      }
      if (this.kinds.includes("variables")) {
        let page = 1;
        let hasMore = true;
        while (hasMore) {
          let data;
          if (this.isOrgMode) {
            const response = await this.octokit.rest.actions.listOrgVariables({
              org: this.owner,
              per_page: 100,
              page
            });
            data = githubVariablesResponseSchema.parse(response.data);
          } else {
            const response = await this.octokit.rest.actions.listRepoVariables({
              owner: this.owner,
              repo: this.repo,
              per_page: 100,
              page
            });
            data = githubVariablesResponseSchema.parse(response.data);
          }
          for (const variable of data.variables) {
            variables.push({
              name: variable.name,
              value: variable.value,
              valueAvailable: true,
              source: `github:${this.name}`
            });
          }
          if (data.variables.length < 100) hasMore = false;
          page++;
        }
      }
      return variables;
    } catch (error) {
      if (error.status === 404) {
        throw new Error(`GitHub repository or org not found: ${this.owner}${this.repo ? "/" + this.repo : ""}`);
      }
      if (error.status === 403 || error.status === 401) {
        if (error.response?.headers && error.response.headers["x-ratelimit-remaining"] === "0") {
          throw new Error("GitHub API rate limit exceeded.");
        }
        throw new Error(`GitHub token has insufficient scopes or is invalid. Error: ${error.message}`);
      }
      throw new Error(`GitHub API error: ${error.message}`);
    }
  }
};

// src/providers/cloudflare.ts
var CloudflareProvider = class {
  constructor(name, project, environment, cloudflareToken, cloudflareAccountId) {
    this.name = name;
    this.project = project;
    this.environment = environment;
    const token = cloudflareToken || process.env.CLOUDFLARE_API_TOKEN;
    const accountId = cloudflareAccountId || process.env.CLOUDFLARE_ACCOUNT_ID;
    if (!token) {
      throw new Error(
        "Cloudflare API token is required. Set CLOUDFLARE_API_TOKEN or use --cloudflare-token flag."
      );
    }
    if (!accountId) {
      throw new Error(
        "Cloudflare Account ID is required. Set CLOUDFLARE_ACCOUNT_ID or use --cloudflare-account-id flag."
      );
    }
    this.token = token;
    this.accountId = accountId;
  }
  name;
  accountId;
  token;
  project;
  environment;
  async getVariables() {
    const url = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/pages/projects/${this.project}`;
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json"
      }
    });
    if (!response.ok) {
      if (response.status === 404) {
        throw new Error(`Cloudflare Pages project not found: ${this.project}`);
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error("Cloudflare API token is invalid or has insufficient permissions.");
      }
      if (response.status === 429) {
        throw new Error("Cloudflare API rate limit exceeded.");
      }
      throw new Error(`Cloudflare API error: ${response.status} ${response.statusText}`);
    }
    const rawData = await response.json();
    const data = cloudflarePagesResponseSchema.parse(rawData);
    if (!data.success) {
      throw new Error(`Cloudflare API error: ${JSON.stringify(data.errors)}`);
    }
    const deploymentConfigs = data.result?.deployment_configs;
    const envConfig = deploymentConfigs?.[this.environment];
    if (!envConfig || !envConfig.env_vars) {
      return [];
    }
    const envVars = envConfig.env_vars;
    return Object.entries(envVars).map(([key, valueObj]) => ({
      name: key,
      value: valueObj.value,
      valueAvailable: true,
      source: `cloudflare:${this.name}`
    }));
  }
};

// src/utils/glob.ts
import { minimatch } from "minimatch";
function isIgnored(name, ignorePatterns) {
  for (const pattern of ignorePatterns) {
    if (minimatch(name, pattern)) {
      return true;
    }
  }
  return false;
}

// src/core/diff-engine.ts
function runDiff(allVariables, options) {
  const { referenceName, ignorePatterns = [], mapping = {}, localSources, remoteSources } = options;
  const result = {
    missing: [],
    unused: [],
    mismatched: [],
    orphaned: []
  };
  const variablesByName = /* @__PURE__ */ new Map();
  const invertedMapping = {};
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
    variablesByName.get(canonicalName).push(variable);
  }
  const allSourceNames = [...localSources, ...remoteSources];
  for (const [name, vars] of variablesByName.entries()) {
    const refVar = vars.find((v) => v.source === referenceName);
    if (refVar) {
      const missingIn = allSourceNames.filter(
        (src) => src !== referenceName && !vars.some((v) => v.source === src)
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
      const mismatchedIn = [];
      for (const v of vars) {
        if (v.source === referenceName) continue;
        if (v.valueAvailable && v.value !== refVar.value) {
          mismatchedIn.push({ source: v.source, value: v.value });
        }
      }
      if (mismatchedIn.length > 0) {
        result.mismatched.push({ name, referenceValue: refVar.value, mismatchedIn });
      }
    }
    const hasRemote = vars.some((v) => remoteSources.includes(v.source));
    const hasLocal = vars.some(
      (v) => localSources.includes(v.source) || v.source === referenceName
    );
    if (hasRemote && !hasLocal) {
      const foundIn = vars.filter((v) => remoteSources.includes(v.source)).map((v) => v.source);
      result.orphaned.push({ name, foundIn });
    }
  }
  return result;
}

// src/core/runner.ts
function createProvider(config, flags = {}) {
  switch (config.type) {
    case "local":
      return new LocalProvider(config.name, config.path);
    case "github":
      return new GithubProvider(config.name, config.repo, config.kinds, flags.githubToken, flags.org);
    case "cloudflare":
      return new CloudflareProvider(config.name, config.project, config.environment, flags.cloudflareToken, flags.cloudflareAccountId);
    default:
      throw new Error(`Unknown source type`);
  }
}
async function runScan(config, limitSource, flags = {}) {
  const providers = [];
  const localSources = [];
  const remoteSources = [];
  let sourcesToRun = config.sources;
  if (limitSource) {
    sourcesToRun = config.sources.filter((s) => s.name === limitSource);
    if (sourcesToRun.length === 0) {
      throw new Error(`Source ${limitSource} not found in config`);
    }
  }
  const refSource = config.sources.find((s) => "path" in s && s.path === config.reference || s.name === config.reference);
  if (refSource && limitSource && limitSource !== refSource.name) {
    if (!sourcesToRun.some((s) => s.name === refSource.name)) {
      sourcesToRun.push(refSource);
    }
  }
  for (const source of sourcesToRun) {
    providers.push(createProvider(source, flags));
    const sourceIdentifier = `${source.type}:${source.name}`;
    if (source.type === "local") {
      localSources.push(sourceIdentifier);
    } else {
      remoteSources.push(sourceIdentifier);
    }
  }
  const allVariables = [];
  const results = await Promise.allSettled(providers.map((p) => p.getVariables()));
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === "fulfilled") {
      allVariables.push(...result.value);
    } else {
      console.error(`Failed to fetch from provider ${sourcesToRun[i].name}:`, result.reason.message);
      throw new Error(`Failed to fetch from ${sourcesToRun[i].name}: ${result.reason.message}`);
    }
  }
  let referenceName = "";
  const refConfig = config.sources.find((s) => "path" in s && s.path === config.reference || s.name === config.reference);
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
    remoteSources
  });
  return {
    summary: {
      missing: diffResult.missing.length,
      unused: diffResult.unused.length,
      mismatched: diffResult.mismatched.length,
      orphaned: diffResult.orphaned.length
    },
    details: diffResult
  };
}

// src/utils/output.ts
import Table from "cli-table3";
import chalk from "chalk";
function printCiOutput(result) {
  const { summary, details } = result;
  console.log("Environment Sync Check Summary");
  console.log(
    `Missing: ${summary.missing} | Unused: ${summary.unused} | Mismatched: ${summary.mismatched} | Orphaned: ${summary.orphaned}
`
  );
  if (details.missing.length > 0) {
    console.log("--- MISSING VARIABLES ---");
    details.missing.forEach(
      (m) => console.log(`${m.name} is missing in: ${m.missingIn.join(", ")}`)
    );
    console.log("");
  }
  if (details.unused.length > 0) {
    console.log("--- UNUSED VARIABLES ---");
    details.unused.forEach(
      (u) => console.log(`${u.name} is found in: ${u.foundIn.join(", ")} but not in reference`)
    );
    console.log("");
  }
  if (details.mismatched.length > 0) {
    console.log("--- MISMATCHED VARIABLES ---");
    details.mismatched.forEach((m) => {
      m.mismatchedIn.forEach((mismatch) => {
        console.log(`${m.name} has a mismatch in ${mismatch.source}`);
      });
    });
    console.log("");
  }
  if (details.orphaned.length > 0) {
    console.log("--- ORPHANED VARIABLES ---");
    details.orphaned.forEach(
      (o) => console.log(`${o.name} is orphaned, found only in: ${o.foundIn.join(", ")}`)
    );
    console.log("");
  }
}

// src/commands/ci.ts
var Ci = class _Ci extends Command {
  static description = "Run environment sync check for CI environments";
  static flags = {
    config: Flags.string({
      char: "c",
      description: "Path to config file",
      default: "envsync.config.yaml"
    }),
    "fail-on": Flags.string({
      description: "Conditions to fail on (comma separated or multiple flags)",
      multiple: true,
      options: ["missing", "unused", "mismatch", "orphaned"]
    }),
    org: Flags.boolean({ description: "Fetch org-level secrets and variables instead of repo-level" }),
    "github-token": Flags.string({ description: "GitHub API token" }),
    "cloudflare-token": Flags.string({ description: "Cloudflare API token" }),
    "cloudflare-account-id": Flags.string({ description: "Cloudflare Account ID" })
  };
  async run() {
    const { flags } = await this.parse(_Ci);
    try {
      const config = await loadConfig(flags.config);
      const globalFlags = {
        org: flags.org,
        githubToken: flags["github-token"],
        cloudflareToken: flags["cloudflare-token"],
        cloudflareAccountId: flags["cloudflare-account-id"]
      };
      const result = await runScan(config, void 0, globalFlags);
      printCiOutput(result);
      let failOn = flags["fail-on"];
      if (!failOn || failOn.length === 0) {
        failOn = ["missing", "mismatch"];
      }
      let shouldFail = false;
      const failures = [];
      if (failOn.includes("missing") && result.summary.missing > 0) {
        shouldFail = true;
        failures.push("Missing variables");
      }
      if (failOn.includes("unused") && result.summary.unused > 0) {
        shouldFail = true;
        failures.push("Unused variables");
      }
      if (failOn.includes("mismatch") && result.summary.mismatched > 0) {
        shouldFail = true;
        failures.push("Mismatched variables");
      }
      if (failOn.includes("orphaned") && result.summary.orphaned > 0) {
        shouldFail = true;
        failures.push("Orphaned variables");
      }
      if (shouldFail) {
        this.error(`CI check failed due to: ${failures.join(", ")}`, { exit: 1 });
      } else {
        this.log("CI check passed successfully.");
      }
    } catch (error) {
      this.error(error.message, { exit: 1 });
    }
  }
};
export {
  Ci as default
};
//# sourceMappingURL=ci.js.map