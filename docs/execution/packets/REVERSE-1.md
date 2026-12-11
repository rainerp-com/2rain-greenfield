# REVERSE-1 — a confirmed manual journal can name a later date on which its exact mirror posts once
Packet record (GL-CLOSE-FX-DESIGN M-REVERSE; design read amendments 1-3, 15, 24, 25; orchestrator ruling 2026-12-11).
Status: AMENDED (fix round done; full CI rides a train)
CI tier: full (pending; no PR run URL yet, so not queue-eligible until the train run is cited here)
Base `origin/packet/TRAIN-3` 5ea65f0fd. Migration 0141 (provisional, renumbered at integration). Critical: `db/migrations/**`. No FX. Stops: none.

## Kernel functions touched (for ordering against ACCT-DOC-CORE; one writer call per transaction kept, no batch writer)
- `north_star_internal.ledger_write_entry` (latest 0103) replaced in 0141: mirror path widened from kind `posting` to kind
  `reversal`; `reversal` treated as `manual` for roles and control-account refusal; obligation check; stores `reverses_entry_id`.
- `north_star_internal.ledger_manual_plan` + `platform.ledger_manual_review` (0102) dropped and recreated (new OUT `reverse_on`).
- `platform.ledger_apply_document_post` (0102) replaced: writes the obligation row after the writer call.
- `platform.ledger_entries`: column `reverses_entry_id`, kind `reversal`, `ledger_entries_kind_shape` dropped and re-added.
- New in the fix round: `platform.ledger_read_reversal_obligations(uuid)` (journal_read; due and held rows with reason).
- NOT touched: `open_item_post`, `open_item_post_plan`, the balance trigger, the lock order. New: `platform.ledger_post_next_reversal()`.

## Claims
1. A Ready journal may carry an optional **Reverse on** date; Post refuses it unless strictly after the journal date (`ledger.reverseOnNotAfter`).
2. The confirmed post writes one `ledger_scheduled_reversals` row in its own transaction (a row, never a second entry; R4 holds).
3. On that date, never before it, the worker posts one entry of kind `reversal`, dated the reverse-on day, mirroring every line
   (account, role, amount, cost-object set; side flipped). Two worker runs post one reversal.
4. A reversal due on or before `closed_through` is held with the writer's refusal, never posted; after a reopen it is retried.
5. The writer posts a reversal only from a not-yet-posted obligation for that original and day (`ledger.reversalUnscheduled`),
   only of a `manual` original (`ledger.reversalOriginalRefused`); `ledger_entries_reversal_key` keeps one reversal per original.
6. A binding may omit an engine role only when the engine marks it `omittable` (`reverseOn` only); required roles still refuse.
7. The posting review names the date: "Post manual journal dated D, reversing automatically on R".
8. Any failure of one obligation holds that obligation with its reason (`ledger.reversalFailed: <SQLSTATE> <msg>` when not a named
   ledger refusal) and the next one posts; poll() writes one `LEDGER_REVERSAL_HELD` line per held obligation; the read shows it.

## Decisions
- Authority (amendment 15): the person's attested grant pins the Ready revision, which freezes reverseOn; the worker definer takes no input.
- Originals limited to `manual` (accrual/fxRevaluation do not exist yet; manual already refuses control-account lines).
- D9 as ruled: no fresh confirm at reversal time. Worker registered beside booking-due and discussion-inbox (`composition-root.ts`).
- Held rows retry only for `ledger.closedBooks` once the date reopens; any other hold stays held, shown on
  `ledger_read_reversal_obligations` and reported once on stderr. Transient SQLSTATE classes (40, 53, 55P03, 57014) roll the call back for the next poll.
- Apply's closed-books check on the reverse-on date was unreachable (review 10) and is removed: reverse_on > date > closed_through, lock 3 held.
- Refusal names deviate from design section 8 (review 12): second reversal = unique violation `ledger_entries_reversal_key`; non-manual
  original (opening included) = `ledger.reversalOriginalRefused`. The design note is on packet/GL-CLOSE-FX-DESIGN @ 43255970e, not main.
- Integration (review 5, ruling): writer order ME-3a -> ACCT-DOC-CORE -> REVERSE-1. At integration REVERSE-1 re-applies its changes to
  `ledger_write_entry` and `ledger_manual_plan` ON TOP of the bodies those packets leave, by merge (never a renumber alone), adds a test
  per prior packet that its behaviour survives, and re-runs both packets' controls on the merged text.
