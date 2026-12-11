# OO-1 — an item still open in the old system enters the books once, at cut-over, to the cent (carry-in kernel)

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)

Tier Critical (money; posting kernel; `db/migrations/**`). Critical path touched: `db/migrations/0142_open_item_carry_in.sql`
(one migration; take the next free number at the train). Built on `packet/OO-2a` **`701cb30b`**, with `packet/ACCT-DOC-CORE`
**`73d63f62`** merged in (CORE moved one commit after OO-2a was cut; merged, not rebased). Merges only after ACCT-DOC-CORE lands,
in the global writer order. Charter: OPENING-OPEN-ITEMS design read amendments 1-10 and 19 (OO-1, All); ruling D1 (opening
entries dated books start - 1) built as recommended. Stops: none.

**For a shop owner:** nothing to click yet (OO-2b adds the "Carry in" action). Underneath, an old unpaid invoice or bill can
now be posted once as "Receivables / Opening balance equity" dated the day before your books start, never again, never after
the cut-over is sealed, and a payment you post later cannot land on an invoice that never reached the books.

## Kernel functions touched (all in 0142; nothing else in the kernel changes)
- `platform.open_item_carry_in(grant, release, operation, record)`: **new**; the only writer of reason `openItem.carryIn`.
- `north_star_internal.ledger_write_entry` (0103's): opening entries dated exactly C, refused once sealed; an opening line on
  a control account only for `openItem.carryIn`/`openItem.carryInVoid`, receivable<->customer or payable<->supplier, against
  `opening_balance` only; an opening mirror only of that record's carry-in.
- `north_star_internal.open_item_post` (0102's, void path only): a carried item's void mirrors its carry-in entry.
- `north_star_internal.open_item_verify_post` (0141's): carry-in grant needs its disposition; "posted end" = issue or
  carry-in with an entry; the rename `unpostedEnd` -> `openItemPost.carryInRequired` (amendment 7, the one exception).
- Storage: `ledger_companies` + `cutover_sealed_at`, `cutover_seal_grant_id` (amendment 2; nothing sets them until OO-3);
  new `open_item_carry_ins` (immutable, RLS forced); disposition reason `openItem.carryIn` (always with an entry);
  `ledger_entries_carry_in_key`.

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
8. Company from the stored row under its lock, never input; counterparty live (and in the company when company-scoped).
9. A carry-in never takes its own series' number (`legacyNumberTaken` below the next value, `numberInSeriesRange` at or
   above); the allocator is unchanged, so the series keeps issuing. No carry-in before C has come (`cutoverNotReached`).

## Decisions (one line each)
- `voidBeforeBooks` keeps its name (a void of a never-carried `booksNotStarted` item); only the apply check is renamed.
- Create's confirmed amount differing from the stored balance refuses `openItemCarryIn.amountMismatch` (adopt: `adoptMismatch`).
- Adopt admits an open or partially settled item (a pre-start payment may already have applied).
- Tests post through the SQL kernel with a hand-written executor transaction (OO-2b owns the executor); the grant's
  receipt trigger (a trust invocation row, the gateway's) is disabled in that test database only; all other deferred checks run.
- 29 inherited controls whose text 0142 redefines (writer, void path, deferred check) now mutate 0142's copy (as CORE did).
- `stock-ledger-gates` dates its `opening` origin-claim probe C (rule 2b would refuse it first otherwise).
- Amendment 8 (adopted void withdraws its tax): the void executor's `open_item_withdraw_tax` already does; no kernel change.
- Amendment 19 (FX): a carry-in posts in its own currency only until GL-CLOSE-FX FX-1; nothing converts.
- Pre-tenant (ADR-0066): additive migration; a refused storage transition would be a re-baseline.

## Controls (`test/evidence/OO-1.expected-red.json`)
- 13/13 killed and restored locally (`expected-red: OK`): opening-control-admission, control-role-subledger, opening-counter
  -> 2; opening-date, sealed -> 3; carry-in-required -> 4; pre-seal-void -> 6; source-key (2 kills), number-per-supplier -> 7;
  stored-company -> 8; series-range, cutover-not-reached -> 9; payable-side -> 1.
- Inherited, re-run: all 36 reproduced and restored (30 retargeted at 0142 from ACCOUNTING-1-s1a-i/ii, G12-DOCUMENT-POST-s1,
  X2, X21, X22; ACCT-DOC-CORE 4/4; OO-2a 3/3).
## Gates
- Local (Node 22.23.5): typecheck, eslint (full, exit 0), prettier (full), `regen-shared` (live-target and table count
  regenerated, then clean); schema snapshot regenerated with 0142 (fresh-tenant replay snapshot unchanged).
- PostgreSQL (sandbox recipe): `open-item-carry-in` 10/10 in 81 s (tag postgres-57, estimate 170 s; shard 470 of 480);
  re-run green: open-item-posting, open-item-issue-apply, open-items, open-item-taxed-posting, open-item-payable-posting,
  ledger-journal-core, ledger-document-post, ledger-books-by-hand, ledger-cost-objects, stock-ledger-gates.
- `test:unit`: 1453/1475; the 22 red are 18 `git show <old sha>` reads this shallow clone cannot serve, their 3 file
  rollups, and `workflow-triggers` "nine bound moves" (also red with OO-2a's fixture; OO-1 changes no TypeScript outside
  test/). rental-customize-discovery green, sandbox compiles 23-29 s under the unchanged 90 s limit.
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
{"schemaVersion":"northstar.record-claim/v1","packet":"OO-1","base":"da16cb7bbf59a12a18391d945a19abd46c4c7559","head":"7b323c82e6cbb8c1cda0cdedc0b60d533c9b59a0","changedPaths":["db/migrations/0142_open_item_carry_in.sql","db/schema.snapshot.json","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ACCOUNTING-1-s1a-i.expected-red.json","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/OO-1.expected-red.json","test/evidence/X2-POSTING-WORKFLOWS.expected-red.json","test/evidence/X21-S1-COST-OBJECT.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/helpers/open-item-fixture.ts","test/postgres/open-item-carry-in.test.ts","test/postgres/open-item-posting.test.ts","test/postgres/stock-ledger-gates.test.ts"],"symbols":[]}
```
