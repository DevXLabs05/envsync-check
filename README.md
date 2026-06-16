# envsync-check

Detect environment variable drift silently across a local `.env.example` file, a developer's local `.env`, GitHub Actions repo secrets & variables, and Cloudflare Pages project environment variables.

`envsync-check` detects missing, unused, and mismatched variables across these sources — and reports it in a human-readable or machine-readable format suitable for local use and CI gating.

## Features

- Scans local files (`.env`, `.env.example`, etc)
- Connects to GitHub API to check secrets and variables
- Connects to Cloudflare API to check environment variables across production and preview
- Diff engine identifies `Missing`, `Unused`, `Mismatched`, and `Orphaned` variables

## Quickstart

1. **Install**
```sh
npm install -g envsync-check
```

2. **Initialize**
```sh
envsync-check init
```

3. **Scan**
```sh
envsync-check scan
```

4. **Add to CI**
Use the `envsync-check ci` command to gate your CI/CD pipeline. See below.

## Usage

### `envsync-check init`
Interactive wizard that creates `envsync.config.yaml` in the current directory.

### `envsync-check scan [--config <path>] [--json] [--reveal] [--source <n>] [--org] [--github-token <token>] [--cloudflare-token <token>] [--cloudflare-account-id <id>]`
Reads config, fetches from all configured sources, and prints a colorized human-readable table or structured JSON.
* `--json`: Output structured JSON matching a documented TypeScript type
* `--reveal`: Show variable values where available (requires interactive confirmation)
* `--source`: Limit scan to a specific named source from config
* `--org`: Fetch org-level secrets and variables from GitHub instead of repo-level
* `--github-token`: Explicitly set the GitHub token
* `--cloudflare-token`: Explicitly set the Cloudflare token
* `--cloudflare-account-id`: Explicitly set the Cloudflare Account ID

### `envsync-check diff <sourceA> <sourceB> [--config <path>] [--org] [--github-token <token>] [--cloudflare-token <token>] [--cloudflare-account-id <id>]`
Ad-hoc comparison between any two named sources without a full config file.
Example: `envsync-check diff local:.env cloudflare:my-project:production`

### `envsync-check ci [--config <path>] [--fail-on <missing|unused|mismatch|orphaned>...] [--org] [--github-token <token>] [--cloudflare-token <token>] [--cloudflare-account-id <id>]`
Non-interactive version of scan. Outputs plain text suitable for CI logs and exits with code 1 if fail conditions are met. Default behaviour is to fail on missing and mismatch.

## Configuration

The tool requires `envsync.config.yaml`:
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
    kinds: [secrets, variables]

  - name: cloudflare-production
    type: cloudflare
    project: my-pages-project
    environment: production

ignore:
  - "NODE_ENV"
  - "DEBUG*"

mapping:
  DATABASE_URL: DB_CONNECTION_STRING
```

## Environment Variables

The CLI reads the following environment variables if tokens are not explicitly passed (or detected via `gh` cli):
- `GITHUB_TOKEN`: For scanning GitHub secrets/variables
- `CLOUDFLARE_API_TOKEN`: Cloudflare API token
- `CLOUDFLARE_ACCOUNT_ID`: Cloudflare account ID

## GitHub Actions Example

```yaml
name: Check Env Sync
on: [push]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run envsync-check
        run: npx envsync-check ci --fail-on missing mismatch
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

## Security

* **No Values Printed by Default**: The tool never prints actual variable values to stdout, logs, or error messages by default.
* **Reveal Flag**: The `--reveal` flag triggers an interactive confirmation prompt. It silently refuses and prints a warning when running non-interactively (no TTY, e.g. in CI).
* **No Configured Values**: Never write token values, secret values, or variable values into the config file at any point.

## Limitations

* **GitHub Secrets**: Can only be checked for existence. The GitHub API never returns secret values, so they cannot be diffed for mismatches against local values.
* **Cloudflare Pages**: Env vars are fully readable via API, so their values can be diffed for mismatches.