- CLOSE-1 owes "no due reversal on or before the close date" (review 6; orchestrator adds to its follow-up); FX-1 carries amendment 14.
- `omittable` role flag instead of re-baselining the release lineage: earlier releases keep reproducing.
- 34 inherited controls retargeted from 0071/0102/0103 to the live 0141 text (CONTROL-ROT-2 gate); `ledger-civil-basis-kinds` text gains `reversal`.
- Pins re-recorded (authored app moved): booking-slot v1/v2 chain digests, X9 release root. Pre-tenant (ADR-0066): new column/kind is a re-baseline.

## Controls (test/evidence/REVERSE-1.expected-red.json; fix round: all 15 RUN, MUTATION_RED as declared, runner OK)
reverse-once-in-journal (5) · reverse-needs-obligation (5) · reverse-manual-only (5) · reverse-closed-held (4) · reverse-mirror-sides (3) ·
reverse-on-after-date (1) · reverse-obligation-written (2; 5 kills) · reverse-not-before-date (3) · reverse-mirror-cost-sets (3) ·
reverse-review-names-date (7) · reverse-failure-isolated (8) · reverse-held-read (8) · reverse-held-reported (8) ·
reverse-obligation-final, reverse-obligation-date-fixed (guard trigger, review 11). Claim 6: compiler test only (not silent harm).
Inherited, re-run this round on this tree, all OK: DOCUMENT-POSTING-s1 8/8 entries on ledger-document-post; X21-S1 5/5 on
ledger-cost-objects (x21-mirror now also kills the scheduled-reversal cost-set subtest, declared).

## Gates (local, sandbox PostgreSQL 16; fix round)
typecheck, eslint, prettier: green. test:unit: 1458 tests, 1437 pass, 21 fail; every failure is `git show` of 7900ebd/9853af4, absent
from this shallow clone (same 21 as the build round's base measurement; base not re-measured this round). PostgreSQL: ledger-document-post 19/19
(≈52 s, estimate tag unchanged), ledger-cost-objects 7, ledger-journal-core 41, ledger-books-by-hand 50, ledger-report-reads 8, stock-ledger-gates 7.
Compiler document-posting 11/11. Schema snapshots regenerated; `regen-shared` (table count, CLASSIFIED). expected-red validate OK.
rental-customize-discovery 52/52, slowest sandbox compile ≈41 s under the unchanged 90 s limit.

## Test it yourself
1. Books → Journal draft: date 2026-03-31, Reverse on 2026-04-01, lines 1000 Dr 100 / 3000 Cr 100; Mark ready; Post.
2. Within a second the worker posts entry kind reversal dated 2026-04-01: 1000 Cr 100 / 3000 Dr 100. Reload: still one reversal.
3. Reverse on = the journal date: Post refuses `ledger.reverseOnNotAfter`.
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-document-post.test.ts` (19 pass).

## Filed
- A "Reversals due/held" close blocker over `ledger_read_reversal_obligations` is CLOSE-2's checklist item (review 4).
- Review 8 (filed, hardening week before first tenant): the scheduler runs only with `workflowScheduler` on and LOCAL_DEMO identity;
  it must run under real identities.
- Selection-path isolation (calendar fault inside the due check) shares the tested handler; only the mirror-path fault is injected in a test.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "REVERSE-1", "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "795d89435ac645711bb9075bbcd8609abf98e362", "changedPaths": ["apps/api/src/composition-root.ts", "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "db/migrations/0141_ledger_scheduled_reversals.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/packets/REVERSE-1.md", "docs/execution/reviews/REVERSE-1-review.md", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/ledger-document-posting.ts", "packages/domain/src/app/order-entry.ts", "packages/domain/src/bookkeeping/draft.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/ledger-capability-executor.ts", "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/compiler/document-posting.test.ts", "test/evidence/ACCOUNTING-1-s1a-i.expected-red.json", "test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json", "test/evidence/DOCUMENT-POSTING-s1.expected-red.json", "test/evidence/G12-DOCUMENT-POST-s1.expected-red.json", "test/evidence/REVERSE-1.expected-red.json", "test/evidence/X2-POSTING-WORKFLOWS.expected-red.json", "test/evidence/X21-S1-COST-OBJECT.expected-red.json", "test/evidence/X22-S1A-GATES.expected-red.json", "test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json", "test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json", "test/postgres/fresh-tenant-full-replay-schema.snapshot.json", "test/postgres/ledger-cost-objects.test.ts", "test/postgres/ledger-document-post.test.ts", "test/postgres/ledger-journal-core.test.ts", "test/unit/inventory-definition.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "postDueReversals"}, {"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "registerScheduledReversalWork"}, {"path": "packages/canonical-model/src/ledger-document-posting.ts", "name": "LEDGER_DOCUMENT_POSTING_ENGINE"}, {"path": "packages/postgres-provider/src/ledger-capability-executor.ts", "name": "manualJournalSummary"}, {"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "heldReversalLine"}]}
```
