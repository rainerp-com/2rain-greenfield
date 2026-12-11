# OO-1 — an item still open in the old system enters the books once, at cut-over, to the cent (carry-in kernel)

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)

Tier Critical (money; posting kernel; `db/migrations/**`). Critical path touched: `db/migrations/0142_open_item_carry_in.sql`
(one migration; next free number at the train). Cut from `packet/OO-2a` **`701cb30b`**; both bases moved and were merged in,
never rebased: ACCT-DOC-CORE **`73d63f62`**, then OO-2a **`c0fafdb2`** (fix round) and ACCT-DOC-CORE **`5f59e9bb`** (its paths unclaimed here). Merges
only after ACCT-DOC-CORE lands, in the global writer order. Charter: OPENING-OPEN-ITEMS design read amendments 1-10 and 19 (OO-1, All); ruling D1 (opening
entries dated books start - 1) built as recommended. Stops: none.

**For a shop owner:** nothing to click yet (OO-2b adds "Carry in"). Underneath, an old unpaid invoice or bill posts once,
dated the day before books start, never after the seal; a later payment cannot land on an invoice never in the books.

## Kernel functions touched (all in 0142; nothing else in the kernel changes)
- `platform.open_item_carry_in(grant, release, operation, record)`: **new**; the only writer of reason `openItem.carryIn`.
- `north_star_internal.ledger_write_entry` (0103's): opening entries dated exactly C, refused once sealed; an opening line on
  a control account only for `openItem.carryIn`/`openItem.carryInVoid`, receivable<->customer or payable<->supplier, against
  `opening_balance` only; an opening mirror only of that record's carry-in.
- `north_star_internal.open_item_post` (0102's, void path only): a carried item's void mirrors its carry-in entry.
- `north_star_internal.open_item_verify_post` (0141's): carry-in grant needs its disposition; "posted end" = issue or
  carry-in with an entry; the rename `unpostedEnd` -> `openItemPost.carryInRequired` (amendment 7, the one exception).
- Storage: `ledger_companies.cutover_sealed_at`/`cutover_seal_grant_id` (amendment 2; set by OO-3), `open_item_carry_ins`
  (immutable, RLS forced), disposition reason `openItem.carryIn` (always with an entry), `ledger_entries_carry_in_key`.

## Claims
1. A carry-in posts exactly one opening entry dated C = books start - 1: control vs `opening_balance` for the outstanding
   amount in minor units, no tax leg; debit/credit side and receivable/payable give the four signs of note §2.
2. Only a carry-in (or its pre-seal void) puts an opening line on a control account; its counter is opening equity only.
3. Every opening entry is dated exactly C (`ledger.openingDateRefused`) and none posts once sealed (`ledger.cutoverSealed`);
   with the seal, nothing dated on or before C posts (closed-through untouched, amendment 3).
4. A posted end never applies to a `booksNotStarted` end (`openItemPost.carryInRequired`); two unposted ends still apply.
5. Adopt carries an issued, never-posted item only for its exact current balance; create stores outstanding as total,
   subtotal and balance, applied 0, no lines.
6. Pre-seal void: an opening mirror dated C (`openItem.carryInVoid`, ordinal 2, once); post-seal: the posting mirror dated
   the commit day.
7. One item, one entry: one carry-in per record; legacy number unique per company and type (payable: per supplier); one
   source key per company, also under concurrency.
8. Company from the stored row under its lock, never input; counterparty live (and in the company if company-scoped).
9. A carry-in never takes its own series' number (`legacyNumberTaken` below the next value, `numberInSeriesRange` at or
   above); the allocator is unchanged, so the series keeps issuing. No carry-in before C has come (`cutoverNotReached`).

## Decisions (one line each)
- Create's confirmed amount differing from the stored balance refuses `openItemCarryIn.amountMismatch` (adopt: `adoptMismatch`).
- Adopt admits an open or partially settled item (a pre-start payment may already have applied).
- Tests write the executor's transaction by hand (OO-2b's); only the grant-receipt trigger is off, in that test database.
- Bridge (`composed-application-runtime.ts`): OO-2a's fix withholds the carry-in from discovery, so boot and Customize
  activation refused every release declaring one; the plannable check now skips exactly carry-in bindings (red without it).
- 30 inherited controls on text 0142 redefines now mutate 0142's copy (as CORE did); `7b323c82` is one of them.
- `stock-ledger-gates` dates its `opening` origin-claim probe C (rule 2b would refuse it first otherwise).
- Amendment 8 (adopted void withdraws its tax): the void executor's `open_item_withdraw_tax` already does; no kernel change.
- Amendment 19: own currency only until GL-CLOSE-FX FX-1. Pre-tenant (ADR-0066): additive; a refusal is a re-baseline.

## Controls (`test/evidence/OO-1.expected-red.json`)
- 13/13 killed and restored locally (`expected-red: OK`): opening-control-admission, control-role-subledger, opening-counter
  -> 2; opening-date, sealed -> 3; carry-in-required -> 4; pre-seal-void -> 6; source-key (2 kills), number-per-supplier -> 7;
  stored-company -> 8; series-range, cutover-not-reached -> 9; payable-side -> 1.
- Inherited: 37/37 reproduced (30 retargeted at 0142: ACCOUNTING-1-s1a-i/ii, G12-s1, X2, X21, X22; CORE 4; OO-2a 3).
## Gates
- Local (Node 22.23.5): typecheck, eslint (full, exit 0), prettier (full), `regen-shared` (live-target and table count
  regenerated, then clean); schema snapshot regenerated with 0142 (fresh-tenant replay snapshot unchanged).
- PostgreSQL (sandbox recipe): `open-item-carry-in` 10/10 in 81 s (tag postgres-57, estimate 170 s; shard 470 of 480);
  re-run green: open-item posting/issue-apply/items/taxed/payable, ledger journal-core/document-post/books-by-hand/cost-objects, stock-ledger-gates.
- `test:unit` on the merged tip: 1561 tests, 1560 pass; the red (`record-import-task` import controls) was my own
  uncommitted record edit tripping its frozen-tree check; re-run alone after commit: 5/5. rental-customize-discovery
  green, sandbox compiles 23-29 s under the unchanged 90 s limit. OO-1 controls measured on `7b323c82`, before the last merges.
- Architecture: test-reachability, tenant-completeness, expected-red-live-target green; repository-hygiene "matrix lock"
  needs `docker ps` (red on the OO-2a base the same way). Full CI: pending (rides a train; no PR from this lane).
## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/open-item-carry-in.test.ts` (about 90 s): ten
   journeys green: INV-71 120.00 posts Dr AR / Cr Opening on 2026-01-14; the stranded payment refuses then applies after adopt.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/OO-1.expected-red.json`: thirteen reds, each restored.

## Filed
- OO-2b: replay of one request key returning the first receipt is the executor's; the kernel refuses a second carry-in.
- OO-4: red 12 (no tax leg) on a taxed built-in type; here the fixture type is untaxed and the entry has two lines by construction.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OO-1","base":"c0fafdb27e49e9c979fe137a7e7563c1a15ff026","head":"9f3fe42c40cbec393b7739250fe939543d769213","changedPaths":["db/migrations/0142_open_item_carry_in.sql","db/schema.snapshot.json","docs/execution/packets/OO-1.md","packages/postgres-provider/src/composed-application-runtime.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ACCOUNTING-1-s1a-i.expected-red.json","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/OO-1.expected-red.json","test/evidence/X2-POSTING-WORKFLOWS.expected-red.json","test/evidence/X21-S1-COST-OBJECT.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/helpers/open-item-fixture.ts","test/postgres/open-item-carry-in.test.ts","test/postgres/open-item-posting.test.ts","test/postgres/stock-ledger-gates.test.ts"],"symbols":[]}
```
