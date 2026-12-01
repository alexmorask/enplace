# ENP-2 manual check results (task 11)

Environment: macOS arm64, Node v24.18.0 (nvm), pnpm 10.34.9, DynamoDB Local in Docker (`amazon/dynamodb-local:3.3.2`, 127.0.0.1:8000). Nothing committed. Every temporary edit was reverted (verified with `cmp` for the files edited in place).

## Summary

| # | Check | Requirement | Result |
| - | ----- | ----------- | ------ |
| 1 | `pnpm --version` prints 10.x | 1.6 precondition | PASS (10.34.9) |
| 2 | Format hook formats an agent-written `.ts` file | 10.2 | PASS with a caveat (see below) |
| 2b | PostFileSave on an edit of an existing tracked file | 10.2 | PASS (effect observed) |
| 3 | No `.github/workflows`; `apps/`, `services/` only `.gitkeep` | 12.4 | PASS |
| 4 | Clean copy: `pnpm install && pnpm verify` | 1.4, 1.5 | PASS (exit 0) |
| 5 | Node 22: `pnpm install` fails with engine message | 1.6 | PASS (ERR_PNPM_UNSUPPORTED_ENGINE, exit 1) |
| 6 | `ENPLACE_STAGE` unset fails synth and nag | 7.3 | PASS (both exit 1, stage message) |
| 7 | Type error, lint error, failing test, synth error each stop verify at that step | 2.3, 3.4, 4.2, 8.2 | PASS (4 of 4) |
| 7 | Nag finding stops verify at `nag` | 8.4 | PASS |
| 8 | Bad bucket: nag fails, verify stops at nag, synth passes | 8.2, 8.4 | PASS |
| 9 | `pnpm synth` with no AWS env or config | 8.1 | PASS (exit 0) |
| - | Final `pnpm verify` on the real tree | | PASS (exit 0) |

## 1. pnpm version

- Task 1.1 result: `10.34.9`.
- `pnpm --version` in the repo, run just now: `10.34.9` (matches `packageManager: pnpm@10.34.9`). PASS.

## 2. Format hook (R10.2)

- Created `/Users/alexmorask/Code/enplace/scratch-hook-check.ts` with the file-write tool. Content as written:
  ```
  const   a  =   "bad"
  function   f( x:number ){return   x+1}
  ```
- Read back after about 3 seconds:
  ```
  const a = 'bad';
  function f(x: number) {
    return x + 1;
  }
  ```
- Single quotes, semicolons and spacing were normalized. The write tool does not format, so the formatting came from `.kiro/hooks/format-on-save.json` (`PostFileCreate`, running `node .kiro/hooks/format-file.mjs`). I did not observe the hook process itself, only its effect. PASS. No hook change needed.
- Scope: this confirms `PostFileCreate` on an agent-created file. `PostFileSave` (editing an existing file) was not exercised separately.
- Scratch file deleted.

## 2b. Format hook on an edit of an existing file (R10.2)
- Used the file-edit (replace) tool on the tracked file `packages/core/src/index.ts`, appending this line after `export * from './keys';`:
  ```
  export const   x_hook_check  =   "a" ;
  ```
- Read back after about 4 seconds:
  ```
  export * from './keys';
  export const x_hook_check = 'a';
  ```
- Spacing, quotes and semicolon were normalized, so the `PostFileSave` hook in `.kiro/hooks/format-on-save.json` ran on the agent's edit. No hook change needed. PASS.
- Limits: I observed the effect, not the hook process. The edit tool is not known to format on its own, but I did not test it with the hook disabled.
- Revert: `git checkout -- packages/core/src/index.ts` was blocked by the environment, so I removed the line with the edit tool. `git diff --stat packages/core` was empty afterwards.
## 3. R12.4 layout

- `ls .github` → `No such file or directory` (exit 1, so `.github/workflows` does not exist).
- `ls -a apps services` → each contains only `.gitkeep`. PASS.

## 4. Clean copy (R1.4, R1.5)

- Emulated a clean clone: `git ls-files --cached --others --exclude-standard -z | rsync -a --from0 --files-from=- . <tmp>/`. The copy had no `node_modules` or build output.
- With Docker DynamoDB Local running: `pnpm install` → exit 0 (`Done in 2s using pnpm v10.34.9`). `pnpm verify` → exit 0. Last banner `==> nag`, output `cdk-nag: no findings`.
- Observation: install prints "Ignored build scripts: esbuild@0.28.2. Run pnpm approve-builds". Nothing failed because of it, but it is a warning a reviewer will see.
- Temp dir deleted. PASS.

## 5. Node other than 24 (R1.6)

