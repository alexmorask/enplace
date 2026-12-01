# Requirements Document

## Introduction

ENP-2 sets up the Enplace monorepo so that every later ticket uses the same tools, and creates the one command every pull request must pass: `pnpm verify`. The ticket belongs to milestone M0 (Walking skeleton), is blocked by ENP-1, and blocks ENP-3 and ENP-5.

The scope is the workspace layout and tooling, the `verify` gate (typecheck, lint, test, synth, cdk-nag), a DynamoDB Local test harness, the first key builders in `packages/core`, the CDK app's stack naming and stage handling, a Kiro format hook, and the README. The key builders implement the first items of `docs/data-model.md`: login membership, household profile, member, and the member prefix.

Out of scope: CI workflows (ENP-5) and anything deployed to AWS.

## Glossary

- **Repo**: The Enplace Git repository and its pnpm workspace.
- **Workspace**: The pnpm workspace containing `apps/`, `services/`, `packages/`, `infra/` and `tests/`.
- **Verify_Gate**: The `pnpm verify` command defined in the root `package.json`.
- **Verify_Step**: One of the five steps of the Verify_Gate: typecheck, lint, test, synth, cdk-nag.
- **Typecheck_Step**: The Verify_Step that runs the TypeScript compiler across the Workspace without emitting output.
- **Lint_Step**: The Verify_Step that runs the linter across the Workspace.
- **Test_Step**: The Verify_Step that runs all automated tests in the Workspace.
- **Synth_Step**: The Verify_Step that runs CDK synthesis for the CDK_App.
- **Nag_Step**: The Verify_Step that runs cdk-nag checks against the synthesized CDK_App.
- **Key_Builders**: The functions in `packages/core/src/keys.ts`. This file is the only place that builds DynamoDB keys.
- **Login_Membership_Key**: The key builder for the login membership item: `PK = USER#<loginId>`, `SK = MEMBERSHIP`.
- **Household_Profile_Key**: The key builder for the household profile item: `PK = HOUSEHOLD#<h>`, `SK = PROFILE`.
- **Member_Key**: The key builder for the member item: `PK = HOUSEHOLD#<h>`, `SK = MEMBER#<m>`.
- **Member_Prefix**: The key builder for listing the members of a household. It takes a required `householdId` and returns `PK = HOUSEHOLD#<householdId>` and the sort key prefix `MEMBER#`, used with `begins_with` (access pattern 4 in `docs/data-model.md`).
- **Key_ID**: An ID argument passed to a Key_Builder (`loginId`, `householdId` or `memberId`).
- **CDK_App**: The AWS CDK application in `infra/`.
- **Stage**: The environment name passed to the CDK_App (for example `dev`, `prod`, `pr-<number>`, `dev-<name>`).
- **Concern**: The part of a stack name that says what the stack holds (for example `Data`).
- **Stack_Name**: A CloudFormation stack name of the form `Enplace-<stage>-<Concern>`.
- **DynamoDB_Local**: The Amazon DynamoDB Local container started by `docker compose up -d`.
- **Nag_Test**: The automated test that builds a throwaway stack with an unencrypted bucket and checks that cdk-nag reports an error.
- **Format_Hook**: A Kiro hook in `.kiro/hooks/` that formats each file Kiro edits.
- **README**: The `README.md` file at the root of the Repo.
- **Clean_Clone**: A fresh `git clone` of the Repo with no installed dependencies and no build output.

## Requirements

### Requirement 1: Pinned toolchain and clean-clone install

**User Story:** As a developer, I want the Repo to pin its tool versions, so that `pnpm install && pnpm verify` gives the same result on every machine.

#### Acceptance Criteria

