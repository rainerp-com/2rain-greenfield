# BATCH-246 — integration batch 246b

Status: BUILT (full CI green; rides the merge queue)
CI tier: full https://github.com/arpabove/arp/actions/runs/50591194552
Branch `claude/batch-246b`, from `e857b2421` on `claude/batch-246` (which stays as it was). Base a4c0c7efd, over origin/main c47003ed9.

## What is in it

RELEASE-SIZE-1, MOVE-KIND-1 (with APPROVAL-COMPOSES-1 and CUSTOM-RESERVATION-SOURCE-1), OWNER-SEAT-2, ENGINE-GRANTS-EXPLICIT-1, PUBLISH-SPEED-1, COST-OBJECT-SOURCES-1, OWNER-JOURNEYS-2, CALCULATIONS-JOINT-1 (8f650d126), HOLD-WRITERS-1 (a92e8d253 exactly; its later f7dacdf2d is left out, HOLD-EDIT-1 carries it), SECRET-SCAN-PARTS-1.

POSTING-RULES-1 is out. Its posting steps meet state and entry writers it never saw: linked moves, bank deposits, fixed assets (integration read H1, H2, M1). 246b was built forward, with no revert, so a later merge of that lane brings everything back. Its lane head fe1cb256d is an ancestor of no other merged lane. ACCOUNTING-WIRING-1 is not in either.

## Decisions

- Migrations: `0200_staff_second_approver`, `0201_explicit_intercompany_bank_grants` (lane 0200), `0202_stock_issue_cost_object` (lane 0200), `0203_customer_decision_stock_moves`.
- Operation reader rungs: `LINE_STOCK_HOLD` 136, `LINE_STOCK_TAKE_IN` 137, `STOCK_COST_OBJECT` 138. The query reader stays at 21.
- The batch adds two releases to the recorded lineage over main (14 to 16): the 15th is the accepted fix branch's, which RELEASE-SIZE-1's equivalence test pins; the 16th is this batch's own. Both stay (L6).
- The full-replay snapshot generator replays every prefix of the lineage, so its disk use grows faster than one install: sixteen releases filled the 1 GB volume (hosted run 50569954541). It now has 2 GB. This is room for a generator; the shared 1 GB preset and every test limit are unchanged. Follow-up: stop replaying every prefix (L8).
- Three recorded values moved because the shipped application changed in one place (L9), the stock reservation: two new optional fields, held-for record and line, and its sales order line now optional (CUSTOM-RESERVATION-SOURCE-1): the two booking-slot chain digests and the composed stock-issue release root. Checked for the chains: with the previous authored application (a4c0c7efd) the same code still gives the old digests `aeac5278…` and `ee5b124d…`. The release root also depends on the compiler and was not separated that way.
- OWNER-SEAT-2 moved the approval body to `#approveOrStage`, so SANDBOXED-LOGIC-2's gate read an empty wrapper. The gate now reads the shared body and requires both entrances to go through it.

## Who accepted the late changes (L2)

Production code whose last delta no review file accepts at the merged commit. The orchestrator confirmed each one from the diff (`batch245-notes.md`):

| Packet | Delta | Last review file | Confirmed by |
| --- | --- | --- | --- |
| MOVE-KIND-1 | 63f12cabb..d6c05f6cb | ACCEPT 63f12cabb | orchestrator, from a truncated diff; the next read must cover it in full |
| RELEASE-SIZE-1 | 15f6c10d9..512f34e99 | r3 REVISE 15f6c10d9 (T1 to T3) | orchestrator |
| PUBLISH-SPEED-1 | 2ed329b85..364e1e567 | REVISE 2ed329b85 (M1) | orchestrator |
| CUSTOM-RESERVATION-SOURCE-1 | at 8dc83c4b6 | r2 REVISE 8dc83c4b6 | fixed inside APPROVAL-COMPOSES-1, whose r6 review accepts b56548171 |

2c30df044 of CUSTOM-RESERVATION-SOURCE-1 (the race case must lose for stock, L1) is cherry-picked here.

## The same batch without posting rules

The set of changed lines in each file was compared with 246, after taking out what merge 94f8c38d1 added and renumbering 0202 and 0203 on the 246 side. These files still differ, all on purpose:

| File | Why |
| --- | --- |
| `db/schema.snapshot.json` | regenerated; `ledger_write_entry` equals main's again |
| `package.json`, `test/architecture/expected-red-live-target.test.ts` | one list entry; the classified count, 1386 to 1370 |
| `test/unit/ai-builder-parity.test.ts` | the two posting-rule kinds leave the no-form list |
| `packages/customization/src/ai-draft-kinds.ts`, `test/unit/entered-units.test.ts` | M3: the lost `enteredUnits` sentence, and its assertion |
| `test/postgres/staff-second-approver.test.ts` | M4: reads the release directory |
| `test/postgres/line-stock-hold-window.test.ts` | L1 |
| `test/architecture/logic-block-authority.test.ts` | the shared approval body |
| `docs/architecture/posting-kernel-guarantees.md` | no change to the note: the deferred-revenue row keeps its 0198 correction, which sat inside the posting rules merge |
| `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, `test-lock-observability.test.ts` | shards 152 to 155 |
| `fresh-tenant-full-replay-schema.snapshot.json` | hosted regeneration, not yet done on 246 |
| `test/unit/compile-perf-combined.test.ts` | the field count, owed on 246 as well |
| this record | new |

## Gates

Hosted snapshots run 50572716326 on 9412a8ef1 passed: `db/schema.snapshot.json` came back byte-identical, and the full-replay snapshot gained the two held-for columns and lost NOT NULL on the reservation's sales order line (all CUSTOM-RESERVATION-SOURCE-1); it is now committed. The message of commit 816ec676e names only the two new columns.
`compile-perf-combined` pins the field count, now 433 (was 431), for the same two fields.

Early CI run 50582763592 on d772dd70d: three real failures, all answered on the batch. The composed browser runner could not load the release reader (7bbf143ff). The composed application test expected 14 reservation scenarios; the plan now derives 16, main's plus the two new optional fields (e616c9099). The secret scan ran over its time limit; SECRET-SCAN-PARTS-1 (e8ef5418f), now merged, runs the range in four parts.

Shard estimates are the hosted times of that run, for the files this batch adds or moves; the two hold-writers files are from run 50586290495. The old estimates were laptop numbers and six shards were really over the 480 s budget. So `document-from-source` moves to 152, `bank-reconciliation` to 136, `ledger-record-profitability` to 141, `staff-supplier-confirm-negatives` to 145, `entered-units-posting` and `logic-block-rederive` to the new 154, `rated-sources` to the new 155. No limit changed.

**Open: two files are over the 1100 s single-file ceiling in their only hosted run.** `resource-allocation` took 1156 s (tag 240 s) and `staff-published-assignment` 1145 s (tag 840 s; 471 s on main, its third test is 648 s). Their tags are NOT corrected, because the true numbers fail the budget test and the limit stays. Each now runs alone in its shard (135, 107), inside the 30-minute job limit. Both should be split along their top-level tests.

### Controls for the next hosted run (55)

- COST-OBJECT-SOURCES-1: `cos1-issue-keeps-record`, `cos1-return-same-record`, `cos1-compile-own-record`, `cos1-panel-once`, `cos1-panel-not-included`, `jp1-report-ties`, `jp1-company`, `jp2-record-complete`, `jp2-record-ties`, `jp2-own-record`, `document-books-release`, `books-entitlement-amount`.
- OWNER-SEAT-2: `second-approver-replayed-patch-authored`, `second-approver-authored-patch-refused`, `second-approver-owner-only`, `second-approver-company-boundary`, `second-approver-removal`.
- the gate moved to `#approveOrStage`: `logic-block-approval-use-check`.
- the hold window: `hold-kept-until-posted`, `hold-identity-locks`, `hold-release-once`, `hold-release-company`, `hold-relief-record-lock`, `hold-relief-credit`, `hold-relief-applied`, `hold-reopen-holds-again`.
- ENGINE-GRANTS-EXPLICIT-1: `intercompany-explicit-only`, `bank-explicit-only`, `intercompany-2-wider-grant`.
- ACCOUNTING-1: `ledger-close-lock`.
- HOLD-WRITERS-1: `hold-writers-decide-stock-compile`, `hold-writers-decide-calculation-compile`, `hold-writers-move-kind-shown-state`, `hold-writers-decide-stock-sql`, `hold-writers-hold-move-feeds-lines`, `hold-writers-line-move-meets-hold`, `hold-writers-decide-leave-take-step`, `hold-writers-hold-move-chain`, `hold-writers-decide-leave-take-step-sql`, `hold-writers-decide-slip-waits-sql`, `hold-writers-decide-calculation-sql`, `hold-writers-linked-move-rederives`.
- X14-CUSTOMER-LINKS-S3 (re-pointed to 0203): `x14-decide-choice-binding`, `x14-decide-stale-price`, `x14-decide-reviewed-digest`, `x14-decide-live-grant`, `x14-decide-replay-authority`, `x14-decide-key-conflict`, `x14-edge-approval-block`, `x14-edge-engine-owned`, `x14-edge-posting-bound`, `x14-edge-line-change-approval`, `x14-edge-transition-trigger`, `x14-edge-condition-trigger`, `x14-decide-transition-occurrence`.

Three were corrected on the batch. `hold-writers-decide-leave-take-step`: the first assertion now gives the declared reason. `hold-writers-decide-stock-sql`: its mutant also drops the leave clause, so the B1 case is a declared second kill. `ledger-close-lock`: a writer that never waits is the lost lock itself (see ACCOUNTING-1.md).

A fourth, `hold-identity-locks`, was red for an undeclared reason in run 50590267057: without the locks both sides kept the last units, which is the claimed fault itself. Which symptom shows depends on timing, so the entry now names both.

Results on 656114d50: preflight 50589880667 green; controls 50589883540 (12) green; controls 50590267057 (23). Its full run 50589877962 found one red, the state-writer census, which did not list 0203's re-declared customer decision definer; 8e8f0bb07 adds it (test only). Full run on 8e8f0bb07: 50591194552. Independent Critical read of 656114d50: accepted, nothing blocking.