- `npx -p node@22` did not work. It still resolved Node 24, and npm's install-scripts gate blocked the `node` package. Used the official tarball instead: Node `v22.23.5` unpacked under `/tmp`, run in a temp copy of the repo (repo `node_modules` untouched).
- pnpm used: `10.34.9`, from the corepack-managed global pnpm, run as `node22 pnpm.cjs`. `pnpm --version` printed `10.34.9` under Node 22.
- Command: `PATH=<node22>/bin:/usr/bin:/bin node22 pnpm.cjs install`. Output, exit 1:
  ```
   ERR_PNPM_UNSUPPORTED_ENGINE  Unsupported environment (bad pnpm and/or Node.js version)
  Your Node version is incompatible with "/private/tmp/enplace-node22.gK2e".
  Expected version: >=24 <25
  Got: v22.23.5
  ```
- No `node_modules` was created. Temp dir and Node tarball deleted. PASS.

## 6. ENPLACE_STAGE unset (R7.3)

- `env -u ENPLACE_STAGE pnpm --filter @enplace/infra run synth` → exit 1:
  `Stage is missing. Set ENPLACE_STAGE, for example: ENPLACE_STAGE=dev pnpm synth`
- `env -u ENPLACE_STAGE pnpm --filter @enplace/infra run nag` → exit 1, same message. PASS.

## 7. Deliberate failures stop `pnpm verify`

Each edit was applied, `pnpm verify` run, then the file restored.

| Experiment | Edit | verify exit | Last banner printed | Output |
| ---------- | ---- | ----------- | ------------------- | ------ |
| Type error | appended `export const typeErr: number = "x";` to `packages/core/src/index.ts` | 2 | `==> typecheck` | `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL @enplace/core typecheck`, `tsc` exit 2 |
| Lint error | appended `var lintErr = 1; debugger; ...` to `packages/core/src/index.ts` | 1 | `==> lint` | `1 problem (1 error, 0 warnings)` |
| Failing test | temporary `tests/test/zz-fail.test.ts` with `expect(1).toBe(2)` | 1 | `==> test` | `Tests 1 failed \| 68 passed (69)` |
| Synth error | appended `throw new Error("deliberate synth failure")` to `infra/bin/app.ts` | 1 | `==> synth` | `tsx bin/app.ts: Subprocess exited with error 1` |
| Nag finding | see check 8 | 1 | `==> nag` | see check 8 |

Note on the synth experiment: the first attempt put the throw in `infra/src/app.ts` (the DataStack module). That stopped at `==> test`, because the infra tests import that module and fail first. The throw therefore has to live in `infra/bin/app.ts`, which only `cdk synth` runs, to isolate the synth step. All 5 PASS.

## 8. Deliberately bad bucket in the Data stack

Edit: added `import { Bucket } from 'aws-cdk-lib/aws-s3'` and `new Bucket(this, 'BadBucket')` to `DataStack` in `infra/src/app.ts` (reverted).

- `pnpm nag` → exit 1. Findings:
  - `Enplace-dev-Data /Enplace-dev-Data/BadBucket/Resource AwsSolutions-S1: The S3 Bucket has server access logs disabled...`
  - `Enplace-dev-Data /Enplace-dev-Data/BadBucket/Resource AwsSolutions-S10: The S3 Bucket or bucket policy does not require requests to use SSL...`
- `pnpm synth` → exit 0.
- `pnpm verify` → exit 1. Banners printed: typecheck, lint, test (`Tests 68 passed (68)`), synth, nag. Last banner `==> nag`, so it stopped at nag and not at test.
- Note: the findings are S1 and S10, not an encryption rule. A plain `Bucket` gets S3-managed encryption by default in current CDK, so it is not actually unencrypted. It is still a legitimate nag failure and exercises the required separation. PASS.

## 9. No AWS configuration (R8.1)

- Command: `env -u AWS_SDK_UA_APP_ID -u AWS_PAGER -u AWS_PROFILE -u AWS_REGION AWS_CONFIG_FILE=/nonexistent AWS_SHARED_CREDENTIALS_FILE=/nonexistent pnpm synth` → exit 0. These two were the only `AWS_*` variables set in the shell (`AWS_SDK_UA_APP_ID`, `AWS_PAGER`). PASS.

## Final state

- `pnpm verify` on the real tree (DynamoDB Local running): exit 0.
- `git status --short` shows only the intended ENP-2 changes: ` M .gitignore`, ` M .kiro/steering/tech.md`, ` M AGENTS.md`, ` M README.md`, and untracked `.kiro/hooks/`, `.kiro/specs/enp-2-repo-scaffold-verify-gate/`, `.npmrc`, `.nvmrc`, `.prettierignore`, `.prettierrc.json`, `apps/`, `docker-compose.yml`, `eslint.config.mjs`, `infra/`, `package.json`, `packages/`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `services/`, `tests/`, `tsconfig.base.json`, `vitest.config.ts`. The only ignored non-`node_modules` item is `infra/cdk.out/`.