1. THE Repo SHALL pin Node 24 as the required Node version in a file read by version managers and in the `engines` field of the root `package.json`.
2. THE Repo SHALL pin pnpm 10 through the `packageManager` field of the root `package.json`.
3. THE Repo SHALL declare a pnpm Workspace that includes the directories `apps/`, `services/`, `packages/`, `infra/` and `tests/`.
4. WHEN a developer runs `pnpm install` in a Clean_Clone on Node 24 and pnpm 10, THE Repo SHALL install all Workspace dependencies without errors.
5. WHEN a developer runs `pnpm verify` in a Clean_Clone after `pnpm install`, with Docker running and DynamoDB_Local started, THE Verify_Gate SHALL exit with code 0.
6. IF the installed Node version is not 24, THEN THE Repo SHALL cause `pnpm install` to fail with a message naming the required Node version.

### Requirement 2: The verify gate runs five steps in order and stops at the first failure

**User Story:** As a reviewer, I want one command that runs every check in a fixed order, so that a pull request has one clear pass or fail result.

#### Acceptance Criteria

1. THE Repo SHALL define `verify` as a script in the root `package.json`.
2. WHEN a developer runs `pnpm verify`, THE Verify_Gate SHALL run the Typecheck_Step, Lint_Step, Test_Step, Synth_Step and Nag_Step in that order.
3. IF a Verify_Step exits with a non-zero code, THEN THE Verify_Gate SHALL stop without running the remaining Verify_Steps and SHALL exit with a non-zero code.
4. WHEN all five Verify_Steps exit with code 0, THE Verify_Gate SHALL exit with code 0.
5. WHEN a Verify_Step starts, THE Verify_Gate SHALL print the name of that Verify_Step.
6. THE Repo SHALL expose each Verify_Step as its own root script (`typecheck`, `lint`, `test`, `synth`, `nag`) so that a developer can run one step alone.

### Requirement 3: Strict TypeScript across the Workspace

**User Story:** As a developer, I want strict TypeScript everywhere, so that type errors surface in every package from the first ticket.

#### Acceptance Criteria

1. THE Repo SHALL provide one shared base TypeScript configuration that sets `strict` to `true`.
2. THE Repo SHALL make the TypeScript configuration of every Workspace package extend the shared base configuration.
3. THE Typecheck_Step SHALL run the TypeScript compiler on every Workspace package that contains TypeScript source files.
4. IF a Workspace package source file contains a type error under strict mode, THEN THE Typecheck_Step SHALL exit with a non-zero code and print the file path and the error.
5. THE Repo SHALL leave no Workspace package TypeScript configuration that sets `strict` to `false`.

### Requirement 4: Lint step

**User Story:** As a developer, I want a linter in the gate, so that style and correctness issues are caught before review.

#### Acceptance Criteria

1. THE Lint_Step SHALL run the linter on every TypeScript source file in the Workspace.
2. IF the linter reports an error, THEN THE Lint_Step SHALL exit with a non-zero code.
3. THE Repo SHALL include one shared linter configuration at the Repo root that applies to every Workspace package.

### Requirement 5: DynamoDB Local test harness

**User Story:** As a developer, I want tests to run against DynamoDB Local, so that later tickets can test the single-table design without an AWS account.

#### Acceptance Criteria

1. THE Repo SHALL provide a `docker-compose.yml` at the Repo root that defines a DynamoDB_Local service.
2. WHEN a developer runs `docker compose up -d`, THE DynamoDB_Local service SHALL listen on a documented local port.
3. THE Repo SHALL provide a shared test helper in `tests/` that creates a table with a string `PK` and a string `SK` key in DynamoDB_Local and removes that table when the test finishes.
4. WHEN the DynamoDB_Local test runs, THE Test_Step SHALL write an item to DynamoDB_Local and read the same item back with `ConsistentRead: true`, and the test SHALL assert that the item read equals the item written.
5. IF DynamoDB_Local is not reachable, THEN THE Test_Step SHALL fail with a message that tells the developer to run `docker compose up -d`.
6. WHEN several test runs use DynamoDB_Local at the same time, THE test helper SHALL give each run a table name that no other run uses.

### Requirement 6: Key builders in packages/core

