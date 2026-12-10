# FAB-PROJECT-AUDIT-1 — what a fab owner can and cannot build for projects, through Customize only

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48476880789
Packet: test and audit doc only. No product code, no migration. Base `origin/main` `506750fd6`; branch `packet/FAB-PROJECT-AUDIT-1`.

## Claims
1. `test/unit/fab-project-discovery.test.ts` (49 cases) runs each project step (phases as lines, Phase as its own record, materials, totals, time clock, stock, guard, work order, bays, billing, change orders, customer approve and sign) through the real parser, apply path with the link check, and the real compile; refusals asserted with exact text.
2. `docs/execution/audits/FAB-PROJECT-GAPS.md` lists YES / JSON-ONLY / BEING BUILT / NO, each NO with exact text, closing block, size, Critical or not.

## Gates
- Local: typecheck, eslint, prettier --check, test file 49/49. Full CI: the run on line 4, verified success with `gh run view`.

## Decisions
- Phase-as-line-table with materials on each line: apply accepts, compile refuses (nested lines). Phase as its own record is the working shape; CUSTOMIZE-6's parent-path-only rule blocks project totals over phase lines or phase totals.
- Totals refused beside any capability on the host (time clock, work log, work order, bill): recorded as the top Critical gap, not fixed here.
- `FAB_SKIP`, `FAB_ONLY`, `FAB_DUMP`, `FAB_OPS` env switches in the test are for isolating a step; unset in CI.
