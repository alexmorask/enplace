# AGENTS.md

Enplace is a meal planner for households that meal prep. This file is for any tool or person working in the repo.

## Where to look

- Product, stack, key rules and directory map: `.kiro/steering/` (`product.md`, `tech.md`, `structure.md`). Read these first.
- Technical design: `docs/` (see the list in `.kiro/steering/tech.md`).

## Conventions

- The docs in `docs/` are the source of truth for the design. Change them in the same PR as the behavior they describe.
- Name branches with the Linear branch name for the ticket, and start PR titles with the ticket ID (for example `ENP-1: ...`).

## Checks

Every change must pass `pnpm verify` before a PR is opened. It runs these steps in order and stops at the first failure:

1. typecheck
2. lint
3. test
4. synth
5. cdk-nag

## Hard rules

Added in ENP-3.
