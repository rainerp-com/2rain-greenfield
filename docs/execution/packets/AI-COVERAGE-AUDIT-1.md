# AI-COVERAGE-AUDIT-1 — measure what the in-app assistant can and cannot do

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48596311984
Measure only (owner 2026-12-10). No runtime change, no migration, no rung, no Critical path. Stops: none.

## Claims
1. `docs/execution/audits/AI-COVERAGE.md` accounts for every operation (174) and query (186) of the checked-in release, the non-catalog
   human screens, multi-step limits, unattended paths, guardrails and all 58 customization patch kinds, each cited to file:line on main.
2. `test/unit/ai-coverage-reachability.test.ts` fails when a catalog operation or query is not in the assistant's business map, not
   plannable, lacks a read-back, or has no audit row, unless the audit's dated gap list (section G) names it; and fails on a stale gap row.
3. Drafter coverage is read from `ai-draft-kinds.ts`; `DRAFTER-COVERAGE-S1` is in flight and is not duplicated.

## Test it yourself
`node --import tsx --test test/unit/ai-coverage-reachability.test.ts` (4 pass). Add an operation to the release without an audit row: red.

## Decisions
- Reachability is measured statically (business map, planner tables); per-person permission filtering needs a principal and is not measured.
