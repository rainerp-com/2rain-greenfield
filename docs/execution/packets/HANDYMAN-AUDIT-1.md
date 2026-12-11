# HANDYMAN-AUDIT-1 — what a handyman / appliance repair owner can and cannot build through Customize

Status: STOP (CI not green: only the known 'PostgreSQL composed application' 300 s timeout fails, twice; every other job green, own test passed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48619382322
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
