# REVERSE-1 — a confirmed manual journal can name a later date on which its exact mirror posts once
Packet record (GL-CLOSE-FX-DESIGN M-REVERSE; design read amendments 1-3, 15, 24, 25; rulings 2026-12-11, review + confirm).
Status: AMENDED (fix round 2 done; full CI rides a train)
CI tier: pending full (no PR run URL yet; not queue-eligible until the train run is cited here)
Base `origin/packet/TRAIN-3` 5ea65f0fd. Migration 0141 (provisional, renumbered at integration). Critical: `db/migrations/**`. No FX. Stops: none.

## Kernel functions touched (one writer call per transaction kept, no batch writer)
- `ledger_write_entry` (0103) replaced: mirror path widened to kind `reversal` (treated as `manual` for roles and control accounts),
  obligation check, stores `reverses_entry_id`. `ledger_manual_plan` + `ledger_manual_review` (0102) dropped/recreated (OUT `reverse_on`;
  round 2: `ledger.reverseOnNeedsReview`). `ledger_apply_document_post` (0102) replaced: writes the obligation row after the writer.
- New: `ledger_entries.reverses_entry_id` + kind `reversal`; table `ledger_scheduled_reversals` (round 2: `attempts`, `retry_after`);
  `ledger_post_next_reversal()`, `ledger_read_reversal_obligations(uuid)`. NOT touched: `open_item_post*`, balance trigger, lock order.

## Claims
1. A Ready journal may carry an optional **Reverse on** date; Post refuses it unless strictly after the journal date (`ledger.reverseOnNotAfter`).
2. The confirmed post writes one `ledger_scheduled_reversals` row in its own transaction (a row, never a second entry; R4 holds).
3. On that date, never before it, the worker posts one entry of kind `reversal`, dated the reverse-on day, mirroring every line
   (account, role, amount, cost-object set; side flipped). Two worker runs post one reversal.
4. A reversal due on or before `closed_through` is held with the writer's refusal, never posted; it is retried once the closed
   date moves back below its reverse-on date (reverse_on itself never moves: guard trigger).
5. The writer posts a reversal only from a not-yet-posted obligation for that original and day (`ledger.reversalUnscheduled`),
   only of a `manual` original (`ledger.reversalOriginalRefused`); `ledger_entries_reversal_key` keeps one reversal per original.
6. A binding may omit an engine role only when the engine marks it `omittable` (`reverseOn` only); required roles still refuse.
7. The posting review names the date: "Post manual journal dated D, reversing automatically on R".
8. Only a named ledger refusal holds (reason stored, one `LEDGER_REVERSAL_HELD` line when first held, on the read), retried after a
   backoff (2^attempts min, ≤ 6 h) until its cause is fixed. Any other fault: stays `due`, backoff, one `LEDGER_REVERSAL_DEFERRED` line.
   Nothing is attempted, locked or held before its date; one obligation never blocks the next.
9. Business day read once per company with an obligation within two days of the UTC date; only due rows locked, SKIP LOCKED.
10. A reverse-on date posts only through a review card naming it (cost-object journals today); else `ledger.reverseOnNeedsReview`.

## Decisions
- Authority (amendment 15): the attested grant pins the Ready revision, freezing reverseOn; the worker definer takes no input. D9: no
  fresh confirm at reversal time. Originals `manual` only. Worker registered beside booking-due (`composition-root.ts`).
- Ruling 1 "a person fixes the cause and retries through the existing operation": the existing operation is the worker's own retry
  after the backoff; no new person-facing grant (a retry screen rides with CLOSE-2). "Closed period ... or the date moves": the closed
  date moving back below reverse_on (reverse_on never moves). "Stated permanent refusal" = SQLERRM `ledger.%`; all else is transient.
- Ruling 5 took the refuse branch: a card on the plain Books post would change every plain post's confirm path (gateway guard,
  compiled input contract, pins). The Books draft keeps its Reverse on field; Post refuses it until that draft has a card.
- Apply's unreachable closed check removed (review 10). Refusal names deviate from design §8 (review 12): second reversal =
  `ledger_entries_reversal_key`; non-manual original = `ledger.reversalOriginalRefused`. Design note: packet/GL-CLOSE-FX-DESIGN @ 43255970e.