**User Story:** As a developer, I want the first DynamoDB key builders in one place, so that no other code builds keys by hand.

#### Acceptance Criteria

1. THE Repo SHALL provide the Key_Builders in `packages/core/src/keys.ts` and export them from the `packages/core` package.
2. WHEN given a valid `loginId`, THE Login_Membership_Key SHALL return `PK = USER#<loginId>` and `SK = MEMBERSHIP`.
3. WHEN given a valid `householdId`, THE Household_Profile_Key SHALL return `PK = HOUSEHOLD#<householdId>` and `SK = PROFILE`.
4. WHEN given a valid `householdId` and a valid `memberId`, THE Member_Key SHALL return `PK = HOUSEHOLD#<householdId>` and `SK = MEMBER#<memberId>`.
5. WHEN given a valid `householdId`, THE Member_Prefix SHALL return `PK = HOUSEHOLD#<householdId>` and the SK prefix `MEMBER#`.
6. IF a Key_ID passed to the Login_Membership_Key is an empty string, THEN THE Login_Membership_Key SHALL throw an error that names the argument.
7. IF a Key_ID passed to the Login_Membership_Key contains `#`, THEN THE Login_Membership_Key SHALL throw an error that names the argument.
8. IF a Key_ID passed to the Household_Profile_Key is an empty string, THEN THE Household_Profile_Key SHALL throw an error that names the argument.
9. IF a Key_ID passed to the Household_Profile_Key contains `#`, THEN THE Household_Profile_Key SHALL throw an error that names the argument.
10. IF a Key_ID passed to the Member_Key is an empty string, THEN THE Member_Key SHALL throw an error that names the argument.
11. IF a Key_ID passed to the Member_Key contains `#`, THEN THE Member_Key SHALL throw an error that names the argument.
12. IF the `householdId` passed to the Member_Prefix is an empty string or contains `#`, THEN THE Member_Prefix SHALL throw an error that names the argument.
13. THE Repo SHALL include, for each Key_Builder, a separate test for the valid case, a separate test for the empty-ID case, and a separate test for the `#`-in-ID case.
14. FOR ALL valid Key_IDs, THE Key_Builders SHALL return keys whose `PK` and `SK` contain exactly the `#` separators defined in `docs/data-model.md` (round-trip property: splitting a returned key on `#` and reading the ID back SHALL give the original Key_ID).

### Requirement 7: CDK app stack naming and stage handling

**User Story:** As a developer, I want every stack named the same way and a clear failure when I forget the stage, so that I never deploy or synthesize against an unintended environment.

#### Acceptance Criteria

1. THE CDK_App SHALL read the Stage from a required input (a CDK context value or an environment variable, chosen in design).
2. THE CDK_App SHALL name every stack with the Stack_Name form `Enplace-<stage>-<Concern>`.
3. IF the CDK_App is synthesized without a Stage, THEN THE CDK_App SHALL fail with an error message that states the Stage is missing and shows how to provide it.
4. IF the Stage is an empty string, THEN THE CDK_App SHALL fail with the same error message as for a missing Stage.
5. IF the Stage does not match one of `prod`, `dev`, `pr-<number>` or `dev-<name>`, THEN THE CDK_App SHALL fail with an error message that lists the accepted Stage forms.
6. THE CDK_App SHALL provide a stack-name helper in `infra/` that is the only code that builds a Stack_Name.
7. FOR ALL accepted Stages and Concerns, THE stack-name helper SHALL return a string that starts with `Enplace-<stage>-` and ends with the Concern.
8. THE CDK_App SHALL contain at least one stack so that the Synth_Step and Nag_Step run against real output. The stack SHALL synthesize without AWS credentials and SHALL use no context lookups.

### Requirement 8: Synth step and cdk-nag step

**User Story:** As a reviewer, I want infrastructure checks in the gate, so that insecure or invalid infrastructure fails before merge.

#### Acceptance Criteria

