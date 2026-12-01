# Implementation Plan: ENP-2 Repo Scaffold and Verify Gate

## Overview

The plan builds the pnpm workspace first (root config, shared TypeScript, lint, test config), then the pure logic with its property tests (key builders, stage parsing, stack names), then the CDK app with the separate synth and nag entrypoints, the DynamoDB Local harness and the Kiro format hook. It then wires the `pnpm verify` gate end to end, writes the docs, and ends with the manual pull request checks from design.md. Language: TypeScript, with one `.mjs` hook script. Property tests use `fast-check` through Vitest with at least 100 runs each. Each property test carries a comment `Feature: enp-2-repo-scaffold-verify-gate, Property <n>: <property text>`.

Constraints that apply to every task:

- The Nag_Test (`infra/test/nag.test.ts`) contains only the unencrypted-bucket test. No test runs the rule pack on `buildApp('dev')`. The Nag_Step covers the real app.
- `tests/test/workspace.test.ts` makes no assertion that `apps/` and `services/` contain only `.gitkeep`, and none about `.github/workflows`. Those are manual pull request checks.
- Do not add CI workflow files, deployed stacks, or code in `apps/` or `services/` (R12.4). Do not touch the Hard rules section of `AGENTS.md`.

## Tasks

- [x] 1. Set up the workspace and tooling
  - [x] 1.1 Create the root manifest and toolchain pins
    - Create root `package.json` with `engines.node` `>=24 <25`, `packageManager` `pnpm@10.<latest 10.x>`, and the scripts from design.md: `verify`, `typecheck`, `lint`, `test`, `synth`, `nag`, `format`
    - Create `.nvmrc` (`24`), `.npmrc` (`engine-strict=true`), `pnpm-workspace.yaml` (`apps/*`, `services/*`, `packages/*`, `infra`, `tests`)
    - Add `cdk.out/` to `.gitignore`
    - Create `apps/.gitkeep` and `services/.gitkeep` and no other files in those directories
    - Add root dev dependencies to `package.json`: `typescript`, `tsx`, `vitest`, `fast-check`, `eslint`, `typescript-eslint`, `prettier`, `@types/node`. Do not run `pnpm install` in this task
    - After `packageManager` is set and before the first `pnpm install` in 1.2, run `pnpm --version` inside the repo and confirm it prints 10.x. If it does not print 10.x, stop and tell the user before creating the lockfile. Record the output for the pull request
    - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 10.3, 12.4_

  - [x] 1.2 Add shared TypeScript config and package skeletons
    - Create `tsconfig.base.json` with the options listed in design.md (`strict: true`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, and the rest)
    - Create `packages/core`, `infra` and `tests` with `package.json` (names `@enplace/core`, `@enplace/infra`, `@enplace/tests`), a `tsconfig.json` that extends the base and never sets `strict`, and a `typecheck` script (`tsc --noEmit`)
    - `@enplace/core` exports `./src/index.ts`; add a placeholder `src/index.ts` that the next tasks fill in
    - Add `aws-cdk`, `aws-cdk-lib`, `constructs`, `cdk-nag` to `infra`, `@enplace/core` as a dependency where needed, and `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb` to `tests`
    - Create `.kiro/hooks/tsconfig.json` (extends the base, `allowJs`, includes `*.ts` and `*.mjs` in that directory)
    - Run `pnpm install` to create `pnpm-lock.yaml`, only after the `pnpm --version` check in 1.1 printed 10.x
    - _Requirements: 1.3, 1.4, 3.1, 3.2, 3.3, 3.5, 12.1_

  - [x] 1.3 Add ESLint, Prettier and Vitest config
    - Create `eslint.config.mjs` (typescript-eslint `recommended` on `**/*.{ts,tsx,mjs}`, ignoring `node_modules`, `cdk.out`, `dist`, `coverage`; not type-aware; no style rules). It lints `.kiro/hooks/` because flat config does not ignore it
    - Create `.prettierrc.json` and `.prettierignore` (`node_modules`, `cdk.out`, `pnpm-lock.yaml`, `.kiro/specs`)
    - Create `vitest.config.ts` with `include: ['{packages,infra,tests,apps,services}/**/*.test.ts', '.kiro/hooks/**/*.test.ts']`, `exclude: ['**/node_modules/**', '**/cdk.out/**']`, `testTimeout: 30000`
    - Confirm `pnpm lint` and `pnpm format` run on the skeleton
    - _Requirements: 4.1, 4.2, 4.3, 10.3, 12.2_

