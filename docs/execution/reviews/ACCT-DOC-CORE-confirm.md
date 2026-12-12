VERDICT: MERGE
Confirming read of origin/packet/ACCT-DOC-CORE @ 7e378e33c (code head 725feeee4), fix round = 4722199d5..tip (14 files, +1332/-161; main-merge content ignored). Read-only; static read only, nothing executed.
M/ = db/migrations/0149_open_item_issue_apply.sql, P/ = packages/postgres-provider/src/open-item-capability-executor.ts, C/ = packages/canonical-model/src/, T/ = test/postgres/open-item-issue-apply.test.ts.

RULING ITEMS: ALL FIXED IN CODE, EACH WITH A TEST AND A CONTROL
1. (2) Zero-total combined refuses openItem.amountInvalid before any write. P/:1402-1403; T/:613-664 asserts the name, no entry, no disposition, no application, number counters unchanged, receipt still draft at revision 1, both directions. Control zero-total-issue-apply.
2. (3) legMissing and consume_leg. T/:576-611 reaches legMissing alone (the old "either name" match is gone); T/:785-925 calls platform.open_item_consume_leg as the runtime role: valid, no lead, earlier-transaction lead, plain-issue lead, another person. Controls leg-consumed (12), leg-missing (2), lead-transaction (1).
3. (4/a) BILL-CLAIM amendment 1 folded in. Member C/open-item-schema.ts:88 with binder checks C/open-item.ts:701-729; one shared function M/:190-198 (flag OR receipt OR named item; unenrolled never; no item = not stock); plan guard calls it with the same refusal code M/:231-235; older reader refuses a stockLines-only release (C/open-item.ts:93, unit test + control); undeclared facts keys absent and digest equal (M/:171-172, T/:1083-1124, control); R5 red (item on unticked or unset line refuses, T/:1166-1173, control). Both directions.
4. (5) Commit check compares the leg's target and application ID with the person's confirmed input. M/:112-113; T/:666-721; control confirmed-application. Shapes checked: issue input holds exactly {applicationId,target} (P/:375-383), so the green path matches.
5. (6) Target locked before the journal writer. P/:1404-1417 (counterparty, then source and target in apply's sorted order, then #issue/#post). T/:723-783 holds the target row and proves the journal counter stays free. Control lock-order.
6. (7) Source declares draft->settled only. C/engine-transition-moves.ts:98-100; pinned in test/unit/workflow-triggers.test.ts; control. Checked: the per-write state check (record-state-move.ts:94-107) reads the authored effect.moves, not this list, so the two physical writes (draft->open->settled) are not refused by the narrower declaration.
7. (8) Claim 6 corrected (record :32-35). (9) Direction recheck covers the combined binding, P/:459-471; unit test + control.
8. No new silent harm found: no new arithmetic; still one writer call; the zero refusal and the earlier target lock only refuse sooner; tenant and environment in the new SQL come from the trusted context; new function revoked from PUBLIC (M/:287).

CONTROLS AND COUNTS
9. All 15 originals occur exactly once at the tip; replacements keep bound parameters referenced; each declared message is the first assertion the mutant reaches (read, not run). 35 controls in other manifests that target the files this round changed also still match exactly once (no rot).
10. Counts reconcile: 15 entries and per-control kill tallies as recorded; 9 unit tests; 19 subtests + parent = 20; CLASSIFIED 695->700 = the 5 new migration-targeted controls; schema snapshot names the new function.

NOTES (not blocking; carry to BC-1a/BC-1b)
11. A rule declaring only the flag (no stockLines) still posts a stocked item on an unticked line to expense: the binder does not require the member with the flag (C/open-item.ts:701). R5 holds only where stockLines is declared. BILL-CLAIM amendment 11 (declarationRequired) is what closes this; the record does not say so. Must be closed before a first stock-accounting tenant.
12. The "item has a movement" arm (M/:196-198) is unreachable today: no facts key ever sets nonStock, so every named item is stock (stricter, safe). It has no test or control. platform.inventory_movement_facts is FORCE RLS with runtime grants revoked (0099:39-41): whoever adds nonStock must prove that EXISTS sees rows, or the arm fails open.
13. receiptLink is a line relation here; the BILL-CLAIM note describes a documentMatch reference. Record :43 owns the decision; BC-1b must build on the relation or re-rule.
14. Only one consume_leg branch (lead transaction) has a control; the no-lead, operation and person branches have tests but no control; the input, spent and expired branches have neither.
15. Weak-red class (as review item 10): leg-missing proves the refusal name (with the RAISE removed the scenario still refuses applicationMissing); leg-consumed's kill on "neither end commits alone" reds with the message "one end committed alone" although nothing committed.
16. Integration item 1 still stands and is recorded (record :6-7): renumber 0141 and rung 109 after ME-3a, moving every reference.

NOT VERIFIED
- Every gate figure is taken as stated: PostgreSQL 20/20, controls 15/15, inherited suites, snapshot regeneration, shard budget 460/480, discovery timings. A unit run in an archived tree failed on a dependency mismatch with the shared node_modules, so even the 9 unit tests were not re-executed.
- Unit non-passing rose from 15 to 21 between rounds (1449/1464 -> 1447/1468, with exactly 4 new tests). The record blames missing git history and load failures; unconfirmed. Full CI on the train is the gate; a red there in open-item or workflow-trigger files overturns this verdict.
- The lock-order and consume_leg tests' behaviour under real concurrency; that preview and post callers can read platform.inventory_movement_facts.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read.
The integrator renumbers 0141 and rung 109 after ME-3a (and TRAIN-4's 0141 and rung 110), and keeps the writer order ME-3a -> ACCT-DOC-CORE -> REVERSE-1.
The integrator also checks that the unit non-passing count (15 -> 21) is environmental on the train: any new real failure drops the packet.
(11) BILL-CLAIM amendment 11 must close a rule that declares only the flag without stockLines before the first stock-accounting tenant. This is filed against BC-1a/BC-1b and the hardening week.
(12) Whoever adds nonStock must prove that the movement-arm read sees rows under FORCE RLS.
(13) BC-1b builds on the receiptLink line relation, or re-rules it.
(14)-(15) Owed in hardening: tests and controls for the consume_leg input, spent and expired branches, and stronger leg-missing and leg-consumed reds.
