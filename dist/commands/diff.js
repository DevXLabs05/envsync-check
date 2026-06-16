// src/commands/diff.ts
import { Command, Args, Flags } from "@oclif/core";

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

// src/utils/output.ts
import Table from "cli-table3";
import chalk from "chalk";
function getRedactedValue(value, reveal) {
  if (value === void 0) return "<hidden>";
  if (reveal) return value;
  return "********";
}
function printTableOutput(result, reveal) {
  const { summary, details } = result;
  console.log(chalk.bold("Environment Sync Check Summary"));
  console.log(
    `Missing: ${chalk.red(summary.missing)} | Unused: ${chalk.yellow(summary.unused)} | Mismatched: ${chalk.magenta(summary.mismatched)} | Orphaned: ${chalk.cyan(summary.orphaned)}
`
  );
  if (details.missing.length > 0) {
    console.log(chalk.red.bold("Missing Variables"));
    const table = new Table({ head: ["Variable Name", "Missing In"] });
    details.missing.forEach((m) => table.push([m.name, m.missingIn.join(", ")]));
    console.log(table.toString(), "\n");
  }
  if (details.unused.length > 0) {
    console.log(chalk.yellow.bold("Unused Variables (Not in reference)"));
    const table = new Table({ head: ["Variable Name", "Found In"] });
    details.unused.forEach((u) => table.push([u.name, u.foundIn.join(", ")]));
    console.log(table.toString(), "\n");
  }
  if (details.mismatched.length > 0) {
    console.log(chalk.magenta.bold("Mismatched Variables"));
    const table = new Table({
      head: ["Variable Name", "Reference Value", "Mismatched Source", "Mismatched Value"]
    });
    details.mismatched.forEach((m) => {
      m.mismatchedIn.forEach((mismatch) => {
        table.push([
          m.name,
          getRedactedValue(m.referenceValue, reveal),
          mismatch.source,
          getRedactedValue(mismatch.value, reveal)
        ]);
      });
    });
    console.log(table.toString(), "\n");
  }
  if (details.orphaned.length > 0) {
    console.log(chalk.cyan.bold("Orphaned Variables (Only in remote)"));
    const table = new Table({ head: ["Variable Name", "Remote Sources"] });
    details.orphaned.forEach((o) => table.push([o.name, o.foundIn.join(", ")]));
    console.log(table.toString(), "\n");
  }
}

// src/commands/diff.ts
function parseSourceArg(arg) {
  if (arg.startsWith("local:")) {
    return { type: "local", name: arg, path: arg.substring(6) };
  }
  if (arg.startsWith("cloudflare:")) {
    const parts = arg.split(":");
    if (parts.length !== 3)
      throw new Error(
        `Invalid cloudflare source format: ${arg}. Expected cloudflare:<project>:<env>`
      );
    return { type: "cloudflare", name: arg, project: parts[1], environment: parts[2] };
  }
  if (arg.startsWith("github:")) {
    const repoStr = arg.substring(7);
    return { type: "github", name: arg, repo: repoStr, kinds: ["secrets", "variables"] };
  }
  throw new Error(
    `Unsupported source format: ${arg}. Use local:<path>, cloudflare:<project>:<env>, or github:<owner>/<repo>`
  );
}
var Diff = class _Diff extends Command {
  static description = "Ad-hoc comparison between any two sources";
  static args = {
    sourceA: Args.string({ description: "First source (reference)", required: true }),
    sourceB: Args.string({ description: "Second source (comparison)", required: true })
  };
  static flags = {
    config: Flags.string({ char: "c", description: "Path to config file" }),
    org: Flags.boolean({ description: "Fetch org-level secrets and variables instead of repo-level" }),
    "github-token": Flags.string({ description: "GitHub API token" }),
    "cloudflare-token": Flags.string({ description: "Cloudflare API token" }),
    "cloudflare-account-id": Flags.string({ description: "Cloudflare Account ID" })
  };
  async run() {
    const { args, flags } = await this.parse(_Diff);
    let configSources = [];
    if (flags.config) {
      try {
        const config = await loadConfig(flags.config);
        configSources = config.sources;
      } catch (e) {
      }
    }
    const resolveSource = (arg) => {
      const found = configSources.find((s) => s.name === arg);
      if (found) return found;
      return parseSourceArg(arg);
    };
    const sourceA = resolveSource(args.sourceA);
    const sourceB = resolveSource(args.sourceB);
    const globalFlags = {
      org: flags.org,
      githubToken: flags["github-token"],
      cloudflareToken: flags["cloudflare-token"],
      cloudflareAccountId: flags["cloudflare-account-id"]
    };
    const providerA = createProvider(sourceA, globalFlags);
    const providerB = createProvider(sourceB, globalFlags);
    const [varsA, varsB] = await Promise.all([providerA.getVariables(), providerB.getVariables()]);
    const allVariables = [...varsA, ...varsB];
    const sourceAName = `${sourceA.type}:${sourceA.name}`;
    const sourceBName = `${sourceB.type}:${sourceB.name}`;
    const diffResult = runDiff(allVariables, {
      referenceName: sourceAName,
      localSources: sourceA.type === "local" || sourceB.type === "local" ? [
        sourceA.type === "local" ? sourceAName : "",
        sourceB.type === "local" ? sourceBName : ""
      ].filter(Boolean) : [],
      remoteSources: sourceA.type !== "local" || sourceB.type !== "local" ? [
        sourceA.type !== "local" ? sourceAName : "",
        sourceB.type !== "local" ? sourceBName : ""
      ].filter(Boolean) : []
    });
    const result = {
      summary: {
        missing: diffResult.missing.length,
        unused: diffResult.unused.length,
        mismatched: diffResult.mismatched.length,
        orphaned: diffResult.orphaned.length
      },
      details: diffResult
    };
    printTableOutput(result, false);
  }
};
export {
  Diff as default
};
//# sourceMappingURL=diff.js.map