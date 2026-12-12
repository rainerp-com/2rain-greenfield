# HANDYMAN-AUDIT-1 — what a handyman / appliance repair owner can and cannot build through Customize

Status: AMENDED (on TRAIN-6; full CI rides an integration train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391
Packet: test and audit doc only. No product code, no migration. Base `origin/main` `1875077fb`; branch `packet/HANDYMAN-AUDIT-1`.

## Claims
1. `test/unit/handyman-discovery.test.ts` (51 steps, 4 checks, about 35 s) runs each handyman step (customer, appliance, job, technician diary and van, skill match, dispatch, map, time clock, work log, photos, estimate and decide link, stock, orders, return visit, billing, payment, plans, messages) through the real parser, the apply path with the link check and, where a step claims to work, the compiler in process. Refusals are asserted with exact text.
2. `docs/execution/audits/HANDYMAN-CUSTOMIZE-GAPS.md` lists what blocks the business in the order the owner hits it, each with the refusal, the generic block that closes it, size, Critical or not and the other businesses that need it, then a plain-language summary and the step table.

## Gates
- Local: typecheck, eslint, prettier --check, the test file 55/55. Full CI: the run on line 4, verified success with `gh run view`.

## Test it yourself
`node --import tsx --test test/unit/handyman-discovery.test.ts` (about 35 s), then read the first section of the audit.

## Decisions
- The compile runs in process, not in the isolated worker (the worker is at its 90 s limit). The compiler admits tenant input only under a declared isolated-compile attestation; the test declares the attestation constants (`ATTESTATION`) for its own fixed, repository-owned input. The production gate (`customization-sandbox-boundary.test.ts`, which scans `apps/` and `packages/`) is untouched. The in-process result is the compiler's own; only the isolation claim is not observed here.
- Registered like the fab discovery test: `package.json` test:unit, `repository-hygiene.test.ts` inventory, `reachability-producers.ts`. Count literals follow main plus this one file.
- `HANDY_SKIP` and `HANDY_DUMP` env switches are for isolating a step; unset in CI.

## Integration onto TRAIN-3

Before: full CI 48619382322 (all green except the known composed-application 300 s timeout; the earlier STOP). Merged
`origin/packet/TRAIN-3` `c3910fd26` (two parents); the train's drop `fa670e2bf` reverted back; `package.json` and the
hygiene inventory by `node scripts/regen-shared.mjs`. First run on this base: 11 of 55 red.
- H07: unsupported -> accepted (an optional link added later to a line table). Cause: FAB-GAPS-2 (TRAIN-1).
- H22: drafter coverage of `addDocumentTemplateRevision` false -> true. Cause: DRAFTER-COVERAGE-S1 (TRAIN-3).
- Not re-recorded, green once H22 is: H23, H26, H28, H29b, H36, H37b, H46 and the together-compile
  (`COMPILER_TYPE_INVALID` `$.documentFields`: H22's failed assertion kept the template out of the chain, so the decide
  link had no active publication), and H40 (its invoice open item was not kept). H25, H25b, H38: green on this base
  (their red on the train came with packets the train dropped). No regression found.
- Gates (local): typecheck, eslint, prettier, regen-shared --check; test:unit 1597/1597; `handyman-discovery` 55/55;
  rental-customize-discovery 52/52, slowest step 42.8 s (limit 90 s). No PostgreSQL file owned.

## Train-drop fix (TRAIN-6)
- Train-drop fix: merged `origin/packet/TRAIN-6` `2b57ee4fd` and reverted its drop `876d13542` (registration by `regen-shared`).
  Re-recorded only the drafter-coverage pins CUSTOMIZE-FORMS-1/2 changed (they put `declareLineStock`,
  `declareDocumentGeneration`, `bindRatePlan` in the drafter): H26, H28, H29b, H37b `drafter: true`; H25, H25b, H27, H29,
  H37, H38 `registered: true` (kind drafted, variant not: the catalog lists only what apply accepts; no cost, bill or
  time-entries source). Outcome, text and compile pins unchanged; audit rows follow. No other red; no controls owned.
  Gates (local, committed tree): typecheck, eslint, prettier, check:language-coverage, regen-shared --check green;
  test:unit 1720/1720; handyman-discovery 55/55. No PostgreSQL file owned.