- [x] 2. Implement the key builders
  - [x] 2.1 Implement `packages/core/src/keys.ts`
    - Add `Key`, `PrefixKey`, `InvalidKeyIdError` (with an `argument` field), a private `assertKeyId(name, value)`, and `loginMembershipKey`, `householdProfileKey`, `memberKey`, `memberPrefix` as in design.md
    - `assertKeyId` rejects a non-string, an empty string and any string containing `#`, with the message `<name> must be a non-empty string without "#"`. `memberKey` checks `householdId` first
    - Re-export everything from `packages/core/src/index.ts`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 12.1_

  - [x] 2.2 Write property test for key shapes
    - **Property 1: Key builders return the documented shapes**
    - In `packages/core/test/keys.test.ts`, use `fast-check` with `numRuns: 100` or more and a non-empty, `#`-free ID generator. Add the comment `Feature: enp-2-repo-scaffold-verify-gate, Property 1: Key builders return the documented shapes`
    - **Validates: Requirements 6.2, 6.3, 6.4, 6.5**

  - [x] 2.3 Write property test for the key round trip
    - **Property 2: Key round trip**
    - Same file. Split each returned `PK` and `SK` on `#`, assert two parts and that the ID part equals the original ID. Add the tagged comment for Property 2
    - **Validates: Requirements 6.14**

  - [x] 2.4 Write property test for invalid IDs
    - **Property 3: Invalid IDs are rejected and the argument is named**
    - Same file. Invalid IDs are the empty string or a string with `#` inserted at a random index. For every ID argument of every builder, assert `InvalidKeyIdError` with `argument` and message naming that argument, whatever the other argument is. Add the tagged comment for Property 3
    - **Validates: Requirements 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12**

  - [x] 2.5 Write the per-case key builder tests
    - In `packages/core/test/keys.test.ts`, for each of the four builders add a separate `it` for the valid case, a separate `it` for the empty-ID case, and a separate `it` for the `#`-in-ID case. For `memberKey`, cover the empty and `#` cases for both arguments
    - This task is required by R6.13 and is not optional
    - _Requirements: 6.13_

  - [ ]* 2.6 Write a test for package exports
    - Assert the four builders and `InvalidKeyIdError` are exported from `@enplace/core`
    - _Requirements: 6.1_

- [x] 3. Implement stage handling and stack naming
  - [x] 3.1 Implement `infra/src/stage.ts`
    - Add the branded `Stage` type, `StageError`, `STAGE_ENV_VAR`, `ACCEPTED_STAGE_FORMS` and `parseStage` using the regex `^(prod|dev|pr-[0-9]+|dev-[a-z0-9]+(-[a-z0-9]+)*)$`
    - `undefined` and `''` throw the same message: `Stage is missing. Set ENPLACE_STAGE, for example: ENPLACE_STAGE=dev pnpm synth`
    - Any other value throws `Invalid stage "<value>". Accepted forms: prod, dev, pr-<number>, dev-<name>`
    - _Requirements: 7.1, 7.3, 7.4, 7.5_

  - [x] 3.2 Write property test for accepted stages
    - **Property 4: Accepted stages are returned unchanged**
    - In `infra/test/stage.test.ts`, generators: `fc.constantFrom('prod','dev')`, `fc.nat().map(n => 'pr-' + n)`, and `dev-` plus hyphen-joined `[a-z0-9]+`. Use `numRuns: 100` or more. Add the tagged comment for Property 4
    - **Validates: Requirements 7.1, 7.5**

  - [x] 3.3 Write property test for rejected stages
    - **Property 5: Other stages are rejected with the accepted forms listed**
    - Same file. Generate `fc.string()` filtered by the negation of the stage regex and non-empty. Assert a `StageError` whose message contains the value and all four accepted forms. Add the tagged comment for Property 5
    - **Validates: Requirements 7.5**

  - [x] 3.4 Write unit tests for stage edge cases
    - In `infra/test/stage.test.ts`: `undefined` and `''` give the same message that names `ENPLACE_STAGE` and shows an example command. `Prod`, `pr-`, `pr-1a` and `dev-` are rejected
    - This task covers AC6 and is not optional
    - _Requirements: 7.3, 7.4, 7.5_

  - [x] 3.5 Implement `infra/src/stack-name.ts`
    - Add `stackName(stage, concern)` returning `Enplace-${stage}-${concern}`. It throws, naming the expected pattern, when `concern` does not match `^[A-Z][A-Za-z0-9]*$`
    - This is the only file that contains the literal `Enplace-`
    - _Requirements: 7.2, 7.6, 7.7_

