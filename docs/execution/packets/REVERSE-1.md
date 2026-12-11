# REVERSE-1 — a confirmed manual journal can name a later date on which its exact mirror posts once
Packet record (GL-CLOSE-FX-DESIGN M-REVERSE; design read amendments 1-3, 15, 24, 25; orchestrator ruling 2026-12-11).
Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
Base `origin/packet/TRAIN-3` 5ea65f0fd. Migration 0141 (provisional, renumbered at integration). Critical: `db/migrations/**`. No FX. Stops: none.

## Kernel functions touched (for ordering against ACCT-DOC-CORE; one writer call per transaction kept, no batch writer)
- `north_star_internal.ledger_write_entry` (latest 0103) replaced in 0141: mirror path widened from kind `posting` to kind
  `reversal`; `reversal` treated as `manual` for roles and control-account refusal; obligation check; stores `reverses_entry_id`.
- `north_star_internal.ledger_manual_plan` + `platform.ledger_manual_review` (0102) dropped and recreated (new OUT `reverse_on`).
- `platform.ledger_apply_document_post` (0102) replaced: writes the obligation row after the writer call.
- `platform.ledger_entries`: column `reverses_entry_id`, kind `reversal`, `ledger_entries_kind_shape` dropped and re-added.
- NOT touched: `open_item_post`, `open_item_post_plan`, the balance trigger, the lock order. New: `platform.ledger_post_next_reversal()`.

## Claims
1. A Ready journal may carry an optional **Reverse on** date; Post refuses it unless strictly after the journal date (`ledger.reverseOnNotAfter`).
2. The confirmed post writes one `ledger_scheduled_reversals` row in its own transaction (a row, never a second entry; R4 holds).
3. On that date the worker posts one entry of kind `reversal`, dated the reverse-on day, mirroring every line (account, role, amount,
   cost-object set; side flipped). Two worker runs post one reversal.
4. A reversal due on or before `closed_through` is held with the writer's refusal, never posted; after a reopen it is retried.
5. The writer posts a reversal only from a not-yet-posted obligation for that original and day (`ledger.reversalUnscheduled`),
   only of a `manual` original (`ledger.reversalOriginalRefused`); `ledger_entries_reversal_key` keeps one reversal per original.
6. A binding may omit an engine role only when the engine marks it `omittable` (`reverseOn` only); required roles still refuse.

## Decisions
- Authority (amendment 15): the person's attested grant pins the Ready revision, which freezes reverseOn; the worker definer takes no input.
- Originals limited to `manual` (accrual/fxRevaluation do not exist yet; manual already refuses control-account lines).
- D9 as ruled: no fresh confirm at reversal time. Worker registered beside booking-due and discussion-inbox (`composition-root.ts`).
- Held rows retry only for `ledger.closedBooks` once the date reopens; any other named refusal stays held and visible.
- `omittable` role flag instead of re-baselining the release lineage: earlier releases keep reproducing.
- 34 inherited controls retargeted from 0071/0102/0103 to the live 0141 text (CONTROL-ROT-2 gate); `ledger-civil-basis-kinds` text gains `reversal`.
- Pins re-recorded (authored app moved): booking-slot v1/v2 chain digests, X9 release root. Pre-tenant (ADR-0066): new column/kind is a re-baseline.

## Controls (test/evidence/REVERSE-1.expected-red.json, all KILLED locally)
reverse-once-in-journal (5) · reverse-needs-obligation (5) · reverse-manual-only (5) · reverse-closed-held (4) ·
reverse-mirror-sides (3) · reverse-on-after-date (1) · reverse-obligation-written (2).
Inherited, re-run on this tree, all KILLED: ledger-closed-through-boundary, g12-closed (closed period); ledger-writer-account-company,
document-post-company-scope (company wall); g12-mirror (void mirror); document-post-backstop (replay); ledger-entry-tripwire (R4);
ledger-civil-basis-kinds; ledger-kind-shape.

## Gates (local, sandbox PostgreSQL 16)
typecheck, eslint, prettier: green. test:unit: 4 new reds fixed (pins, CLASSIFIED); 21 remaining
failures fail identically on the base here (they `git show` commits absent from this shallow clone). PostgreSQL: ledger-document-post 17/17 (46 s, shard postgres-38, estimate tag 75 s unchanged),
ledger-journal-core 41, ledger-books-by-hand 50, ledger-cost-objects 5, ledger-report-reads 8, stock-ledger-gates 7.
Compiler document-posting 11/11. Schema snapshots regenerated; `regen-shared` (table count, CLASSIFIED). expected-red validate OK.
rental-customize-discovery 52/52, slowest sandbox compile ≈41 s under the unchanged 90 s limit.

## Test it yourself
1. Books → Journal draft: date 2026-03-31, Reverse on 2026-04-01, lines 1000 Dr 100 / 3000 Cr 100; Mark ready; Post.
2. Within a second the worker posts entry kind reversal dated 2026-04-01: 1000 Cr 100 / 3000 Dr 100. Reload: still one reversal.
3. Reverse on = the journal date: Post refuses `ledger.reverseOnNotAfter`.
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-document-post.test.ts` (17 pass).

## Filed
- Draft/review UI shows reverseOn only as a header field; a "Reversals due/held" list for close is CLOSE-2's checklist item.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "REVERSE-1", "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "5680e555f8b3ab65d3e353486bc387d8136fce06", "changedPaths": ["apps/api/src/composition-root.ts", "apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "db/migrations/0141_ledger_scheduled_reversals.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/ledger-document-posting.ts", "packages/domain/src/app/order-entry.ts", "packages/domain/src/bookkeeping/draft.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/compiler/document-posting.test.ts", "test/evidence/ACCOUNTING-1-s1a-i.expected-red.json", "test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json", "test/evidence/DOCUMENT-POSTING-s1.expected-red.json", "test/evidence/G12-DOCUMENT-POST-s1.expected-red.json", "test/evidence/REVERSE-1.expected-red.json", "test/evidence/X2-POSTING-WORKFLOWS.expected-red.json", "test/evidence/X21-S1-COST-OBJECT.expected-red.json", "test/evidence/X22-S1A-GATES.expected-red.json", "test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json", "test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json", "test/postgres/fresh-tenant-full-replay-schema.snapshot.json", "test/postgres/ledger-document-post.test.ts", "test/postgres/ledger-journal-core.test.ts", "test/unit/inventory-definition.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "postDueReversals"}, {"path": "packages/postgres-provider/src/ledger-scheduled-reversals.ts", "name": "registerScheduledReversalWork"}, {"path": "packages/canonical-model/src/ledger-document-posting.ts", "name": "LEDGER_DOCUMENT_POSTING_ENGINE"}]}
```
