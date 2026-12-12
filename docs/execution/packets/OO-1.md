# OO-1 — an item still open in the old system enters the books once, at cut-over, to the cent (carry-in kernel)

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48895631242

Tier Critical (money; posting kernel; `db/migrations/**`). Critical path: `db/migrations/0151_open_item_carry_in.sql` (one
migration; TRAIN-10: 0151, the last ledger writer, re-cut from REVERSE-1's 0150 body; re-merged OO-2a's tip; `TRAIN-10.md`). Cut from `packet/OO-2a` **`701cb30b`**; both bases moved and were merged in, never
rebased: ACCT-DOC-CORE **`73d63f62`**, OO-2a **`c0fafdb2`** (fix round), ACCT-DOC-CORE **`5f59e9bb`** (its paths unclaimed
here). Merges after ACCT-DOC-CORE lands, in the writer order. Review `docs/execution/reviews/OO-1-review.md` (FIX: six
findings and ruling 5) is fixed in this record's head. Charter: design read amendments 1-10, 19; D1 as recommended. Stops: none.

**For a shop owner:** nothing to click yet (OO-2b adds "Carry in"). Underneath, an old unpaid invoice or bill posts once,
dated the day before books start, never after the seal; a later payment cannot land on an invoice never in the books.

## Kernel functions touched (all in 0142) and one bridge
- `platform.open_item_carry_in(grant, release, operation, record)`: **new**; the only writer of reason `openItem.carryIn`.
- `north_star_internal.ledger_write_entry` (0103's): opening entries dated exactly C, refused once sealed; an opening line on
  a control account only for `openItem.carryIn`/`carryInVoid`, receivable<->customer or payable<->supplier, against
  `opening_balance` only; an opening mirror only of that record's carry-in.
- `north_star_internal.open_item_post` (0102's, void path only): a carried item's void mirrors its carry-in entry.
- `north_star_internal.open_item_verify_post` (0141's): carry-in grant needs its disposition; "posted end" = issue or
  carry-in with an entry; the rename `unpostedEnd` -> `openItemPost.carryInRequired` (amendment 7, the one exception).
- Storage: `ledger_companies.cutover_sealed_at`/`cutover_seal_grant_id` (set by OO-3), `open_item_carry_ins` (immutable but
  a set-once release marker), disposition reason `openItem.carryIn` (always with an entry), `ledger_entries_carry_in_key`.
- Bridge, TypeScript: `assertAgentOperationsPlannable` skips exactly `openItem.carryIn/v1` operations (OO-2a withholds them
  from discovery, so boot and Customize activation refused every release declaring one). OO-2b removes it with its executor.

## Claims
1. A carry-in posts one opening entry dated C = books start - 1: control vs `opening_balance` for the outstanding amount in
   minor units, no tax leg; debit/credit side and receivable/payable give the four signs of note §2.
2. Only a carry-in (or its pre-seal void) puts an opening line on a control account; its counter is opening equity only.
3. Every opening entry is dated exactly C (`openingDateRefused`) and none posts once sealed (`cutoverSealed`); with the seal,
   nothing dated on or before C posts (closed-through untouched, amendment 3).
4. A posted end never applies to a `booksNotStarted` end (`openItemPost.carryInRequired`); two unposted ends still apply.
5. Adopt carries a never-posted item only for its exact confirmed balance; create stores outstanding as total, subtotal and
   balance, applied 0, no lines; a second carry-in of a record refuses `alreadyCarried` before the writer.
6. Pre-seal void: an opening mirror dated C (`carryInVoid`, ordinal 2, once) that releases the legacy number and source key
   (ruling 5); post-seal: the posting mirror dated the commit day, keys kept. An adopted void withdraws its tax assessment.
7. One item, one entry: live legacy number unique per company and type (payable: per supplier), trimmed and case-folded;
   one live source key per company, also under concurrency.
8. Company from the stored row under its lock, never input; counterparty live and in the company (if company-scoped).
9. A series-shaped number below the series start is carried; from start to next it is taken; at or above next it refuses
   `numberInSeriesRange: <next>`; the allocator is unchanged. No carry-in before C has come (`cutoverNotReached`).

## Decisions (one line each)
- Ruling 4 read as "trimmed, then compared case-folded" (D3/I5): case-exact would let INV-71 and inv-71 both carry.
- Create's confirmed amount differing from the stored balance refuses `amountMismatch` (adopt: `adoptMismatch`).
- Tests write the executor's transaction by hand (OO-2b's); only the grant-receipt trigger is off in those test databases.
- The counterparty wall is held first by storage's company-scoped foreign key; the test bypasses it for one write to
  observe the kernel's own wall. The payable tenant (company-owned Supplier, series start 1000) has its own database.
- 30 inherited controls on text 0142 redefines now mutate 0142's copy. Two test-message commits follow the claimed head.
- `stock-ledger-gates` dates its `opening` origin-claim probe C (rule 2b would refuse it first otherwise).
- Amendment 19: own currency only until GL-CLOSE-FX FX-1. Pre-tenant (ADR-0066): additive; a refusal is a re-baseline.

## Controls (`test/evidence/OO-1.expected-red.json`, 20, all killed and restored locally)
- -> 1 payable-side; 2 opening-control-admission, control-role-subledger, opening-counter; 3 opening-date, sealed; 4
  carry-in-required; 5 adopt-confirmed, already-carried; 6 pre-seal-void (2 kills), pre-seal-release, adopted-void-tax;
  7 source-key (2), number-per-supplier; 8 stored-company, counterparty-company; 9 series-range (2), below-series-start,
  cutover-not-reached; bridge plannable-bridge (unit).
- Inherited: 30 retargeted at 0142 (ACCOUNTING-1-s1a-i/ii, G12-s1, X2, X21, X22) plus ACCT-DOC-CORE 4 and OO-2a 5 all
  reproduced; the void-path and deferred-check ones, CORE and OO-2a re-run on the fix round (13/13).
## Gates
- Local (Node 22.23.5) on the head: typecheck, eslint (full), prettier (full), `regen-shared --check`; schema snapshot
  regenerated with 0142 (fresh-tenant replay unchanged). check-records: no OO-1 claim finding but CORE's merged paths.
- PostgreSQL (sandbox recipe): `open-item-carry-in` 10/10 in about 90 s, two databases (postgres-57, estimate 180 s; shard
  480 of 480); re-run green: open-item posting/issue-apply/items/taxed/payable, ledger journal-core/document-post/
  books-by-hand/cost-objects, stock-ledger-gates.
- `test:unit` on the head: 1562/1562; rental-customize-discovery sandbox compiles 22-28 s under the unchanged 90 s limit.
  Architecture: test-reachability, tenant-completeness, expected-red-live-target green.
## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/open-item-carry-in.test.ts` (about 90 s): ten
   journeys green: INV-71 120.00 posts Dr AR / Cr Opening on 2026-01-14; the stranded payment refuses then applies after adopt.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/OO-1.expected-red.json`: twenty reds, each restored.
## Filed
- OO-2b: same-request-key replay is the executor's; remove the plannable bridge when the carry-in executes.
- OO-4: red 12 (no tax leg) on a taxed built-in type; here the entry has two lines by construction.
- `scaleExceedsCurrency` cannot be reached on this catalog (every currency has minor unit 2, money fields scale 2).
```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OO-1","base":"c0fafdb27e49e9c979fe137a7e7563c1a15ff026","head":"db7ee8975f1fd1b7b4dc4742b35dee1f0a8e2ba6","changedPaths":["db/migrations/0151_open_item_carry_in.sql","db/schema.snapshot.json","docs/execution/packets/OO-1.md","packages/postgres-provider/src/composed-application-runtime.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ACCOUNTING-1-s1a-i.expected-red.json","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/OO-1.expected-red.json","test/evidence/X2-POSTING-WORKFLOWS.expected-red.json","test/evidence/X21-S1-COST-OBJECT.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/helpers/open-item-fixture.ts","test/postgres/open-item-carry-in.test.ts","test/postgres/open-item-posting.test.ts","test/postgres/stock-ledger-gates.test.ts","test/unit/open-item-carry-in.test.ts"],"symbols":[]}
```
