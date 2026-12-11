# REVERSE-1 — a confirmed manual journal can name a later date on which its exact mirror posts once
Packet record (GL-CLOSE-FX-DESIGN M-REVERSE; design read amendments 1-3, 15, 24, 25; rulings 2026-12-11, review + confirm + confirm2).
Status: AMENDED (fix round 3 done; full CI rides a train)
CI tier: pending full (no PR run URL yet; not queue-eligible until the train run is cited here)
Base `origin/packet/TRAIN-3` 5ea65f0fd. Migration 0150 (TRAIN-10; was 0141): writer and plan re-cut over ME-3a/INV-BOOKS-RECEIVE, OO-1's 0151 over it (`TRAIN-10.md`). Critical: `db/migrations/**`. No FX. Stops: none.

## Kernel functions touched (one writer call per transaction kept, no batch writer)
- `ledger_write_entry` (0103) replaced: mirror path widened to kind `reversal` (treated as `manual` for roles and control accounts),
  obligation check, stores `reverses_entry_id`. `ledger_manual_plan` + `ledger_manual_review` (0102) dropped/recreated (OUT `reverse_on`;
  round 2: `ledger.reverseOnNeedsReview`). `ledger_apply_document_post` (0102) replaced: writes the obligation row after the writer.
- New: `reverses_entry_id`, kind `reversal`; `ledger_scheduled_reversals` (+`attempts`, `retry_after`; r3 `last_error`, `last_error_at`);
  `ledger_post_next_reversal()`, `ledger_read_reversal_obligations(uuid)`, r3 `ledger_reversal_clock()`. Untouched: open_item_post*, locks.

## Claims
1. A Ready journal may carry an optional **Reverse on** date; Post (carded path) refuses it unless strictly after the journal date (`ledger.reverseOnNotAfter`).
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
   backoff (2^attempts min, ≤ 6 h) until its cause is fixed. Any other fault: stays `due`, backoff, one `LEDGER_REVERSAL_DEFERRED` line,
   stored on the row with its time (`last_error`, `last_error_at`, on the read). Nothing is attempted, locked or held before its date.
9. Business day read once per company with an obligation within two days of the UTC date; only due rows locked, SKIP LOCKED.
10. Reverse-on posts only via a review card (cost-object journals); else `ledger.reverseOnNeedsReview`, in plain words; Books editor: no field.

## Decisions
- Authority (amendment 15): the attested grant pins the Ready revision, freezing reverseOn; the worker definer takes no input. D9: no
  fresh confirm at reversal time. Originals `manual` only. Worker registered beside booking-due (`composition-root.ts`).
- Ruling 1 "a person fixes the cause and retries through the existing operation": the existing operation is the worker's own retry
  after the backoff; no new person-facing grant (a retry screen rides with CLOSE-2). "Closed period ... or the date moves": the closed
  date moving back below reverse_on. "Stated permanent refusal" = SQLERRM `ledger.%`; all else transient. Round-3 ruling 9 accepted.
- Ruling 5 took the refuse branch (a card on every plain post changes its confirm path). Round 3 (ruling 8): the Books editor drops
  Reverse on; field and role stay for carded journals; `apps/web/src/ledger-refusals.ts` words the two reverse-on refusals.
- Round 3 clock: the worker reads time only from `ledger_reversal_clock()`; tests replace it as owner (as they inject faults); no caller
  input. The not-before-date probe runs the day before on the injected clock, so a red run's backoff lies in 2099 (confirm2 item 10).
- Apply's unreachable closed check removed (review 10). Refusal names deviate from design §8 (review 12): second reversal =
  `ledger_entries_reversal_key`; non-manual original = `ledger.reversalOriginalRefused`. Design note: packet/GL-CLOSE-FX-DESIGN @ 43255970e.
