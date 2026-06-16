# Antigravity Build Prompt: envsync-check

Copy everything below into Antigravity CLI as the project brief.

---

## Project Overview

Build a production-quality, npm-published TypeScript CLI tool called **envsync-check**.

- **npm package name:** `envsync-check`
- **GitHub repo:** `https://github.com/DevXLabs05/envsync-check`
- **Run via:** `npx envsync-check`

**Problem it solves:** Environment variables drift silently between a local `.env.example` file, a developer's local `.env`, GitHub Actions repo/org secrets & variables, and Cloudflare Pages project environment variables. envsync-check detects this drift — variables that are missing, unused, or inconsistent across these sources — and reports it in a human-readable or machine-readable format suitable for local use and CI gating.

This is a real production tool intended for public npm release and ongoing maintenance — not a prototype, demo, or proof of concept. Build it to the standard of a well-maintained open-source CLI (think: similar code quality, structure, and polish to tools like `commitlint`, `syncpack`, or `npm-check-updates`).

---

## Tech Stack (required)

- **Language:** TypeScript, strict mode enabled (`strict: true` in tsconfig)
- **Runtime target:** Node.js 18+ (use ESM modules)
- **CLI framework:** oclif — chosen specifically because its plugin/topic architecture maps cleanly onto envsync-check's multiple "source providers" (local, github, cloudflare) and multiple commands (scan, diff, ci, init)
- **Build tool:** tsup for bundling to a single executable entry point
- **Package manager:** pnpm
- **Testing:** vitest, with separate unit tests (pure logic, no network) and integration tests (mocked HTTP via `msw`)
- **Linting/formatting:** ESLint (typescript-eslint) + Prettier, with a pre-commit hook via `husky` + `lint-staged`
- **Validation:** zod for parsing/validating the config file and all external API responses
- **HTTP client:** native `fetch` (Node 18+) — do not add axios as a dependency
- **Distribution:** publishable to npm as `envsync-check` with a `bin` entry, runnable via `npx envsync-check`

---

## Architecture Requirements

### 1. Source Provider abstraction

Define a `SourceProvider` interface that every source (local files, GitHub, Cloudflare) implements. Each provider must return a normalized list of:

```ts
interface EnvVariable {
  name: string;
  value?: string;           // present only when the provider can read values (e.g. local files, Cloudflare plaintext vars)
  valueAvailable: boolean;  // false for GitHub secrets; true for GitHub variables and Cloudflare env vars
  source: string;           // e.g. "local:.env", "github:DevXLabs05/envsync-check:actions-secret", "cloudflare:my-project:production"
}
```

Implement three providers for v1:

---