- [x] 4. Implement the CDK app and the synth and nag entrypoints
  - [x] 4.1 Implement `infra/src/app.ts` with the Data stack
    - Add `buildApp(stage, outdir?)` that creates `new App({ outdir })` and one `DataStack` named with `stackName(stage, 'Data')`
    - No `env` on the stack, no `fromLookup`, no `cdk-nag` import
    - Table: name `stackName(stage, 'Data')`, string `PK` and `SK`, on-demand, stream with new and old images, TTL attribute `expiresAt`, point-in-time recovery on, removal policy `RETAIN` for `prod` and `DESTROY` otherwise
    - _Requirements: 7.2, 7.8, 12.1, 12.4_

  - [x] 4.2 Write property test for stack names
    - **Property 6: Stack names follow the naming form**
    - Create `infra/test/stack-name.test.ts`. For any accepted stage and any PascalCase concern, `stackName` starts with `Enplace-<stage>-` and ends with the concern. For any accepted stage, every stack in `buildApp(stage)` has a name starting with `Enplace-<stage>-` (use a temp `outdir`). Add the tagged comment for Property 6
    - **Validates: Requirements 7.2, 7.7**

  - [x] 4.3 Implement `infra/src/nag.ts`
    - Add `NagFinding` and `checkWithNag(app)`: add `AwsSolutionsChecks({ verbose: true })` to `Aspects.of(app)` before the first synth, then for every `Stack` child read `Annotations.fromStack(stack).findError('*', Match.stringLikeRegexp('AwsSolutions-.*'))` and map each match to a `NagFinding` (`stack`, `path`, `message`)
    - _Requirements: 8.3, 8.4, 9.2_

  - [x] 4.4 Implement the entrypoints and CDK config
    - `infra/bin/app.ts`: read `parseStage(process.env.ENPLACE_STAGE)` and call `buildApp`. It never imports `cdk-nag` or `src/nag.ts`
    - `infra/bin/nag.ts`: parse the stage, call `buildApp(stage, <temp dir under os.tmpdir()>)`, call `checkWithNag`, print each finding as `<stack> <path> <message>` and set `process.exitCode = 1`, or print `cdk-nag: no findings` and exit 0. A `StageError` prints its message and exits 1
    - `infra/cdk.json` with `"app": "tsx bin/app.ts"` and the standard feature flags, no context values
    - Add `infra/package.json` scripts `synth` (`cdk synth --quiet --no-notices --no-version-reporting`), `nag` (`tsx bin/nag.ts`), `typecheck`
    - Confirm `ENPLACE_STAGE=dev pnpm synth` and `ENPLACE_STAGE=dev pnpm nag` run
    - _Requirements: 7.1, 7.3, 7.4, 7.5, 8.1, 8.2, 8.3, 8.4, 8.5_

  - [x] 4.5 Write the Nag_Test
    - Create `infra/test/nag.test.ts`. Build a throwaway `App` with a temp `outdir` under `os.tmpdir()`, add a stack with `new Bucket(stack, 'Unencrypted', { encryption: BucketEncryption.UNENCRYPTED })`, call `checkWithNag(app)`, and assert at least one finding whose `path` is the `Unencrypted` bucket (the path contains `Unencrypted`), not just any finding
    - The file contains only this test. Do not run the rule pack on `buildApp('dev')` anywhere in the test suite
    - This task is required by R9 (R9.3 asks for an error on the unencrypted bucket) and is not optional
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_

  - [x] 4.6 Write unit tests for the CDK app
    - Create `infra/test/app.test.ts`: the app has the `Data` stack, `Template.fromStack` shows the table settings, and the stack account and region are unresolved tokens
    - Source scan: `Enplace-` appears in no file in `infra/src` or `infra/bin` except `stack-name.ts`, and `bin/app.ts` and `src/app.ts` do not import `cdk-nag`
    - This task covers AC2 (cdk-nag kept out of synth) and is not optional
    - _Requirements: 7.6, 7.8, 8.1_

