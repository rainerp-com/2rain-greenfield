# BATCH-246 — integration batch 246b

Branch `claude/batch-246b`, from `e857b2421` on `claude/batch-246` (which stays as it was). Base a4c0c7efd, over origin/main c47003ed9. CI tier: full.

## What is in it

RELEASE-SIZE-1, MOVE-KIND-1 (with APPROVAL-COMPOSES-1 and CUSTOM-RESERVATION-SOURCE-1), OWNER-SEAT-2, ENGINE-GRANTS-EXPLICIT-1, PUBLISH-SPEED-1, COST-OBJECT-SOURCES-1, OWNER-JOURNEYS-2, CALCULATIONS-JOINT-1 (8f650d126).

POSTING-RULES-1 is out. Its posting steps meet state and entry writers it never saw: linked moves, bank deposits, fixed assets (integration read H1, H2, M1). 246b was built forward, with no revert, so a later merge of that lane brings everything back. Its lane head fe1cb256d is an ancestor of no other merged lane. ACCOUNTING-WIRING-1 is not in either.

## Decisions

- Migrations: `0200_staff_second_approver`, `0201_explicit_intercompany_bank_grants` (lane 0200), `0202_stock_issue_cost_object` (lane 0200).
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
| `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, `test-lock-observability.test.ts` | shard 152 |
| `fresh-tenant-full-replay-schema.snapshot.json` | hosted regeneration, not yet done on 246 |
| `test/unit/compile-perf-combined.test.ts` | the field count, owed on 246 as well |
| this record | new |

## Gates

Hosted snapshots run 50572716326 on 9412a8ef1 passed: `db/schema.snapshot.json` came back byte-identical, and the full-replay snapshot gained the two held-for columns and lost NOT NULL on the reservation's sales order line (all CUSTOM-RESERVATION-SOURCE-1); it is now committed. The message of commit 816ec676e names only the two new columns.

`compile-perf-combined` pins the combined application's field count, now 433 (was 431): the same two held-for fields. Its 90 s cold compile does not finish on this laptop, on main c47003ed9 either (two runs each, run alone), so the hosted run decides it.

Shard 132's two files, measured on a laptop whose processor was throttled: `staff-second-approver` 433 s and `builtin-links` 469 s, against estimates of 240 s each. The first now has its own shard 152; the second is alone on 132. Set both estimates from a hosted run.

Final preflight, files and controls runs wait for HOLD-WRITERS-1, which joins this batch. Local results are in the integrator's report.
