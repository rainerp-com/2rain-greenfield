# OPENING-OPEN-ITEMS · Unpaid invoices and bills from the old system enter the books at cut-over

Design only. No code, no migration, no tests. Written 2026-12-11 on `origin/packet/TRAIN-3` (`P/` =
`packages/postgres-provider/src/`, `M/` = `db/migrations/`). Packet record: `docs/execution/packets/OPENING-OPEN-ITEMS-DESIGN.md`.
Charter: ACCT-DOC-POSTING design read (`origin/packet/ACCT-DOC-POSTING-DESIGN` `ec3ea7902`,
`docs/execution/reviews/ACCT-DOC-POSTING-DESIGN-design-read.md`) amendment 22 ("opening open items, ADR-0093 section 8,
needed before the first customer"), amendment 18 and the stranded-payment gap in its section 2.
Inputs: `AGENTS.md`, `mission-cadence`, ADR-0093 §3, §6, §7, §8, the ACCT-DOC-POSTING note, migrations 0074, 0083, 0093,
0102, 0103, and the earlier designs this note **consolidates and supersedes for open items**: `docs/design-notes/ONBOARDING-IMPORT-1.md`
§"Opening positions belong to their writers" and S4, `docs/design-notes/LEDGER-REPORTS-1.md` §"Open AR/AP travel as items"
(:91-97), and `docs/design-notes/INTEGRATIONS.md` §4.2 and INT-7 on `origin/packet/INTEGRATIONS-DESIGN` (`936b01f8f`).
No AI-IMPORT-DESIGN branch was pushed when this was written; its seam is stated from the charter (§9).

Classification: **Critical** (money, the journal writer, the open-item kernel, one migration per kernel slice).

## 0. In plain words, for the owner

A business that moves onto 2rain arrives owing and being owed money: customers who have not paid yet, bills not yet
paid, a customer who paid in advance. Those amounts live in the old system. On the **cut-over day** (the last day in
the old system; the books start the next day) each unpaid invoice and bill is brought in **once**, as an
**opening item**: the customer, the old invoice number exactly as the customer knows it, the original date and due
date, and **what was still owed** that evening. Each one makes a small journal entry dated the cut-over day:
receivables up, "opening balance equity" down (bills the other way round). No sales, no tax, no expense is counted
again: that happened in the old books.

After that, the opening items are ordinary invoices and bills. A customer's payment next week applies to INV-71 like
any other payment; aging shows it by its original due date; a statement lists it.

When everything is in, the owner (with the accountant) **seals the cut-over**: 2rain checks to the cent that the
opening items add up to the old system's receivables and payables totals, that "opening balance equity" nets to zero
once the other opening balances are in, and then closes the books through the cut-over day. After the seal nothing
more can be dated on or before the cut-over day.

## 1. What exists today (cited)

- **Books start.** One civil date per company, confirmation-class, `platform.ledger_apply_books_start`
  (`M/0074_ledger_books_by_hand.sql:428`); it cannot move once any journal entry exists (`ledger.booksStartLocked`,
  `0074:156-165`).
- **The writer** `north_star_internal.ledger_write_entry`, latest `M/0103_ledger_stock_gates.sql:21`: one call per
  transaction (`:36-37`); books not started, closed-through and before-books-start refusals, with `opening` the only
  kind that may precede books start (`:72-74`); `manual` and `opening` lines **refuse every control role**
  (`:94-95`); `posting` lines may touch receivable/payable only for reason codes `openItem.issue`/`openItem.void`
  (`:102-107`); a void mirrors the original stored lines (`:40-51`).
- **Opening journal not built.** The document post raises `ledger.openingNotYet` for the opening kind
  (`M/0102_ledger_cost_objects.sql:312`). LEDGER-REPORTS-1 (X36) owns lifting it for the non-control opening entry;
  INTEGRATIONS INT-7 proposes the same lift for a bound cut-over run.
- **Open-item posting.** Dispatcher `platform.open_item_post` (`0102:573`), internal body `0102:430`. An issue dated
  before books start refuses (`0102:541`, plan `0103:215`). If books are not started at all the issue is disposed
  `booksNotStarted` with no entry (`0102:542`). A void of an issue that never posted refuses
  `openItemPost.voidBeforeBooks` (`0102:545`); a posted void is dated `greatest(today, original)` (`0102:539`).
- **Dispositions** (`M/0083_ledger_open_item_post.sql:127-144`): reason `openItem.issue | openItem.void` (`:133`),
  `not_posted` in `undeclared | booksNotStarted | zeroTotal` (`:137`), one per grant. Entry key
  `ledger_entries_open_item_key` on posting entries (`:123-125`).
- **Apply** posts nothing (the payment's own issue already moved the control account) but its deferred check refuses
  when the two ends differ in "issue posted or not": `openItemPost.unpostedEnd` (`0083:318-328`).
- **The open-item core** (`P/open-item-capability-executor.ts:63-82`): issue, apply, void, unapply over the release's
  generated tables, naming no type. Numbers are gap-free per company and series (`M/0076_open_items.sql:124-156`);
  allocation is tied to an issue grant (`0076:178-200`).
- **Import channel.** Capability operations are refused on `IMPORT` unless the executor sets
  `joinsRecordWriterContext` (`packages/runtime/src/semantic-operation-gateway.ts:667,1693`); none does today.
- **Close.** `north_star_internal.ledger_set_closed_through` exists (`M/0071_ledger_journal_core.sql:273`); the close
  and reopen operations (ACCT-CLOSE-1) are not built.

**The gap, stated once.** ADR-0093 §8 says items open on books start "post through an opening rule declared by the
subledger owner". Nothing implements it, and the two existing doors are both shut on purpose: an ordinary issue
dated before books start refuses, and an opening entry may not touch a control account. So today (a) an old unpaid
invoice cannot enter the books at all, and (b) the design read's **stranded payment**: an invoice issued while books
were not started is disposed `booksNotStarted`; after books start its payment posts, and apply refuses
`unpostedEnd`; the invoice can never be paid or voided (`voidBeforeBooks`).

## 2. What an opening item IS (the generic block)

**An opening item is an ordinary record of a declared open-item type, created directly in state open by a
carry-in operation, whose posted position is one `opening` journal entry dated the cut-over day.** It is not a
second document family, not a journal line, not a special "opening invoice" type. It works for every type that
declares `openItems` (built-in Sales/Purchasing after ACCT-DOC S1/S2, and any Customize type) by canonical ID.

| Field | Where it lives | Rule |
|---|---|---|
| Counterparty | the type's `counterpartyRelationId` | same company, not archived |
| Number | the type's `numberFieldId` | the **legacy number verbatim** (D3); not drawn from the series |
| Document date, due date | `documentDateFieldId`, `dueDateFieldId` | original dates; document date **before books start** |
| Currency | `currencyFieldId` | create-only; scale ≤ currency minor unit |
| Total, subtotal, balance | `totalFieldId`, `subtotalFieldId`, `balanceFieldId` | all = **outstanding at cut-over** (D2); applied 0 |
| Lines | none | a carried item has no lines and no tax evidence |
| Original gross (evidence) | new optional declared field | shown on review and detail; never posted |

**Declaration.** `openItems[i].carryIn` (optional, schema v7):
`{ operationId, legacyGrossFieldId? }`. The compiler emits one operation with binding `openItem.carryIn/v1`,
confirmation `humanRequired`, capability `northstar.openitem:capability.open_item_carry_in`. A type may declare
`carryIn` only if it also has an `openItemPostings` rule (so a later void has a rule identity to cite); otherwise
compile refuses `openItem.carryInWithoutPosting`. Customize member: `declareOpenItemCarryIn` beside
`declareOpenItem` (`packages/customization/src/apply.ts:369`). First-party packages declare it in the same shape.

**Two modes, one operation.**
- *Create* (the normal case): builds the record from the input above and posts it.
- *Adopt* (the stranded-payment fix): targets an **existing** issued record of the same type whose issue
  disposition is `booksNotStarted` and whose document date is before books start; input `outstanding` must equal its
  current balance exactly. Its number is kept (it was issued in 2rain).

**Posting.** One entry per item, kind `opening`, reason `openItem.carryIn`, dated **C = books start − 1** (D1):

| Item | Lines |
|---|---|
| receivable, debit side (unpaid invoice) | Dr receivable / Cr opening_balance, outstanding |
| receivable, credit side (unapplied customer payment or credit) | Dr opening_balance / Cr receivable |
| payable, debit side (unpaid bill) | Dr opening_balance / Cr payable |
| payable, credit side (unapplied vendor payment or credit) | Dr payable / Cr opening_balance |

The control role comes from `direction`, the side from `side`, the counter role is always `opening_balance`. Roles
resolve through the company map exactly as `open_item_post_plan` does (`0103:253-265`: binding, then the single
active account, `ledger.unmappedRole` / `ledger.ambiguousRole` / `ledger.accountInactive`). No tax leg, ever.

**After carry-in the item is ordinary.** Apply, unapply, void and credit use the existing core. Payments and credits
issued after books start post under their own rules; apply moves nothing in the GL. ADR-0093 §8's "live desired
position" therefore needs no difference poster here: every later change is itself a posted document, and the only
change to the carried item itself, void, mirrors its whole entry.

## 3. Data model and migration

Kernel migration (slice OO-1), names no first-party entity (PRESS011):

```
platform.ledger_cutovers            (tenant, env, company) PK; books_start date; cutover_day date
                                    GENERATED (books_start - 1); sealed_at, sealed_grant_id, residual jsonb NULL
                                    -- one per company; created by books start; RLS forced; no DELETE path
platform.open_item_carry_ins        (tenant, env, entity_id, record_id) PK; company_id; mode ('create'|'adopt');
                                    legacy_number text, legacy_folded text; document_date, due_date; currency;
                                    outstanding bigint (minor units, > 0); legacy_gross bigint NULL;
                                    source_key text NULL; grant_id UNIQUE; entry_id NOT NULL
                                    UNIQUE (tenant, env, company, entity_id, legacy_folded)
                                    UNIQUE (tenant, env, company, source_key) WHERE source_key IS NOT NULL
                                    immutable (open_item_number_immutable trigger), FK entry -> ledger_entries
open_item_post_dispositions.reason_code CHECK += 'openItem.carryIn'   -- always with entry_id
ledger_entries_carry_in_key UNIQUE (tenant, env, company, source_type_id, record_id)
                                    WHERE entry_kind = 'opening' AND reason_code = 'openItem.carryIn'
```

Function changes, all in the same migration:

1. `platform.open_item_carry_in(grant_key, released, operation, item_id)`: the only caller that passes reason
   `openItem.carryIn`. Grant consumed once and bound to release, operation, record and principal (as `0102:443-447`).
   Company read from the stored header row `FOR NO KEY UPDATE` (as `0102:458-461`), never from input.
2. `ledger_write_entry`: (a) `opening` lines may touch a control role **only** when `reasonCode = 'openItem.carryIn'`
   and the role matches the account's subledger (receivable↔customer, payable↔supplier); (b) `opening` entries must
   be dated exactly `books_start - 1` (`ledger.openingDateRefused`); (c) `opening` entries refuse once the company's
   cut-over is sealed (`ledger.cutoverSealed`). (b) and (c) bind X36's future opening journal too (seam §9).
3. Deferred check `open_item_verify_post` (`0083:312-331`): a carry-in grant needs its disposition; the "end is
   posted" predicate becomes "has an `openItem.issue` **or** `openItem.carryIn` disposition with an entry"; an end
   whose issue is `booksNotStarted` while books have started now refuses by name `openItemPost.carryInRequired`
   (amendment 18's plain refusal: "Bring this item into the books first: Opening balances").
4. Void in `north_star_internal.open_item_post` (`0102:530-547`): when the issue did not post and a carry-in exists,
   the original is the carry-in entry (mirror: Dr opening_balance / Cr receivable for an invoice). Dated
   `greatest(today, C)` once sealed; **dated C while unsealed** (a correction before the seal keeps the trial
   balance at C true). Tax withdrawal on a carried item is a no-op, never a refusal.
5. `open_item_allocate_number` (`0076:178`): refuses a series number equal (case-folded) to a carried legacy number
   in the same company and type (`openItem.numberCollision`); the carry-in refuses the mirror case.

Seal migration (slice OO-3): `platform.ledger_cutover_controls` (tenant, env, company, currency, direction) PK;
`declared bigint` (old system's control balance at C, minor units, signed by normal balance); `source_label text`;
`evidence_digest text` (the old report's bytes, from the import artifact or an upload); grant_id. Operations
`ledger_apply_cutover_control_put` and `ledger_apply_cutover_seal`, both confirmation-class in 0074's shape. The
books-start operation creates the `ledger_cutovers` row and gains guard 6 (§5).

**Lock order** (extends ADR-0093 §6): carry-in: grant; release pointer FOR SHARE; policy epoch FOR SHARE;
counterparty advisory lock (open-item core order, `0076:7-9`); item header FOR NO KEY UPDATE; company master row FOR
SHARE; **cut-over row FOR SHARE**; then the journal order. Seal: grant; release; epoch; company master row FOR SHARE;
**cut-over row FOR UPDATE** (waits for every in-flight carry-in); then the company closed-through row FOR UPDATE.
No writer takes the cut-over row after the company closed-through row, so the order stays acyclic.

**Pre-tenant (ADR-0066).** Nothing is migrated or back-filled. The migrations only add; the demo seed gains a
cut-over journey (OO-4). A refused storage transition is a re-baseline.

## 4. Invariants, to the cent

Per company, currency and direction; amounts in integer minor units; C = books start − 1.

- **I1 Opening items equal the old control balance.** At seal:
  Σ signed `outstanding` of carry-ins not voided at C = `declared` for that (currency, direction), exactly. Signed:
  debit-side receivable +, credit-side receivable −; payable mirrored. Every currency with a carry-in has a declared
  control; a declared control with no carry-ins must be zero.
- **I2 The GL agrees at C.** The receivable (payable) control accounts' balance from entries dated ≤ C equals I1's
  sum. Holds by construction (one entry per carry-in, pre-seal void dated C); the seal re-reads both and refuses on
  any difference, so a bypassing writer is caught.
- **I3 The trial balance at C balances and opening equity clears.** Each entry is balanced (writer). In the home
  currency, the `opening_balance` balance at C must be zero once X36's non-control opening entry is posted, or equal
  an exact residual the person acknowledges in the seal grant (D8). Other currencies: residual listed, no FX (D9).
- **I4 Nothing dated before books start posts later.** (a) Ordinary issues dated before books start keep refusing
  (`0102:541`); (b) the only pre-start entries are `opening`, dated exactly C; (c) after seal, carry-ins and opening
  entries refuse, and the seal sets closed-through ≥ C, so every writer path refuses an entry dated ≤ C
  (`0103:73`); (d) a void of a carried item after seal is dated ≥ books start.
- **I5 One entry per item.** Unique carry-in key per (company, type, record); unique legacy number per (company,
  type); unique source key per company; a replay returns the first receipt.
- **I6 Aging equals the control, forever.** After seal, for any day D ≥ C: control balance through D = Σ signed
  balances of the type's posted open items through D. Guarded by: apply refuses unposted ends (`carryInRequired`);
  adopt requires `outstanding` = current balance; unapply refuses an application created before the item's carry-in
  (`openItem.preStartApplication`); no item stays `booksNotStarted` with a balance at seal (guard 5).
- **I7 Company wall.** Company from the stored row; counterparty in the same company; a principal scoped to A cannot
  carry into B; seal reads only its company.

Worked example (CAD, books start 2027-01-15, C = 2027-01-14):

| Old system at C | Carry-in | Entry dated 2027-01-14 |
|---|---|---|
| INV-71, gross 150.00, 30.00 paid | outstanding 120.00 | Dr AR 120.00 / Cr Opening 120.00 |
| INV-82 | 80.00 | Dr AR 80.00 / Cr Opening 80.00 |
| PMT-9 unapplied | 25.00 credit side | Dr Opening 25.00 / Cr AR 25.00 |
| BILL-A (supplier) | 70.00 | Dr Opening 70.00 / Cr AP 70.00 |
| X36 non-control entry | — | Dr Bank 300.00, Dr Opening 105.00 / Cr Loan 100.00, Cr Owner equity 305.00 |

Declared controls: AR 175.00, AP 70.00. Seal: I1 175.00 = 175.00 and 70.00 = 70.00; opening equity
−120 −80 +25 +70 +105 = 0.00; trial balance at C: debits 475.00 = credits 475.00. Closed through 2027-01-14.
Then 2027-01-20, payment 50.00 on INV-71: Dr Undeposited 50.00 / Cr AR 50.00; aging 70.00 + 80.00 − 25.00 = 125.00 =
AR. 2027-02-03, INV-82 voided (never owed): Dr Opening 80.00 / Cr AR 80.00 dated 2027-02-03; AR 45.00 = aging.

## 5. Refusals (named; every one leaves zero records, entries and receipts)

| Code | When |
|---|---|
| `ledger.booksNotStarted` | carry-in or control put with no books start |
| `ledger.cutoverSealed` | carry-in, control put or any `opening` entry after seal |
| `openItemCarryIn.dateNotBeforeStart` | document date ≥ books start |
| `openItemCarryIn.amountNotPositive` | outstanding ≤ 0 |
| `openItemCarryIn.exceedsGross` | legacy gross given and outstanding > gross |
| `openItemCarryIn.legacyNumberTaken` / `openItem.numberCollision` | duplicate legacy number (case-folded) / clash with the series |
| `openItemCarryIn.undeclared` | the type has no `carryIn` binding or no posting rule |
| `openItemCarryIn.counterpartyUnavailable` | counterparty archived or in another company |
| `openItemCarryIn.alreadyPosted` / `openItemCarryIn.adoptMismatch` | adopt of an item whose issue posted / outstanding ≠ current balance |
| `openItemPost.scaleExceedsCurrency`, `ledger.unknownCurrency` | e.g. CAD 120.005 |
| `ledger.unmappedRole`, `ledger.ambiguousRole`, `ledger.accountInactive` | control or opening_balance unresolvable |
| `ledger.closedBooks` | C already closed by another path |
| `ledger.controlRoleRefused` | manual or opening draft line on a control account (unchanged) |
| `ledger.openingDateRefused` | an `opening` entry dated other than C |
| `openItemPost.carryInRequired` | apply or void touching a `booksNotStarted` end after books start |
| `openItem.preStartApplication` | unapply of an application created before the item's carry-in |
| `ledger.booksStartAfterIssued` (guard 6) | books start S proposed while a `booksNotStarted` item dated ≥ S exists |
| `ledgerCutover.controlMismatch: <cur> <dir> <declared> <carried>` | I1 fails |
| `ledgerCutover.glMismatch` | I2 fails |
| `ledgerCutover.openingResidual: <cur> <amount>` | I3 fails and the residual is not acknowledged exactly |
| `ledgerCutover.undeclaredCurrency` | a carry-in currency has no declared control |
| `ledgerCutover.unadoptedItems: <n>` (guard 5) | `booksNotStarted` items dated < S with a balance remain |

## 6. Tests and expected-red controls

One discriminating red per silent-harm claim (AGENTS §5). Each runs on a **tenant-named fixture type** first; OO-4
re-runs 1, 2, 6, 7 and 12 on the shipped built-in invoice and bill.

| # | Remove this protection | Observation that must turn red |
|---|---|---|
| 1 | Seal's I1 comparison | Declared 175.00, carried 174.99 (one item 79.99): seal must refuse `controlMismatch` naming CAD receivable 17500 17499 |
| 2 | Writer's `opening` control admission narrowed to `openItem.carryIn` | A manual opening draft with a line on the AR account must refuse `controlRoleRefused`; journal unchanged |
| 3 | `opening` dated exactly C | An opening entry dated 2025-03-01 must refuse `openingDateRefused` |
| 4 | Writer's sealed check | After seal, a carry-in (and an X36 opening draft) must refuse; AR at C stays 175.00 |
| 5 | Seal's closed-through step | After seal, a manual entry dated C must refuse `closedBooks` |
| 6 | `carryInRequired` (treat `booksNotStarted` as posted) | Stranded journey: invoice issued with no books start, books start set, payment 40.00 posted: apply must refuse by name; AR = aging |
| 7 | Adopt's balance equality | Adopt a stranded 100.00 invoice (balance 60.00 after a pre-start payment) with outstanding 100.00: must refuse; then 60.00 succeeds and AR = 60.00 |
| 8 | Pre-seal void dated C | Carry 120.00 and 80.00, void the 80.00 before seal: AR at C must be 120.00 and seal with declared 120.00 must pass |
| 9 | Unique legacy number / source key | Two concurrent carry-ins of INV-71 (different request keys, same source key): exactly one item, one entry, AR 120.00 |
| 10 | Stored-company read | Principal scoped to A carries into B's record ID / with B's counterparty: refuse; B's journal and items unchanged |
| 11 | `preStartApplication` | Adopted invoice with a pre-start application of 40.00: unapply must refuse; AR = aging |
| 12 | No tax leg | A carry-in on a type with `documentTaxes` must post exactly two lines; void withdraws no assessment and succeeds |
| 13 | Guard 6 | Issue an item dated 2027-01-20 with no books start, then propose books start 2027-01-15: must refuse |
| 14 | Guard 5 | Seal with one unadopted 60.00 pre-start item must refuse `unadoptedItems: 1` |
| 15 | I3 residual | Seal without X36 entry: refuse `openingResidual: CAD 10500`; acknowledge 104.99: refuse; acknowledge 105.00: seals |
| 16 | Exact money | Carry-ins 0.10, 0.10, 0.11 against declared 0.31 seal; CAD 120.005 refuses scale; 90071992547409.93 persists 9007199254740993 |

Plain tests (not controls): the worked example end to end; aging shows carried items by original due date with
"Carried in" and the legacy gross; replay returns the first receipt; the coverage count (ACCT-DOC S0) counts
carry-in dispositions as posted; a credit-side carry-in applies to a later invoice.

## 7. Packets (each about one day; all Critical and serial with every posting-kernel lane)

| Packet | Content | Migration | Depends on |
|---|---|---|---|
| **OO-1 CARRYIN-KERNEL** | §3 tables, writer admissions (a)-(c), dispositions reason, deferred-check predicate and `carryInRequired`, void mirror and dating, number collision; SQL-level reds 2, 3, 4, 6, 8, 9, 10, 12 on a fixture | one | ACCT-DOC-CORE landed (both replace `open_item_verify_post` and the void path); a train slot |
| **OO-2 CARRYIN-OPERATION** | schema v7 `carryIn`, compiler binding `openItem.carryIn/v1`, `declareOpenItemCarryIn`, executor kind `carryIn` (create and adopt) with review preview, `preStartApplication` in unapply, `joinsRecordWriterContext` on the carry-in executor, capability-children entry (assistant prepares, person confirms); reds 7, 11 | none (reader rungs) | OO-1 |
| **OO-3 CUTOVER-SEAL** | controls table, control put and seal operations, books-start row creation and guard 6, the Cut-over panel on the company page (declared vs carried vs GL per currency, residual, unadopted count); reds 1, 5, 13, 14, 15, 16 | one | OO-2 |
| **OO-4 CARRYIN-FIRST-PARTY** | built-in invoice, customer payment, bill and vendor payment declare `carryIn`; aging and statement labels; demo seed cut-over journey; re-run reds on the shipped release | none | OO-3, ACCT-DOC-RECEIVABLES (S1) and ACCT-DOC-PAYABLES (S2) |

OO-1 to OO-3 need no first-party conversion and can land in ACCT-DOC wave 2/3's gaps, but never alongside a lane that
edits `open_item_post`, `ledger_write_entry` or `open_item_verify_post`. Before the first customer: OO-1..OO-4, X36's
opening journal, and the import binding (§9).

## 8. Owner and accountant decisions (Recommended choice first)

- **D1 Date of opening entries.** *Recommended:* the cut-over day C = books start − 1, for carry-ins and X36 alike, so
  the trial balance "as at C" is the old system's, and the first month's reports show openings as brought forward,
  not as activity. Alternative: books start day (ONBOARDING-IMPORT-1's earlier wording; this note supersedes it).
  ACCOUNTANT to confirm.
- **D2 What is carried.** *Recommended:* only the amount still owed; original gross kept as evidence. Replaying the
  original and its payments would count sales and tax twice.
- **D3 Numbers.** *Recommended:* the old number verbatim, unique per company and type, never drawn from the new series
  (the customer's remittance says INV-71); the new series refuses a colliding number. Owner may instead start the new
  series with a different prefix.
- **D4 Unapplied payments and credits at cut-over.** *Recommended:* carried as credit-side items, not netted into
  invoices, so the customer's statement shows them.
- **D5 Tax.** *Recommended:* no tax on a carry-in; a later credit note against a carried invoice is an ordinary credit
  whose tax code the person chooses (may be "no tax"). ACCOUNTANT: GST/PST adjustment for credits on pre-start
  invoices; bad-debt relief.
- **D6 Void after seal.** *Recommended:* void means "this was never owed" and posts Dr/Cr opening balance equity on its
  day; a write-off is a credit note to a bad-debt expense account. ACCOUNTANT to confirm.
- **D7 The seal is one-way.** *Recommended:* no unseal; mistakes found later are corrected with dated documents or
  journals in open periods. One-way door: owner rules.
- **D8 Opening-equity residual.** *Recommended:* seal refuses a non-zero home-currency residual unless the person
  acknowledges the exact amount; the residual is shown on the company page until an accountant journal clears it.
- **D9 Foreign currency.** *Recommended:* carry in each item's own currency; tie out per currency against the old
  system's aging in that currency; no FX revaluation (the ledger keeps currencies apart). ACCOUNTANT: home-currency
  equivalent of foreign AR/AP at cut-over.
- **D10 Aging basis.** *Recommended:* original due date.
- **D11 Who confirms.** A person confirms each carry-in (kernel, `0083:159`); an import job's single decision over a
  reviewed, ordered list is ONBOARDING-IMPORT's pattern. The assistant may prepare, not confirm.

## 9. Seams (who owns what)

- **AI-IMPORT (parallel design):** reads the old system's files (aging reports, trial balance, invoice lists), proposes
  the column-to-field mapping, the type per row (invoice / payment / bill), the counterparty match, and the declared
  control totals with the evidence digest. It **produces** carry-in and control-put invocations for review; it never
  writes the journal and never decides an amount the person has not seen.
- **ONBOARDING-IMPORT S4:** runs those invocations as one job: dry run with every refusal of §5 by row, one
  transaction per item (the writer's one-call rule), one human decision bound to the ordered list, resume by source
  key. Needs OO-2's `joinsRecordWriterContext`.
- **INTEGRATIONS INT-7 (QBO history):** its "open invoices and bills as residuals ... Dr AR / Cr clearing on the
  cutover date" becomes **this carry-in, dated C, against `opening_balance`**; its control totals come from QBO's
  TrialBalance and aging; ADR-0093 §7's QBO A/R-A/P clearing acknowledgment stays INT-7's and is shown in the seal
  review for an external destination.
- **X36 / LEDGER-REPORTS-1:** owns the non-control opening journal (lifting `ledger.openingNotYet`). It inherits D1's
  date and the seal (writer rules 2(b), 2(c)), and must post before the seal for I3 to hold without acknowledgment.
- **ACCT-DOC S0 coverage:** counts carry-in dispositions as posted; `booksNotStarted` items before start show
  "needs carry-in".
- **ACCT-CLOSE-1:** reopen may lower closed-through below C, but the sealed flag still refuses opening entries.

## 10. STOP items

1. D7 (seal one-way) and D1 (date) are owner/accountant rulings before OO-3 builds; OO-1 builds D1 as recommended.
2. A first tenant before OO-4: its built-in documents cannot carry in. STOP and schedule OO-4 with ACCT-DOC S1/S2.
3. A lane that needs two writer calls in one carry-in transaction stops (one item, one entry).
4. Any change that makes the migration or the seal name a first-party entity stops (PRESS011).