1. WHEN the Synth_Step runs, THE Synth_Step SHALL synthesize the CDK_App without AWS credentials. The root `synth` and `nag` scripts SHALL use the Stage `dev`.
2. IF CDK synthesis fails, THEN THE Synth_Step SHALL exit with a non-zero code.
3. THE Nag_Step SHALL apply the cdk-nag AwsSolutions rule pack to every stack in the CDK_App.
4. IF cdk-nag reports an error finding on a stack in the CDK_App, THEN THE Nag_Step SHALL exit with a non-zero code and print the finding.
5. WHERE a cdk-nag finding is suppressed, THE CDK_App SHALL record the suppression with a written reason next to the suppressed resource.

### Requirement 9: Proof that cdk-nag catches a problem

**User Story:** As a maintainer, I want a test that proves cdk-nag fails on a known problem, so that a misconfigured Nag_Step cannot pass silently.

#### Acceptance Criteria

1. THE Nag_Test SHALL build a throwaway stack that contains an S3 bucket without encryption.
2. THE Nag_Test SHALL apply the same cdk-nag rule pack as the Nag_Step to the throwaway stack.
3. WHEN the Nag_Test runs, THE Nag_Test SHALL pass only if cdk-nag reports at least one error on the unencrypted bucket.
4. IF cdk-nag reports no error on the unencrypted bucket, THEN THE Nag_Test SHALL fail.
5. THE Nag_Test SHALL run as part of the Test_Step.
6. THE Nag_Test SHALL leave no stack from the throwaway stack in the CDK_App output used by the Synth_Step and Nag_Step.

### Requirement 10: Kiro format hook

**User Story:** As a developer using Kiro, I want each file Kiro edits to be formatted automatically, so that Kiro's changes match the Repo's style.

#### Acceptance Criteria

1. THE Repo SHALL include a Format_Hook as a file in `.kiro/hooks/`.
2. WHEN Kiro saves or creates a file that the formatter supports, THE Format_Hook SHALL run the Repo's formatter on that file only.
3. THE Repo SHALL provide a root script that runs the same formatter, so that the Format_Hook and developers use one formatter configuration.
4. IF the formatter does not support the edited file type, THEN THE Format_Hook SHALL leave the file unchanged and exit with code 0.
5. IF the formatter exits with a non-zero code, THEN THE Format_Hook SHALL report the formatter's error output.

### Requirement 11: README

**User Story:** As a new contributor, I want a README with prerequisites, setup and commands, so that I can get a working checkout without asking anyone.

#### Acceptance Criteria

1. THE README SHALL list the prerequisites: Node 24, pnpm 10 and Docker.
2. THE README SHALL describe the setup steps in order: clone, `docker compose up -d`, `pnpm install`.
3. THE README SHALL list each root command (`pnpm verify`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm synth`, `pnpm nag`, and the format command) with a one-line description.
4. THE README SHALL state that `pnpm verify` runs typecheck, lint, test, synth and cdk-nag in that order and stops at the first failure.
5. THE README SHALL explain how to provide the Stage when running synth, and what error appears when the Stage is missing.
6. THE README SHALL link to `.kiro/steering/` and `docs/`.

### Requirement 12: Workspace layout and documentation consistency

**User Story:** As a maintainer, I want the scaffold to match the documented directory map and docs, so that later tickets find files where the docs say they are.

#### Acceptance Criteria

1. THE Repo SHALL place the Key_Builders at `packages/core/src/keys.ts` and the CDK_App in `infra/`.
2. THE Repo SHALL place shared cross-package tests, including the DynamoDB_Local test and the Nag_Test, in locations covered by the Test_Step.
3. WHEN the scaffold adds or changes behavior that `docs/` or `AGENTS.md` describes, THE change SHALL update the matching document in the same pull request.
4. THE Repo SHALL add no CI workflow files and SHALL add no stack that is deployed to AWS. The Repo SHALL add no application code to `apps/` or `services/`. The PWA shell is ENP-6 and the first API request is ENP-8.