- Integration (review 5; confirm item 3, binds the train integrator): order ME-3a -> ACCT-DOC-CORE -> REVERSE-1, by hand-merge, never a
  renumber alone. REVERSE-1 replaces ledger_write_entry, ledger_manual_plan (drop/create), ledger_manual_review, ledger_apply_document_post;
  ME-3a replaces ledger_write_entry, ledger_manual_plan (its CREATE OR REPLACE with the old OUT list fails after REVERSE-1's drop),
  ledger_document_binding, ledger_read_cost_object_pl; calls 5-arg ledger_dimension_target_sql where REVERSE-1 calls 4-arg ledger_cost_
  target_sql. Add a test per prior packet that its behaviour survives; re-run both packets' controls on the merged text.
- Confirm item 4 (for CLOSE-2): the obligation read is SQL only; no screen, operation or close check calls it. CLOSE-1 owes "no due
  reversal on or before the close date" (review 6); FX-1 carries amendment 14.
- `omittable` role flag, no lineage re-baseline. 34 inherited controls retargeted to 0141 (CONTROL-ROT-2). Pins: round 1 booking-slot
  v1/v2 + X9 root; round 3 booking-slot v1/v2 again (X9 root unmoved). Pre-tenant (ADR-0066): new columns are a re-baseline.

## Controls (test/evidence/REVERSE-1.expected-red.json; round 3: all 26 RUN, MUTATION_RED as declared, runner OK)
once-in-journal, needs-obligation, manual-only (5) · closed-held, closed-released (4) · mirror-sides, mirror-cost-sets, not-before-date
(3; on the injected clock) · on-after-date (1; round 3: kills the carded refusal in ledger-cost-objects) · obligation-written (2) ·
review-names-date (7) · held-read, -reported, -released, transient-not-held, -backoff (3 kills), deferred-reported (8) · skip-locked (9) ·
needs-review (10; 2 kills) · obligation-final, -date-fixed. Round 3 new: last-error-stored, last-error-read (8), clock-injected,
on-hidden, needs-review-words (10). 1-16 ran on ef584dd8, 17-26 on 6639ca34 (only change: the manifest's added kill). Inherited, on
6639ca34: DOCUMENT-POSTING-s1 + X21-S1-COST-OBJECT 16/16 OK, no undeclared kill. Claim 6: compiler test only.

## Gates (local, sandbox PostgreSQL 16; fix round 3)
typecheck, eslint, prettier: green. test:unit: 1460 tests, 1437 pass, 23 fail before the pin commit = the 21 pre-existing (same 21 on
702521f3, file-by-file) + booking-slot v1/v2 chain digests, re-recorded in ef584dd8 (booking-slot-ui 16/16). PostgreSQL:
ledger-document-post 23/23 (≈62 s, tag 75 s unchanged), ledger-cost-objects 8, ledger-journal-core 41, ledger-books-by-hand 50,
ledger-report-reads 8, stock-ledger-gates 7. db/schema.snapshot.json regenerated (fresh-tenant replay snapshot unchanged);
regen-shared: CLASSIFIED 711 -> 714. expected-red validate OK. rental-customize-discovery 52/52, slowest step ≈46 s < 90 s.

## Test it yourself
1. Books → Journal draft: no Reverse on field; a draft given reverseOn by the API, posted on the page, says "This journal cannot reverse ...".
2. A journal with a job column (cost-object binding): Post shows "..., reversing automatically on 2026-04-01"; confirm; the worker posts
   kind reversal dated 2026-04-01, cost back off the job. Reverse on = or before the journal date refuses `ledger.reverseOnNotAfter`.
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-document-post.test.ts` (23 pass).

## Filed
- Review 8 (hardening week before first tenant): the scheduler runs only with `workflowScheduler` on and LOCAL_DEMO identity.
- The per-company business-day fault path (skip, report, hold nothing) has no injected-fault test (confirm2 item 9, accepted).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "REVERSE-1", "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "6639ca34e4bdde9c3c00fc09052c11c817372895", "changedPaths": ["apps/api/src/composition-root.ts", "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "apps/web/src/ledger-refusals.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0150_ledger_scheduled_reversals.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/packets/REVERSE-1.md", "docs/execution/reviews/REVERSE-1-confirm.md", "docs/execution/reviews/REVERSE-1-confirm2.md", "docs/execution/reviews/REVERSE-1-review.md", "package.json", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/ledger-document-posting.ts", "packages/domain/src/app/order-entry.ts", "packages/domain/src/bookkeeping/draft.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/ledger-capability-executor.ts", "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/compiler/document-posting.test.ts", "test/evidence/ACCOUNTING-1-s1a-i.expected-red.json", "test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json", "test/evidence/DOCUMENT-POSTING-s1.expected-red.json", "test/evidence/G12-DOCUMENT-POST-s1.expected-red.json", "test/evidence/REVERSE-1.expected-red.json", "test/evidence/X2-POSTING-WORKFLOWS.expected-red.json", "test/evidence/X21-S1-COST-OBJECT.expected-red.json", "test/evidence/X22-S1A-GATES.expected-red.json", "test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json", "test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json", "test/helpers/reachability-producers.ts", "test/postgres/fresh-tenant-full-replay-schema.snapshot.json", "test/postgres/ledger-cost-objects.test.ts", "test/postgres/ledger-document-post.test.ts", "test/postgres/ledger-journal-core.test.ts", "test/unit/inventory-definition.test.ts", "test/unit/reverse-on-surface.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "postDueReversals"}, {"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "registerScheduledReversalWork"}, {"path": "packages/canonical-model/src/ledger-document-posting.ts", "name": "LEDGER_DOCUMENT_POSTING_ENGINE"}, {"path": "packages/postgres-provider/src/ledger-capability-executor.ts", "name": "manualJournalSummary"}, {"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "heldReversalLine"}, {"path": "apps/web/src/ledger-refusals.ts", "name": "ledgerRefusalSentence"}]}
```