- Integration (review 5; confirm item 3, binds the train integrator): order ME-3a -> ACCT-DOC-CORE -> REVERSE-1, by hand-merge, never a
  renumber alone. REVERSE-1 replaces ledger_write_entry, ledger_manual_plan (drop/create), ledger_manual_review, ledger_apply_document_post;
  ME-3a replaces ledger_write_entry, ledger_manual_plan (its CREATE OR REPLACE with the old OUT list fails after REVERSE-1's drop),
  ledger_document_binding, ledger_read_cost_object_pl, and calls 5-arg ledger_dimension_target_sql where REVERSE-1 calls 4-arg
  ledger_cost_target_sql. Add a test per prior packet that its behaviour survives; re-run both packets' controls on the merged text.
- Confirm item 4 (for CLOSE-2): the obligation read is SQL only; no screen, operation or close check calls it. CLOSE-1 owes "no due
  reversal on or before the close date" (review 6); FX-1 carries amendment 14.
- `omittable` role flag instead of a lineage re-baseline. 34 inherited controls retargeted to 0141 (CONTROL-ROT-2). Pins re-recorded in
  round 1 (booking-slot v1/v2 chains, X9 root); round 2 changes no compiled output. Pre-tenant (ADR-0066): new columns are a re-baseline.

## Controls (test/evidence/REVERSE-1.expected-red.json; round 2: all 21 RUN, MUTATION_RED as declared, runner OK)
reverse-once-in-journal (5) · reverse-needs-obligation (5) · reverse-manual-only (5) · reverse-closed-held (4) · reverse-mirror-sides (3) ·
reverse-on-after-date (1) · reverse-obligation-written (2; now kills the reviewed post in ledger-cost-objects) · reverse-not-before-date
(3, 8: nothing touched before its date under a fault) · reverse-mirror-cost-sets (3) · reverse-review-names-date (7) · reverse-held-read,
reverse-held-reported, reverse-held-released (8) · reverse-transient-not-held, reverse-transient-backoff (8; 3 kills), reverse-deferred-
reported (8) · reverse-closed-released (4) · reverse-skip-locked (9) · reverse-needs-review (10) · reverse-obligation-final, -date-fixed.
reverse-failure-isolated retired (its text is gone; isolation is reverse-transient-backoff). Claim 6: compiler test only.
Inherited, re-run on this tree, all OK: DOCUMENT-POSTING-s1 8/8 (ledger-document-post), X21-S1 5/5 (ledger-cost-objects).

## Gates (local, sandbox PostgreSQL 16; fix round 2)
typecheck, eslint, prettier: green. test:unit: 1458 tests, 1436 pass, 22 fail = the same 21 as round 1 (`git show` of 7900ebd/9853af4,
absent from this shallow clone) + record-import-task, which reds only on a dirty tree (EXPECTED_RED_TREE_NOT_FROZEN; 5/5 on the clean
tree). PostgreSQL: ledger-document-post 22/22 (≈51 s, tag 75 s unchanged), ledger-cost-objects 7, ledger-journal-core 41,
ledger-books-by-hand 50, ledger-report-reads 8, stock-ledger-gates 7. db/schema.snapshot.json regenerated (fresh-tenant replay snapshot
unchanged); regen-shared: CLASSIFIED 706 -> 711. expected-red validate OK. rental-customize-discovery 52/52, slowest step ≈54 s < 90 s.

## Test it yourself
1. Books → Journal draft dated 2026-03-31, Reverse on 2026-04-01, lines 1000 Dr 100 / 3000 Cr 100; Mark ready; Post: refused
   `ledger.reverseOnNeedsReview` (no card). Same draft without Reverse on posts.
2. A journal with a job column (cost-object binding): Post shows "..., reversing automatically on 2026-04-01"; confirm; the worker posts
   kind reversal dated 2026-04-01, cost back off the job. Reverse on = journal date refuses `ledger.reverseOnNotAfter`.
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-document-post.test.ts` (22 pass).

## Filed
- Review 8 (hardening week before first tenant): the scheduler runs only with `workflowScheduler` on and LOCAL_DEMO identity.
- The per-company business-day fault path (skip, report, hold nothing) has no injected-fault test; the mirror-path faults do.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "REVERSE-1", "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "290d1438f3dc6e3f67f832889a80ef8a6e4d0125", "changedPaths": ["apps/api/src/composition-root.ts", "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "db/migrations/0141_ledger_scheduled_reversals.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/packets/REVERSE-1.md", "docs/execution/reviews/REVERSE-1-review.md", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/ledger-document-posting.ts", "packages/domain/src/app/order-entry.ts", "packages/domain/src/bookkeeping/draft.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/ledger-capability-executor.ts", "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/compiler/document-posting.test.ts", "test/evidence/ACCOUNTING-1-s1a-i.expected-red.json", "test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json", "test/evidence/DOCUMENT-POSTING-s1.expected-red.json", "test/evidence/G12-DOCUMENT-POST-s1.expected-red.json", "test/evidence/REVERSE-1.expected-red.json", "test/evidence/X2-POSTING-WORKFLOWS.expected-red.json", "test/evidence/X21-S1-COST-OBJECT.expected-red.json", "test/evidence/X22-S1A-GATES.expected-red.json", "test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json", "test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json", "test/postgres/fresh-tenant-full-replay-schema.snapshot.json", "test/postgres/ledger-cost-objects.test.ts", "test/postgres/ledger-document-post.test.ts", "test/postgres/ledger-journal-core.test.ts", "test/unit/inventory-definition.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "postDueReversals"}, {"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "registerScheduledReversalWork"}, {"path": "packages/canonical-model/src/ledger-document-posting.ts", "name": "LEDGER_DOCUMENT_POSTING_ENGINE"}, {"path": "packages/postgres-provider/src/ledger-capability-executor.ts", "name": "manualJournalSummary"}, {"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "heldReversalLine"}]}
```
