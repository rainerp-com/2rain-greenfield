# HAPPENED-1 — an engine says that something happened, and automations hear it

Status: BUILT (joined by batch 259; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51330596446
Branch `packet/HAPPENED-1` from `packet/BATCH-258` 41284b110. Critical (one migration; events in the writer's transaction). No permission, grant, role, Customize change kind, AI exception or dependency.

## What exists, what was missing, what is built
- Exists: an automation starts on a new record, a move, a booking fact, a date or a condition, and only makes records. A slip and a return record every move already (`line-stock-draft.ts` `moveState`, `document-stock.ts`). Booking was the only engine with a fact (`booking.ts`, `registerEngineFactProvider`).
- Missing: "Taken" and "Returned" were refused, because the trigger check did not know the slip's move to "Ready". The clock said nothing. The approver of any automation read "A posted goods receipt starts it."
- Built (i): `engineTransitionMoves` reads the moves the slip draft step declares. Only that step: a writer that records nothing stays unknown.
- Built (ii): the fact `northstar.time:fact.clock-state` ("Clocked in", "Clocked out"), named by `time_apply` through `engine_facts` under its own receipt.
- Built (iii): the approver reads what really starts an automation, in the words of the screen; a change of only its start is now shown too.
- Listed, not built: see "Left out".

## Claims
1. On any record type whose lines take stock, an automation may listen to Ready, Taken and Discarded of the slip, and Ready, Returned and Discarded of the return; never to a stage nobody moves it into.
2. On any record type with a clock, it may listen to Clocked in and Clocked out. "Not started" is only where a clock in comes from; nothing can wait for it.
3. The clock's fact is written by the database in the clock's own transaction: rolled back, it is gone; refused, it was never written; the same request sent twice names it once and starts one run.
4. The fact names the entry, the record and the record's own company, never a person or a time. `engine_facts` refuses a record that is not stored in that company.
5. What happened before the automation went live starts nothing. Depth 3 and "never starts itself" are unchanged code.
6. A release with such an automation asks for reader 172, so an older runtime refuses it. Every other design keeps its floor and bytes: the facts are computed, not compiled in.
7. The assistant offers both from the compiler's own lists (`workflowTransitionTargets`, `workflowEngineFactTargets`). The visual builder has no form for automations today.

## Red first, on 41284b110
- `test/unit/workflow-happened.test.ts`, cases 1 and 2: "Workflow trigger does not resolve on ...custom_repair_order_lines_stock_slip".
- The clock said nothing: control `happened-clock-named-in-write` puts the old body back.

## Controls (`test/evidence/HAPPENED-1.expected-red.json`), all five red and restored in the sandbox
`happened-slip-moves-known`, `happened-silent-writer-unknown`, `happened-older-runtime-refuses`, `happened-clock-named-in-write`, `happened-clock-never-other-company`.
The 18 controls of TIME-CLOCK-1 that moved to the new migration: all red and restored. One, `time-entry-company-is-record-company`, now goes red for a new reason, declared: the fact refuses the wrong company before the old check is reached.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16 (en_US.UTF-8), Chromium already there. No workflow was dispatched.
- PostgreSQL (node's counts, 0 failed): `workflow-happened-clock` 6, `workflow-happened-stock` 4, `time-clock` 30, `workflow-engine-fact` 7, `labour-cost` 10, `time-totals` 14, `time-billing` 10. The stock database ends at 234 MB, so it uses the larger install volume.
- Unit, the files around automations, clock, stock lines, Customize and the assistant: 615, 1 failed: "X9 compiles a quantity-only issue ..." in `inventory-definition.test.ts`, red with the same digest on 41284b110.
- Architecture (12 files with one compiler file): 156, 5 failed. Four need a real Docker and fail the same on 41284b110 ("docker ps failed"). The fifth was mine (a full shard), fixed; its file and `ci-tiers` then 41 passed.
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `check-schema` (254 applied and verified) green.
- **Not verified:** full CI; the whole unit, integration and PostgreSQL suites; the fresh-tenant replay; a run by a real model; the return's automation end to end (its admission and its stored event are proven, a run on it is not). BATCH-258 moved by test commits after the base; not merged.

## Pairs of BLOCK-GAPS-1 that change their answer (its branch is not in this base)
- **time+auto**: silent, now together. Limit: clocked in and out only; an automation makes a record.
- **stock+auto**: refused, now together with a limit: a slip taken and a return put back start one; low stock still starts nothing.
- count+auto ("when everything has arrived") and paper+auto are unchanged. The evidence line `registerEngineFactProvider({` now stands in `time-clock.ts` too.

## Left out, listed
- Signatures and the customer's yes (the owner decides on whose authority), "fallen due", "low stock".
- Work log entries and pay rates say nothing.
- "Live workflows" in Customize still shows the start by its IDs (`customization-service.ts`, not this topic's file).
- An automation learns who clocked, or for how long, only through a read its owner grants; no such read of time entries is offered to automations today.

## For the integrator
- Migration 0256, numbered by batch 259 (0254 in the lane). It restates `time_apply` from 0133, its only earlier body, plus one marked line. Another lane that restates it must keep that line.
- 18 controls of TIME-CLOCK-1 now point at the new file, because the old text is dead. Reader 172 is in the surface family.
- Outside my files, one call each: `render.ts` (words in the new `workflow-start-words.ts`), `reader-rungs.ts`, `workflows.ts` of the canonical model. `compiler/workflows.ts` needed no change.

## Decisions
- One rung for both parts. A clock in counts as a change (from "Not started"), although a new booking hold does not: clocking in is something a person does.
- An entry on a type without its own company names nothing; the trigger check refuses such a type.

## Test it yourself
1. On a job whose lines take parts from stock, ask the assistant: "When parts are taken for a job, make a follow-up record." Read the review: it says that a slip that moves from Ready to Taken starts it. Approve it.
2. Take a part and confirm the slip. A minute later one new follow-up is on its list. Discard another slip: nothing appears.
3. The same with "When somebody clocks out of a job, make a follow-up": clock in, clock out, look at the list.
4. Or run it (4 minutes each, side by side), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/workflow-happened-clock.test.ts` and `...-stock.test.ts`. Both end with clicks in a real Chromium; the automation itself is saved by the test, since no real model may be called.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "HAPPENED-1", "base": "41284b11077d1bde58271dd156fbbcd81b697f0a", "head": "179c3aab3a82837ee9fc23af155edd2f15904899", "changedPaths": [".github/workflows/ci.yml", "db/migrations/0254_time_clock_facts.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/engine-transition-moves.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/time-clock.ts", "packages/canonical-model/src/workflow-trigger-events.ts", "packages/canonical-model/src/workflows.ts", "packages/customization/src/render.ts", "packages/customization/src/workflow-start-words.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/HAPPENED-1.expected-red.json", "test/evidence/TIME-CLOCK-1.expected-red.json", "test/helpers/happened-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/workflow-happened-clock.test.ts", "test/postgres/workflow-happened-stock.test.ts", "test/unit/workflow-happened.test.ts"], "symbols": [{"path": "packages/canonical-model/src/time-clock.ts", "name": "timeClockEngineFacts"}, {"path": "packages/customization/src/workflow-start-words.ts", "name": "workflowStartWords"}, {"path": "packages/canonical-model/src/workflows.ts", "name": "ENGINE_HAPPENED_TRIGGER_READER"}]}
```