**a. Local provider**
- Parses `.env`, `.env.example`, `.env.local`, and any custom-named env files specified in config.
- Uses dotenv's parsing logic internally but does NOT load values into `process.env` — only parses the file.
- Supports comments, multiline values, quoted values, and variable interpolation syntax detection (flag but don't resolve interpolated values).

---

**b. GitHub provider**
- Uses GitHub REST API via `@octokit/rest` to list:
  - Repository secrets → names only (`valueAvailable: false`) — GitHub never exposes secret values via API
  - Repository variables → names AND values (`valueAvailable: true`)
  - Optionally org-level secrets/variables when `--org` flag is passed
- Auth: reads from `GITHUB_TOKEN` env var first, then `--github-token` CLI flag, then falls back to running `gh auth token` if the GitHub CLI is installed.
- Handle and clearly surface: API rate limiting errors, insufficient token scope errors (e.g. token missing `secrets:read`), and repo-not-found errors — all with actionable human-readable messages.

---

**c. Cloudflare Pages provider**
- Uses the Cloudflare REST API (`https://api.cloudflare.com/client/v4`) to list environment variables for a Cloudflare Pages project.
- Endpoint: `GET /accounts/{account_id}/pages/projects/{project_name}` — env vars are in the response under `deployment_configs`.
- Reads variables across all three environments Cloudflare supports: `production`, `preview`, and a custom environment if configured.
- All Cloudflare Pages env vars are readable via API (both names and values), so `valueAvailable: true` for all of them.
- Auth: reads from `CLOUDFLARE_API_TOKEN` env var first, then `--cloudflare-token` CLI flag.
- Also requires `CLOUDFLARE_ACCOUNT_ID` env var or `--cloudflare-account-id` CLI flag.
- Handle: invalid token errors, project-not-found errors, and rate limiting — all with actionable messages.

---

### 2. Diff Engine

Core logic — fully unit-testable with no I/O:

- **Input:** multiple named sets of `EnvVariable[]` (e.g. "local:.env.example", "github:secrets", "cloudflare:production")
- **Output:** a structured diff report with four categories:
  - **Missing:** variables present in the reference source (default `.env.example`) but absent in one or more other sources
  - **Unused:** variables present in `.env` or remote providers but NOT in the reference source (`.env.example`)
  - **Mismatched:** variables where `valueAvailable: true` on BOTH sides and the values differ — NEVER compare when either side has `valueAvailable: false`
  - **Orphaned:** variables that exist in a remote provider but in no local file whatsoever
- Must NEVER include actual secret/variable values in the report output unless `--reveal` is explicitly passed (see Security section).

---

### 3. CLI Commands

```
envsync-check init
  - Interactive wizard that creates envsync.config.yaml in the current directory.
  - Auto-detects existing .env / .env.example files.
  - Prompts the user which remote providers to configure (GitHub, Cloudflare, or both).
  - Never writes any actual token or secret values into the config file.

envsync-check scan [--config <path>]
  - Reads config, fetches from all configured sources, runs the diff engine.
  - Prints a colorized human-readable table grouped by: Missing / Unused / Mismatched / Orphaned.
  - Shows a summary count at the top (e.g. "3 missing, 0 unused, 1 mismatched, 2 orphaned").
  - Flags:
      --json         Output structured JSON instead of table
      --reveal       Show variable values where available (requires interactive confirmation)
      --source <n>   Limit scan to a specific named source from config

envsync-check diff <sourceA> <sourceB> [--config <path>]
  - Ad-hoc comparison between any two named sources without a full config file.
  - Example: envsync-check diff local:.env cloudflare:production

envsync-check ci [--config <path>] [--fail-on <missing|unused|mismatch|orphaned>...]
  - Non-interactive version of scan.
  - Outputs plain text (no color codes), suitable for CI log capture.
  - Exits with code 1 if any of the --fail-on conditions are met.
  - Default behaviour if --fail-on is not specified: fail on missing and mismatch.
  - Designed to be used as a GitHub Actions workflow step.
```

---

### 4. Config File

`envsync.config.yaml` — validated with zod. Also support `.json` format:

```yaml
reference: .env.example     # source of truth for variable names

sources:
  - name: local-env
    type: local
    path: .env

  - name: local-example
    type: local
    path: .env.example

  - name: github-secrets
    type: github
    repo: DevXLabs05/envsync-check
    kinds: [secrets, variables]   # include both secrets and variables

  - name: cloudflare-production
    type: cloudflare
    project: my-pages-project     # Cloudflare Pages project name
    environment: production       # production | preview

ignore:
  - "NODE_ENV"
  - "DEBUG*"        # glob patterns supported

mapping:            # optional: map a different variable name used in one source to another
  DATABASE_URL: DB_CONNECTION_STRING
```

---

## Security Requirements — treat these as hard, non-negotiable constraints

- Never print actual variable values to stdout, logs, or error messages by default — not even partially, not even in debug mode.
- The `--reveal` flag must trigger an interactive confirmation prompt: `"Are you sure you want to display variable values? (y/N)"` — and must silently refuse and print a warning when running non-interactively (no TTY, e.g. in CI).
- Never write token values, secret values, or variable values into the config file at any point.
- Avoid writing any cache to disk. If a cache is ever needed in a future version, redact all values before writing.
- Clearly document all of this in the README under a dedicated **"Security"** section.

---

## Output Formats

- **Default (TTY):** colorized table via `cli-table3` + `chalk`. Group by issue type. Show summary counts at top.
- **`--json`:** structured JSON output matching a documented TypeScript type (export the type from the package). Also include a `json-schema/output.schema.json` file in the repo for external tooling.
- **CI mode:** plain text, no ANSI color codes, non-zero exit on configured failure conditions.

---

## Testing Requirements

- **Unit tests** for: `.env` file parser, diff engine (all four categories, glob ignore patterns, name mapping), config file validation (valid configs, invalid configs, missing required fields).
- **Integration tests** for GitHub and Cloudflare providers using mocked HTTP via `msw` — covering: success cases, auth failure, rate limiting, empty results, project-not-found.
- **End-to-end test** of the `ci` command run against a fixture project directory — verify exit code 1 with a known-missing variable, exit code 0 with a clean fixture.
- All tests run via `pnpm test` with zero real network calls (everything mocked).
- Target >80% coverage on core logic (diff engine, parser, config validation).

---

## Project Structure

```
src/
  commands/         # oclif command files: init.ts, scan.ts, diff.ts, ci.ts
  providers/        # local.ts, github.ts, cloudflare.ts, types.ts (SourceProvider interface)
  core/             # diff-engine.ts, env-parser.ts, config.ts (zod schemas)
  utils/            # table output, redaction helpers, glob matching, token resolution
  types/            # shared TypeScript types + JSON output schema type

test/
  unit/
  integration/
  fixtures/         # sample .env files, envsync.config.yaml examples, mock API responses

examples/
  envsync.config.yaml     # fully documented example config

.github/
  workflows/
    ci.yml          # lint, typecheck, test, build on every PR and push
    release.yml     # build + publish to npm on git tag push
```

---

## Documentation Requirements

**README.md must include:**
- What envsync-check does and why it exists
- Install: `npm install -g envsync-check` and `npx envsync-check`
- Quickstart (3 steps: init, scan, add to CI)
- Full command reference with all flags
- Full config file reference with every field documented
- Environment variables reference (`GITHUB_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`)
- A ready-to-paste GitHub Actions workflow snippet using `envsync-check ci`
- **Security section** covering: no values printed by default, `--reveal` behaviour, tokens never written to config
- **Limitations section** stating clearly: GitHub secrets can only be checked for existence (API never returns values); Cloudflare Pages env vars are fully readable

**CONTRIBUTING.md must include:**
- Local dev setup (`pnpm install`, `pnpm build`, `pnpm test`)
- How to add a new provider (implement the `SourceProvider` interface)
- How to run tests and what each test suite covers

---

## CI/CD for This Repo

**.github/workflows/ci.yml** — triggers on every push and PR:
- Install deps with pnpm
- Run ESLint
- Run TypeScript type check
- Run all tests (vitest)
- Build with tsup

**.github/workflows/release.yml** — triggers on git tag push (e.g. `v1.0.0`):
- Run full CI steps above
- Publish to npm using `NPM_TOKEN` secret (reference the secret by name only — do not hardcode any token)

---

## Deliverables Checklist

The build is not complete until ALL of these pass:

- [ ] `pnpm install && pnpm build` completes with no errors
- [ ] `pnpm lint` passes with no errors
- [ ] `pnpm test` passes with no real network calls
- [ ] `node ./bin/run.js init` launches the interactive wizard successfully
- [ ] `node ./bin/run.js scan --json` produces valid JSON matching the documented output schema, tested against a fixture project
- [ ] `node ./bin/run.js ci --fail-on missing` exits with code 1 against a fixture with a missing variable
- [ ] `node ./bin/run.js ci --fail-on missing` exits with code 0 against a clean fixture
- [ ] No real secret or variable values appear anywhere in test fixtures (use `FAKE_VALUE_123` style placeholders)
- [ ] README is complete including Security and Limitations sections
- [ ] GitHub Actions workflows are present and correctly structured