- [x] 5. Implement the DynamoDB Local harness
  - [x] 5.1 Add `docker-compose.yml` and `tests/src/dynamo.ts`
    - `docker-compose.yml`: service `dynamodb-local` with a pinned `amazon/dynamodb-local` tag, command `-jar DynamoDBLocal.jar -inMemory -sharedDb`, port `127.0.0.1:8000:8000`
    - `tests/src/dynamo.ts`: `dynamoEndpoint()` (`DYNAMODB_ENDPOINT`, default `http://localhost:8000`), `uniqueTableName()` (`enplace-test-<crypto.randomUUID()>`), `assertDynamoReachable()` (`ListTables` with `Limit: 1`, one attempt, 2-second timeout, throws `DynamoDB Local is not reachable at <endpoint>. Start it with: docker compose up -d`), `createTestTable()` (region `local`, dummy credentials, `PK` and `SK` strings, `PAY_PER_REQUEST`, `destroy()` that ignores `ResourceNotFoundException`)
    - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6_

  - [x] 5.2 Write property test for table names
    - **Property 7: Test table names are unique and valid**
    - Create `tests/test/dynamo-names.test.ts`. For any N calls (`fc.integer({ min: 1, max: 200 })`) the names are pairwise distinct and match `^[A-Za-z0-9_.-]{3,255}$`. Add the tagged comment for Property 7
    - **Validates: Requirements 5.6**

  - [x] 5.3 Write the DynamoDB Local integration test
    - Create `tests/test/dynamodb-local.test.ts`. Use `createTestTable()` and `afterAll(() => table.destroy())`. Write two or three representative items with `PutCommand`, read each with `GetCommand` and `ConsistentRead: true`, and assert `toEqual` with the written item
    - Add a second test that calls `assertDynamoReachable` against a closed local port and expects the `docker compose up -d` message
    - This task is required by R5.4 and is not optional
    - _Requirements: 5.3, 5.4, 5.5, 12.2_

- [x] 6. Implement the Kiro format hook
  - [x] 6.1 Add the hook and wrapper
    - `.kiro/hooks/format-file.mjs`: export a path-extraction function that reads the first present of `file_path`, `filePath`, `path`, also one level inside `tool_input`. The script reads the event JSON from stdin and runs `pnpm exec prettier --write --ignore-unknown -- <path>` on that one path. On a Prettier failure it writes Prettier's stderr to its own stderr and exits 1. With no path it writes `format-file: no file path in hook event` to stderr and exits 1
    - `.kiro/hooks/format-on-save.json`: version `v1`, two hook entries (`PostFileCreate`, `PostFileSave`), no `matcher`, each running `node .kiro/hooks/format-file.mjs`
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5_

  - [x] 6.2 Write tests for the hook wrapper
    - Create `.kiro/hooks/format-file.test.ts`: the path-extraction function handles each field shape. The wrapper formats a temp `.ts` file, leaves a temp `.bin` file unchanged with exit 0, and exits non-zero with Prettier's error for a file with a syntax error
    - This task covers AC8 and is not optional
    - _Requirements: 10.2, 10.4, 10.5_

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. DynamoDB Local must be running (`docker compose up -d`).

