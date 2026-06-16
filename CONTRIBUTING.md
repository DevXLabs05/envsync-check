# Contributing to envsync-check

## Local Development Setup

1. **Install dependencies**
```sh
pnpm install
```

2. **Build**
```sh
pnpm build
```

3. **Run tests**
```sh
pnpm test
```
All tests use mock APIs via MSW, so no real network requests are required.

## Test Suites
- **Unit Tests**: Test logic in the `src/core` and `src/utils` directories without side effects.
- **Integration Tests**: Tests the GitHub and Cloudflare providers against mock APIs.
- **E2E Tests**: Tests the `ci` command by running `node bin/run.js ci` against fixture projects to verify the process exit code.

## Adding a New Provider

To add a new provider:
1. Implement the `SourceProvider` interface from `src/providers/types.ts`.
2. Ensure your `getVariables` method resolves missing files/projects gracefully with informative error messages.
3. Add the configuration schema to `src/types/index.ts`.
4. Export it from `src/providers/index.ts` and instantiate it in `src/core/runner.ts`.
5. Add an integration test using MSW in `test/integration/providers.test.ts`.