- [x] 8. Wire the verify gate
  - [x] 8.1 Check the gate end to end and fix wiring gaps
    - Confirm the root `verify` script is `echo '==> typecheck' && pnpm typecheck && echo '==> lint' && pnpm lint && echo '==> test' && pnpm test && echo '==> synth' && pnpm synth && echo '==> nag' && pnpm nag`
    - Confirm `typecheck` is `pnpm -r run typecheck && tsc --noEmit -p .kiro/hooks`, `lint` is `eslint . --max-warnings 0`, `synth` and `nag` set `ENPLACE_STAGE=dev`
    - Run `pnpm verify` with DynamoDB Local running and confirm it exits 0. Run `pnpm format .` and commit any formatting changes
    - _Requirements: 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.3, 3.4, 4.1, 4.2, 8.1, 9.5, 12.2_

- [x] 9. Write the documentation
  - [x] 9.1 Update `README.md`
    - Keep the existing intro. Add in this order: Prerequisites (Node 24, pnpm 10, Docker; macOS or Linux shell), Setup (clone, `docker compose up -d`, `pnpm install`), Commands (a table with one line each for `pnpm verify`, `typecheck`, `lint`, `test`, `synth`, `nag`, `format`), The verify gate (five steps in order, stops at the first failure), Choosing a stage (`ENPLACE_STAGE`, the accepted forms, the exact missing-stage error), DynamoDB Local (port 8000, `DYNAMODB_ENDPOINT`), and links to `.kiro/steering/` and `docs/`
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_

  - [x] 9.2 Add the Checks section to `AGENTS.md`
    - Insert a "Checks" section between Conventions and Hard rules. State that every change must pass `pnpm verify` before a PR is opened and list the five steps in order: typecheck, lint, test, synth, cdk-nag
    - Do not edit the Hard rules section
    - _Requirements: 12.3_

  - [x] 9.3 Add the Tooling line to `.kiro/steering/tech.md`
    - Add a Tooling line after the Stack list: pnpm 10 workspace, Vitest and fast-check, ESLint 9, Prettier, and `ENPLACE_STAGE` for the CDK stage
    - Leave `.kiro/steering/structure.md` unchanged. If the implementation changed anything that `docs/` states, update that file in the same change
    - _Requirements: 12.3_

- [x] 10. Add the workspace conformance test
  - [x] 10.1 Write `tests/test/workspace.test.ts`
    - One execution per check: root `package.json` has `engines.node` and a `packageManager` starting with `pnpm@10`; `.nvmrc` is `24`; `.npmrc` has `engine-strict=true`; workspace globs cover the five directories; the `verify` script lists the five steps in order, each preceded by an `echo` of its name and joined by `&&`; the step scripts exist; every workspace package with TypeScript has a `typecheck` script and a `tsconfig.json` that extends the base with no `strict: false`; the base sets `strict: true`; one `eslint.config.mjs` at the root; `docker-compose.yml` defines the service on port 8000; the README contains each command and the links to `.kiro/steering/` and `docs/`; the root `typecheck` script covers `.kiro/hooks`; the Vitest `include` globs match the hook test
    - Make no assertion about `apps/`, `services/` or `.github/workflows`
    - This task covers R3.5 (no package sets `strict` to `false`) and is not optional
    - _Requirements: 1.1, 1.2, 1.3, 2.1, 2.2, 2.5, 2.6, 3.1, 3.2, 3.5, 4.3, 5.1, 5.2, 11.1, 11.3, 11.6, 12.2_

- [x] 11. Run the manual pull request checks and record them in the PR description
  - Run each check below and record the result in the pull request:
    - Record the `pnpm --version` 10.x result from task 1.1, and confirm it still prints 10.x before the R1.6 check, because a newer global pnpm may skip the engine check
    - Have Kiro edit a deliberately misformatted `.ts` file and confirm the Format_Hook formats it (R10.2). If `PostFileSave` and `PostFileCreate` do not fire on agent edits, switch the hook to a post-tool-use trigger on the file-write tools and update `format-on-save.json` and `format-file.mjs` to read the path from that event
    - `.github/workflows` does not exist and `apps/` and `services/` contain only `.gitkeep` (R12.4)
    - `pnpm install && pnpm verify` in a clean clone with Docker running exits 0 (R1.4, R1.5)
    - `pnpm install` on a Node version other than 24 fails with the engine message (R1.6)
    - `ENPLACE_STAGE` unset makes `pnpm synth` and `pnpm nag` fail with the stage message (R7.3)
    - A deliberate type error, lint error, failing test, synth error and nag finding each stop `pnpm verify` at that step with a non-zero code (R2.3, R3.4, R4.2, R8.2, R8.4)
    - Adding a deliberately unencrypted bucket to the Data stack fails `pnpm nag`, and `pnpm verify` stops at `nag`, not at `test`. `pnpm synth` still passes
    - `pnpm synth` runs with `AWS_*` variables unset and no AWS config file (R8.1)
  - _Requirements: 1.4, 1.5, 1.6, 2.3, 3.4, 4.2, 7.3, 8.1, 8.2, 8.4, 10.2, 12.4_

- [x] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Run `pnpm verify` once more with DynamoDB Local running.

- [x] 13. Spec naming cleanup (outside ENP-2's acceptance criteria)
  - Run `git mv .kiro/specs/kiro-setup .kiro/specs/enp-1-kiro-setup`
  - Add this line to `.kiro/steering/structure.md`: "Specs live in `.kiro/specs/enp-<number>-<short-slug>/` and record one ticket's plan. They are not updated after the ticket merges. Lasting knowledge goes in `docs/` and steering."
  - Check that nothing in the repo still links to `.kiro/specs/kiro-setup`
  - In the PR description, list this under a "Cleanup outside the ticket" heading

- [-] 14. Open the pull request
  - Create a branch with ENP-2's Linear git branch name: `alexmorask/enp-2-repo-scaffold-and-the-pnpm-verify-gate`
  - Stage the files by name (no `git add -A`), commit, and push the branch
  - Open a PR titled `ENP-2: Repo scaffold and the pnpm verify gate`
  - The PR description maps each of AC1 to AC9 to the files and tests that cover it, and includes the results of every task 11 manual check
  - Ask the user before pushing and before opening the PR
  - _Requirements: 12.3_

## Notes

- Task 2.6 is the only optional task (marked `*`). The stage edge-case tests (3.4), CDK app tests (4.6), hook tests (6.2) and conformance test (10.1) cover AC6, AC2, AC8 and R3.5, so they are required. The per-case key builder tests (2.5), the Nag_Test (4.5) and the DynamoDB Local round trip test (5.3) are required and not optional.
- Property tests (2.2, 2.3, 2.4, 3.2, 3.3, 4.2, 5.2) are required. Each uses `fast-check` with at least 100 runs and the tagged comment `Feature: enp-2-repo-scaffold-verify-gate, Property <n>: <property text>`.
- Property-based testing does not apply to the CDK stack, Docker setup, scripts, hook or README. Those use example, smoke and integration tests.
- Task 11 is a manual checklist from design.md. It is kept in the plan so the results are recorded in the pull request.
- Tests that need DynamoDB Local require `docker compose up -d` first.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["2.1", "3.1", "3.5", "5.1", "6.1"] },
    { "id": 4, "tasks": ["2.2", "3.2", "4.1", "5.2", "5.3", "6.2"] },
    { "id": 5, "tasks": ["2.3", "3.3", "4.2", "4.3"] },
    { "id": 6, "tasks": ["2.4", "3.4", "4.4", "4.5"] },
    { "id": 7, "tasks": ["2.5", "4.6"] },
    { "id": 8, "tasks": ["2.6"] },
    { "id": 9, "tasks": ["7"] },
    { "id": 10, "tasks": ["8.1", "9.1", "9.2", "9.3"] },
    { "id": 11, "tasks": ["10.1"] },
    { "id": 12, "tasks": ["11"] },
    { "id": 13, "tasks": ["12"] },
    { "id": 14, "tasks": ["13"] },
    { "id": 15, "tasks": ["14"] }
  ]
}
```
