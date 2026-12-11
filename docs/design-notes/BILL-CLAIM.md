# BILL-CLAIM · A supplier bill's stock lines clear the receipt they pay for

Design only. No code, no migration, no tests. Written 2026-12-11 on `packet/BILL-CLAIM-DESIGN`, cut from
`origin/packet/TRAIN-3` `5ea65f0fd` (migration top `0140`). `P/` = `packages/postgres-provider/src/`,
`M/` = `db/migrations/`, `C/` = `packages/canonical-model/src/`. Packet record:
`docs/execution/packets/BILL-CLAIM-DESIGN.md`. Charter: amendment 22 of the ACCT-DOC-POSTING design read
(`origin/packet/ACCT-DOC-POSTING-DESIGN` `ec3ea7902`, `docs/execution/reviews/ACCT-DOC-POSTING-DESIGN-design-read.md`),
which also fixes amendment 9 (the stock-bill guard) and Q5 (stock bills wait for this issuer).

Inputs read: `AGENTS.md`; `mission-cadence` (the design skill); the kernel note
`docs/architecture/posting-kernel-guarantees.md`; ADR-0093 (§3 and its 2026-11-29 amendment, lines 105-112, 423-425);
`M/0102`, `M/0103`, `M/0104`; X22 (`docs/design-notes/X22-INVENTORY-POST-BIND.md`, "The supplier bill clears the
receipt", amendments A7-A10, A12, A14, Q3); records `X22-S1A-GATES`, `X22-S1B-RAILS`; and the two designs written in
parallel, re-fetched before finishing: INV-VALUATION (note `2dd62ca90`; design read and orchestrator ruling
`e067cad8f`, "IV" and "IV read" below) and PROCURE-TO-PAY (note `c142333af`; design read and ruling `820050a6c`,
"P2P" and "P2P read" below). §2.1 lists what those two reads changed here.

Classification: **Critical** (money, the ledger writer's claim check, the open-item issue path, migrations).

## 0. In plain words, for the owner

A business that turned on stock accounting gets a journal entry when goods arrive: stock goes up, and a holding
account called **"Received, not billed"** (GRNI) records that the supplier will send a bill. Today, when that bill
arrives, the app **refuses to post it**: a stock line may not go to an expense account in such a company (it would
count the goods twice), and nothing yet knows how to post it against the receipt.

After this design, each stock line on the bill names the receipt line it pays for (the matching P2P already designs).
Issuing the bill then:

- **empties the holding account** for exactly the share of the receipt the bill covers; when the receipt is fully
  billed, the holding account for it is back to **0.00**;
- posts the **difference** between what the supplier charged (plus any tax you cannot recover, such as BC PST) and
  what the receipt was valued at to one **Purchase price variance** account, once, in the same entry;
- leaves the stock value alone: the stock was valued at receipt and stays so.

The review screen shows all of it before a person confirms ("Clears receipt R-1: 6 of 10 · GRNI 48.00 · price
variance 4.32"). Voiding the bill puts back exactly what it took, so a corrected bill can be issued. A business that
does not use stock accounting sees no change.

## 1. What exists today (cited)

- **The writer refuses unclaimed stock accounts.** `ledger_origin_accounts` (`M/0103:4`) lists each enrolled
  company's designated inventory-asset and clearing accounts. The writer refuses any line on a designated account,
  either side, unless `north_star_internal.ledger_claimed_origins` has a row for (tenant, environment, company,
  release, **current transaction**, entry digest, original entry) (`M/0103:119-126`). That view is an **empty stub**
  (`M/0103:15-18`): "Only the stock adapter will project a locked obligation or clearing entitlement and its consumed
  grant here."
- **The payable plan refuses stock counters.** `open_item_post_plan` (`M/0103:196`) refuses an inventory-asset or
  cost-of-sales line on a payable document in every company (`:220-222`, `openItemPost.directStockCounter`). Line
  roles come from a declared line-role field limited to `allowedRoleIds` (`:223-225`; `C/open-item-schema.ts:67`).
  Non-recoverable input tax is folded into its line's cost from frozen allocations (`:231-239,243-249`).
- **One writer call per transaction** (`M/0103:36-38`). The issue/v2 dispatcher is `platform.open_item_post`
  (`M/0102:573`); every void goes to the internal body (`M/0102:430`), which calls the writer with the original entry
  and lets it derive the mirror (`M/0102:539,565-568`, writer `M/0103:40-51`).
- **Enrolment exists; valued receipts do not.** `stock_accounting_companies` holds each enrolled company's asset and
  clearing accounts (`M/0104:2`; clearing must be role `accrued_liability`, `:110-112`). In an enrolled company every
  non-transfer stock posting is refused `stockAccounting.valuedRefused` (`M/0104:142-150`). So today **no receipt in
  an enrolled company posts, no entitlement exists, and no bill can claim one**.
- **The accepted rule.** ADR-0093 §3 as amended 2026-11-29 (line 424): "A matched bill may debit only the original
  clearing entitlement for its exact base plus frozen non-recoverable tax, including PST/RST. A difference requires
  separate confirmed resolution." X22 Q3 made v1 an exact one-to-one match; X22 A12 demands a variance exit "before
  matching ships".
- **No price-variance role.** The role list in `M/0071`..`M/0103` has `accrued_liability`, `inventory_asset`,
  `cost_of_sales`, `expense`, `other_expense`, no purchase price variance. IV P2 proposes one (IV §5, ★).
- **Stock or not.** The first-party item carries an inventory policy (stocked / non-stocked; "unset reads as stocked",
  `packages/domain/src/catalog/definition.ts:34,72-75,358-369`). No generic code reads it.

## 2. Who owns what (the seams), and one ownership correction

| Piece | Owner | What this note needs from it |
| --- | --- | --- |
| Receipt cost; the receipt entry (Dr inventory / Cr GRNI); **creating** one clearing entitlement per posted receipt movement with its stored account, amount, quantity (X22 A7); retiring it on full receipt reversal | **IV P3** (INV-BOOKS-RECEIVE) | The entitlement row shape in §4.1, and a claims view that is a union (§4.3) |
| The purchase-price-variance role and starter account | **IV P2** (LEDGER-STARTER-3) | Role ID `purchase_price_variance`, expense class |
| Moving average / FIFO pools never read a bill price (IV D5) | **IV** engine | Nothing; a control here proves it (§7, R6) |
| Which receipt movement a bill line clears; quantity caps; tolerance and the held bill; landed cost; returns and credits | **P2P-1/2/3/6/9** | P2P-3's **match row**: bill line → receipt movement, recorded once; this note reads it and never re-derives it (P2P read amendment 11). P2P-2 is the single quantity bound (P2P read amendment 8). P2P-3 uses this note's relief for "expected" (D9) |
| The refusal half of the stock-bill guard (amendment 9) | **ACCT-DOC-CORE** | One stock-line predicate (§3.2), shared |
| Built-in Purchasing bill as a declared open item | **ACCT-DOC-PAYABLES (S2)** | BC-4 declares its stock lines |
| **How a bill's stock line posts against the receipt**: classification, relief, variance, claim, void, reads | **This note (BC-1..BC-5)** | — |

**Ownership correction (D1).** IV §8 lists **P14 INV-BOOKS-BILL** ("bill clears GRNI, PPV") and P2P §7 calls the same
thing "X22 lane 3". Both are this note. The work lives entirely on the bill side: the open-item issue and void path,
the payable plan, the writer's claim view and the stock-bill guard. Its hard prerequisites are ACCT-DOC-CORE and
P2P-3, not the costing engine. **Recommended: BILL-CLAIM owns it. IV drops P14 and points here. P2P keeps matching
and approval and posts nothing for stock lines.** P2P should not own it: P2P decides quantities and approvals, not
ledger legs. Folding it into ACCT-DOC-PAYABLES would push that already two-day slice past the branch rule.

### 2.1 Reconciled with the two design reads (re-fetched 2026-12-11)

- **IV read amendment 33** already recommends this split: P2P owns the match rule, tolerance and hold, and "P14 shrinks
  to the stock side (the GRNI claim issuer and the variance entry)". This note is that stock side. Its controls (a
  receipt claimed twice refuses; GRNI exactly zero after match; void then re-match restores) are R3, R7/I1 and R9.
- **IV read amendment 34** keeps "one bill line to one receipt entitlement, full quantity (X22 Q3)". D2 here
  recommends partial billing instead, because P2P allows partial receipts and bills and P2P-2 caps bills by received
  quantity. With full quantity only, a supplier that invoices one delivery on two invoices cannot be posted. **The
  orchestrator rules D2.** If it rules full quantity, BC-1 refuses `billClaim.partialRefused` when q ≠ Rq and
  relief is always A, and example B and R1 drop. Nothing else changes.
- **IV read amendment 34, D5** wants the variance shown in the issue review and confirmed, and approval above an
  owner threshold. This matches D3 + D9: the hold is P2P-3's, and the posting is here.
- **P2P read amendment 11**: the match row is the only record of which movement a bill line clears (§4.2 reads it).
  **Amendment 6**: bill, order and receipt currencies must match, and the expected price is net of discount. **Amendment
  22**: a charge declares `expense | capitalize`, and `capitalize` in an enrolled company stays a draft until IV V3 (D12).
- **IV ruling**: P2 mints `purchase_price_variance` once, and its merge waits for the owner's ratification of the role
  names. The owner has been asked D5 (difference to a variance account), which is this note's STOP 1.

## 3. The generic block

### 3.1 Declaration: `stockLines` on a payable posting rule

One optional member on a payable `openItemPostings` entry (`C/open-item-schema.ts:130-141`):

```
stockLines: {
  itemFieldId,            // the line's item reference (to the stock item entity of the movement facts)
  quantityFieldId,        // base-unit quantity on the line (v1: base unit only, D8)
  receiptLink: 'documentMatch:<matchId>'   // the P2P documentMatches entry whose match row (P2P-3) names the movement
}
```

- It names canonical IDs only. Generic SQL reads it from the release projection, as `M/0102:455-457` does for
  storage. No first-party entity is named (PRESS011).
- **Compile and activation rule (fail closed).** If a release declares a `stockAccounting/v1` binding, every payable
  posting whose line type references the stock item entity (the target of the movement facts' `itemId` column) must
  declare `stockLines`. Otherwise activation refuses `billClaim.declarationRequired`. Customize gets the member
  `declareStockLines` and an AI draft kind (BC-3).
- A company **not** enrolled ignores `stockLines`. The line posts to its own declared role, as today (ACCT-DOC Q5:
  "Purchases" on `role.expense`).

### 3.2 Which lines are stock lines (one predicate, shared with ACCT-DOC-CORE)

In an enrolled company, a payable line is a **stock line** if its receipt link is set, **or** its item is
stock-managed. An item is stock-managed if either of these holds:

- it has any `inventory_movement_facts` row in this company;
- it is not explicitly non-stock under the stock-accounting binding's declared item policy. The binding gains
  `itemPolicy: { fieldId, nonStockOptionIds }`, and an unset policy counts as stock, matching the catalog's "unset reads
  as stocked".

It is one SQL function, `north_star_internal.payable_stock_line(binding, company, line)`. ACCT-DOC-CORE uses it to
refuse (`openItemPost.stockLineExpense`: a stock line with an expense counter). BC-1 uses it to admit, through the
claim path only. **Recommended (D6):** ACCT-DOC-CORE builds this function as defined here. If it lands first with
another shape, BC-1 adopts that shape. If that shape cannot see a receipt link, BC-1 stops.

### 3.3 The pure arithmetic (`C/clearing-relief.ts`, shared with P2P-3's preview)

For an entitlement E with stored quantity `Q` and amount `A` (minor units, credit on clearing), live settled quantity
`Sq` and live settled amount `Sm`:

```
remainingQty   Rq = Q − Sq            remainingMinor Rm = A − Sm
relief(q)      c  = Rm                          if q = Rq        (the last units take the rest)
                  = roundHalfUp(Rm × q / Rq)    if 0 < q < Rq    (exact rational, one rounding)
lineCost       b  = line base minor + frozen non-recoverable tax minor of that line   (the plan's figure today)
variance       v  = b − c   = priceVariance (base − c) + taxVariance (non-recoverable tax)
```

`Rq = 0 ⇔ Rm = 0` always (§5, I2). A void restores the **stored** settlement, never a recomputed one.

### 3.4 What a stock line posts (enrolled company)

The bill's entry keeps the payable credit and the tax legs exactly as for any payable (`M/0103:240-268`). Each stock
line's own role is **not** used. In its place:

| Leg | Account | Side | Amount |
| --- | --- | --- | --- |
| Clearing | the entitlement's **stored** clearing account (not the current map, D5) | Dr | Σ c per account |
| Price variance | the company's `purchase_price_variance` account | Dr if Σ v > 0, Cr if < 0, absent if 0 | Σ v (net over the bill) |

Non-stock lines of the same bill (services, unlanded freight) post to their declared roles as today.

**Worked example A (CAD, BC, GST registered; PST 7% non-recoverable; tax rounded once per component per document,
ACCT-DOC Q3).**

- Receipt R-1, line L1: 10 filters at 8.00. IV P3 posts Dr Inventory 80.00 / Cr GRNI 80.00 and creates entitlement
  E1 (Q 10, A 8,000).
- Bill B-1: 6 filters at 8.15 = 48.90. GST 2.45 (2.445 rounded half up), PST 3.42 (3.423). Total 54.77.
  c = round(8,000 × 6/10) = 4,800. b = 4,890 + 342 = 5,232. v = 432 (price 90, tax 342).
  **Dr GRNI 48.00 · Dr Price variance 4.32 · Dr GST recoverable 2.45 · Cr Payable 54.77.** E1 left: 4 units, 3,200.
- Bill B-2: 4 at 7.95 = 31.80. GST 1.59, PST 2.23 (2.226). Total 35.62. c = 3,200 (last). b = 3,180 + 223 = 3,403.
  v = 203 (price −20, tax 223). **Dr GRNI 32.00 · Dr Price variance 2.03 · Dr GST recoverable 1.59 · Cr Payable 35.62.**
- After both: GRNI **0.00** for R-1. Inventory 80.00. Price variance 6.35. GST recoverable 4.04. Payable 90.39
  (= 80.00 + 6.35 + 4.04).

**Example B (rounding, the reason for "last takes the rest").** Receipt 3 units valued 100.00 (A 10,000). Three
tax-exempt bills of 1 unit at 33.33. c = 3,333, then round(6,667 / 2) = 3,334, then the remaining 3,333. Variance 0,
−0.01 (Cr), 0. GRNI 0.00. Payables 99.99 = 100.00 − 0.01. Relief at "33.33 × q" each time would leave 0.01 in GRNI
forever (control R1).

**Example C (lower price).** Receipt 10 at 8.00, bill 10 at 7.50, tax-exempt: **Dr GRNI 80.00 · Cr Price variance
5.00 · Cr Payable 75.00.**

**Example D (void and rebill).** After A, void B-1. The core mirrors B-1's stored entry: Cr GRNI 48.00, Cr Price
variance 4.32, Cr GST 2.45, Dr Payable 54.77. E1 gets back exactly 6 units and 4,800. Bill B-3 for 6 at 8.00 = 48.00
(GST 2.40, PST 3.36): c = 4,800 (last), v = 336. GRNI 0.00 again.

## 4. Data model and migrations (numbers provisional, renumbered at merge)

Every table is tenant/environment/company scoped with forced RLS, revoked from runtime and materializer roles, and
append-only behind the `inventory_document_immutable` statement trigger, as in `M/0104:34-43`. Pre-tenant (ADR-0066):
a refused storage transition is a re-baseline.

### 4.1 Read from IV P3 (shape requested, not built here)

```
platform.stock_clearing_entitlements (
  tenant_id, environment_id, company_id, movement_id uuid,          -- PK (t,e,c,movement_id)
  transaction_id uuid, original_entry_id uuid, original_line_number int,
  clearing_account_id uuid, currency_code text, amount_minor bigint CHECK (amount_minor > 0),
  quantity numeric(38,18) CHECK (quantity > 0), item_id uuid, base_unit_id text,
  source_entity_id text, source_record_id uuid, source_line_id uuid, created_xact xid8,
  FK (t,e,c,original_entry_id) -> ledger_entries; FK (t,e,c,clearing_account_id) -> ledger_origin_accounts)
platform.stock_clearing_retirements (t,e,c,movement_id PK/FK, reversal_entry_id, ...)   -- full receipt reversal
```

An entitlement exists only for a receipt whose stock outcome is **posted**. A held receipt has none, so its bill line
refuses with the receipt's hold reason (D7).

### 4.2 BC-1 migration `01xx_bill_clearing_claims`

```
platform.bill_clearing_claims (                                       -- one per bill posting that claims
  tenant_id, environment_id, company_id, claim_id uuid,
  entity_id text, record_id uuid, reason_code text CHECK (reason_code IN ('openItem.issue','openItem.void')),
  grant_id uuid UNIQUE, release_id uuid, original_entry_id uuid NULL,  -- void: the bill's issue entry
  claimed_xact xid8 NOT NULL DEFAULT pg_current_xact_id(), inputs_digest text NOT NULL,
  UNIQUE (t,e,c,entity_id,record_id,reason_code))
platform.bill_clearing_settlements (
  tenant_id, environment_id, company_id, settlement_id uuid, claim_id uuid FK,
  movement_id uuid FK -> stock_clearing_entitlements, bill_line_id uuid, currency_code text,
  quantity numeric(38,18), clearing_minor bigint, line_cost_minor bigint,
  price_variance_minor bigint, tax_variance_minor bigint,            -- signed; a void row negates its original
  reversal_of uuid NULL UNIQUE FK -> bill_clearing_settlements,
  CHECK (line_cost_minor = clearing_minor + price_variance_minor + tax_variance_minor),
  CHECK ((reversal_of IS NULL) = (quantity > 0 AND clearing_minor > 0)),
  UNIQUE (t,e,c,claim_id,bill_line_id))
north_star_internal.stock_clearing_open  -- view: per entitlement Q, A, Rq, Rm (live = not retired, settlements net)
```

- `north_star_internal.bill_clearing_plan(binding, company, item_id, facts, lock boolean)` classifies lines (§3.2),
  resolves each stock line's entitlement from **P2P-3's match row** (bill line → receipt movement, recorded once; P2P
  read amendment 11), confirmed against the movement facts
  (`source_line_id`, effect `receipt`, company), and checks item, base unit, currency and company. With `lock`, it locks
  the entitlements `FOR UPDATE` in ascending movement ID, after the bill header and lines and before closed-through
  (X22 A8). It returns the claims array of §3.3.
- `open_item_post_plan` (next version after `M/0103:196`) takes `facts.claims`. It drops claimed lines from the
  counter-role aggregation, adds the §3.4 legs and includes every claim (movement, account, c, v) in `postingDigest`.
  Preview and issue therefore share one plan (X22 A3). A claim that changed between review and confirm needs a fresh
  review.
- `platform.open_item_post` (issue/v2) inserts the claim and settlement rows **just before the one writer call**,
  with `inputs_digest` computed by `north_star_internal.ledger_entry_digest(...)`. That function is extracted from the
  writer's inline digest (`M/0103:116-118`) by whichever of IV P3 or BC-1 lands first. The writer is unchanged except
  that it calls the extracted function.
- **Deferred constraint trigger** `bill_clearing_complete` on claims. At commit, the claim's disposition must exist
  with an entry. For each clearing account, the entry's net on that account must equal the claim's Σ `clearing_minor`.
  The entry's net price-variance leg must equal Σ (price + tax variance). Every touched entitlement must satisfy
  0 ≤ Rq, 0 ≤ Rm and Rq = 0 ⇔ Rm = 0.
- The **receipt-retirement path of IV P3** gains one check: refuse `billClaim.liveSettlement` while the entitlement
  has a live settlement (D10).

### 4.3 The claims view becomes a union

`ledger_claimed_origins` = IV P3's stock-obligation claims `UNION ALL` the rows of `bill_clearing_claims`. Each issuer
owns its table and the view only unions them. **Recommended (D11):** IV P3 defines the view as a union with one arm
from the start. BC-1 adds its arm with one `CREATE OR REPLACE VIEW` and does not change the writer.

### 4.4 BC-2 migration `01xx_bill_clearing_void`

A void of a bill with live settlements first writes a void claim. Its `original_entry_id` is the bill's entry, and its
digest is the writer's mirror digest. The mirror lines come from a function `ledger_mirror_lines(company, currency,
original_entry)`, extracted from the writer (`M/0103:40-51`), so the issuer and the writer share one derivation. Then
one negating settlement per original (`reversal_of`, unique), with stored quantity and minor units. The deferred check
covers voids too.

### 4.5 BC-5 migration `01xx_stock_return_clearing` (after P2P-6 and IV P4)

- A supplier return **before** billing consumes the entitlement like a settlement, of kind `returned`, at relief c.
  The return's stock entry is Dr GRNI c / Cr Inventory c, so the return relieves at receipt cost, which is IV's
  seam V2.
- A return **after** billing books Dr GRNI / Cr Inventory at the settled share. That creates a **debit entitlement**,
  meaning the supplier owes a credit. The supplier credit line (P2P-7) claims it: Dr Payable / Cr GRNI, with the price
  difference to price variance.

The same tables gain a `kind` column. This migration only widens checks.

## 5. Invariants (to the cent)

| # | Invariant | Checked |
| --- | --- | --- |
| I1 | **Clearing nets to zero per fully billed receipt.** For every entitlement with Rq = 0 and no open return debit, Σ GRNI lines tied to it (the receipt credit plus every live bill debit and mirror) = 0.00 exactly | deferred check; BC-3 reconcile read; examples A, B, D |
| I2 | Per entitlement: 0 ≤ Rq ≤ Q, 0 ≤ Rm ≤ A, Rq = 0 ⇔ Rm = 0; each relief is within one minor unit of `Rm × q / Rq` | deferred check; property test |
| I3 | Per settled bill line: b = c + price variance + tax variance exactly (table CHECK) | storage |
| I4 | **Price variance posted once.** One live settlement per bill line (unique by claim and line, plus the bill's one issue disposition, `M/0083:140`). The bill entry's variance leg = Σ variance of its claim. A void negates it once (`reversal_of` unique). No pool, revaluation or relief ever reads a bill price (IV D5) | deferred check; R6 |
| I5 | **No stock line to expense in an enrolled company.** Every posted payable entry in an enrolled company has, for each stock line (§3.2), a live settlement and no counter-role debit | plan refusal (ACCT-DOC-CORE) + admission (BC-1); BC-3 read counts violations = 0 |
| I6 | The clearing leg's account = the entitlement's stored `clearing_account_id`, across remaps | plan; R2 |
| I7 | Per company and currency: GRNI balance (all designated clearing accounts, retired included) = −Σ Rm of live entitlements + Σ open return debits | BC-3 reconcile (extends IV I4) |
| I8 | Bill, entitlement, claim and entry are in one company; a foreign or unknown receipt refuses with identical bytes | plan; R4 |
| I9 | Payable credit = Σ line bases + Σ tax, exactly as for a non-stock bill; recoverable tax legs unchanged | plan; existing payable tests re-run |
| I10 | A receipt with a live settlement cannot be reversed; a bill void restores exactly what it took | P3 retirement check; BC-2 |

## 6. Refusals (typed, before any write)

| Code | When | Message (plain) |
| --- | --- | --- |
| `billClaim.declarationRequired` | Activation: a stock-accounting release has a payable line type referencing stock items with no `stockLines`; runtime backstop in an enrolled company | "This bill type must say which lines are stock before stock bills can post." |
| `openItemPost.stockLineExpense` (ACCT-DOC-CORE) | Enrolled company: a stock line would post to an expense role | "This line is stock. It must clear a receipt." |
| `billClaim.receiptRequired` | Stock line with no receipt link (also covers a bill before receipt, P2P D17) | "Choose the receipt line this line pays for." |
| `billClaim.entitlementUnavailable` | No live entitlement: receipt held, unposted, reversed, unknown or in another company (identical bytes) | "Receipt R-1 is not in the books yet: held, cost missing." (reason only to a reader of that receipt) |
| `billClaim.quantityExceeded` | q > Rq under lock | "Only 4 of this receipt are left to bill." |
| `billClaim.itemMismatch` / `unitMismatch` / `currencyMismatch` | Line item, base unit or currency ≠ the movement's | "The receipt was in CAD; this bill is in USD." |
| `billClaim.liveSettlement` | Full receipt reversal while a bill settles it | "Bill B-1 pays for this receipt. Void the bill first." |
| `ledger.originClaimRequired` (exists) | Any other path touches a designated account | unchanged |
| `ledger.unmappedRole: …purchase_price_variance` (exists) | Variance ≠ 0 and no account mapped | unchanged |
| `LANDED_COST_UNVALUED` (P2P) | A charge declared as landed cost in an enrolled company before IV seam V3 | P2P's |

## 7. Tests and expected-red controls

**Fixtures.** Two tenant-named declared bill types with renamed fields, a distributor's "Supplier invoice" against
"Delivery" and a fabricator's "Mill bill" against "Yard intake". Enrolled companies A and B, and a non-enrolled
company C. Receipts come from the built-in goods receipt, which posts after IV P3. The non-enrolled company's bills
must give **byte-identical** receipts and entries before and after BC-1 (ACCT-DOC amendment 7 style).

**Oracles.** `test/unit/clearing-relief.test.ts`: an independent BigInt reference model of §3.3. The property test
runs 10,000 random sequences of partial bills, voids and returns. Any sequence that ends at Rq = 0 has Σ live clearing
= A, and each relief stays within one minor unit of its exact share. PostgreSQL `test/postgres/bill-clearing-claims.test.ts`
replays examples A-D on both fixtures. In one repeatable-read snapshot it recomputes I1, I2 and I7 from entitlements
and settlements only, never from the ledger, and compares them with journal lines and monthly balances.

**Expected-red controls** (`test/evidence/BC-<n>.expected-red.json`, `scripts/check-expected-red.sh --run`). One per
silent-harm claim:

| # | Packet | Mutation | Must turn red |
| --- | --- | --- | --- |
| R1 | BC-1 | Relief = round(q × unit cost) instead of share of remaining | Example B leaves GRNI −0.01 (I1) |
| R2 | BC-1 | Clearing account resolved from the current map | Remap GRNI between receipt and bill: old account stays −80.00, new +80.00 (I6) |
| R3 | BC-1 | Entitlement read without `FOR UPDATE` | Two bills race for the last 4 units: exactly one issues; mutant leaves GRNI +32.00 (I2) |
| R4 | BC-1 | Company predicate dropped on entitlement lookup | A's bill clears B's receipt; must refuse with bytes equal to an unknown ID (I8) |
| R5 | BC-1 | Stock-line predicate ignores the item when the receipt link is empty | A stocked item billed without a link posts Dr Purchases; must refuse (I5) |
| R6 | BC-1 | Settlement feeds the bill price into the pool (receipt fact or pool updated) | Ship all 10 after example A: cost of sales must be 80.00, mutant 86.35 (I4) |
| R7 | BC-1 | Plan books clearing at line cost b (no variance leg) and deferred check removed | Example A ends GRNI +6.35; with the check, commit refuses (I1, I4) |
| R8 | BC-1 | Live-settlement check removed from receipt retirement | Reverse R-1 after B-1: must refuse; mutant leaves GRNI +48.00 (I10) |
| R9 | BC-2 | Void writes a recomputed settlement instead of negating the stored one | Example B, void the 3,334 bill after the third and rebill: deferred check red, GRNI off by 0.01 (I1) |
| R10 | BC-2 | Receipt reversal and bill void race without the entitlement lock | Exactly one order wins; mutant retires an entitlement with a live settlement (I10) |
| R11 | BC-3 | Received-not-billed read omits partly billed receipts | Read total ≠ GRNI balance after B-1 (I7) |
| R12 | BC-5 | Pre-bill return relieves at the pool average, not the entitlement share | Return 2 of R-1 after the average moved: GRNI not 0 when the remaining 8 are billed (I1) |

Failures that announce themselves (refusal wording, a missing claim that the writer refuses, an unbalanced entry) are
ordinary tests, not controls (AGENTS §5).

## 8. Build packets (about one day each, one Opus lane)

| ID | Packet | Size | Critical | Migration | Depends on | Owns |
| --- | --- | --- | --- | --- | --- | --- |
| **BC-1** | **BILL-CLAIM-ISSUE**: `stockLines` declaration, shared predicate use, `bill_clearing_plan`, plan v-next legs, claims/settlements, view arm, digest helper (if absent), deferred check, P3 retirement check; fixtures A-C; R1-R8 | 1-1.5 d | Yes | 1 | ACCT-DOC-CORE (guard, predicate), IV P2 (role), IV P3 (entitlements, union view), P2P-3 (match row); R6 needs IV P4A/B shipment relief, else checks the pool fact | `M/` new, `C/clearing-relief.ts`, `C/open-item-schema.ts` (`stockLines`), compiler check, `test/postgres/bill-clearing-claims.test.ts`, `test/unit/clearing-relief.test.ts` |
| **BC-2** | **BILL-CLAIM-VOID**: void claim, mirror-lines helper, negating settlements, rebill; example D; R9-R10 | 1 d | Yes | 1 | BC-1 | `M/` new, same tests |
| **BC-3** | **BILL-CLAIM-READS**: review lines ("Clears receipt R-1: 6 of 10 · GRNI 48.00 · variance 4.32"), declared query "Received, not billed" (by supplier, receipt, age; company walls; `inventory.cost.read`, IV D11), I5 violation count and I7 in IV's reconcile read, Customize `declareStockLines` + AI draft kind, agent catalog entry; R11 | 1 d | Yes (read SQL) | 1 (read) | BC-1; parallel with BC-2 | read models, `packages/customization/src/apply/`, `ai-draft-kinds.ts`, agent catalog, web review block |
| **BC-4** | **BILL-CLAIM-BUILT-IN**: built-in Purchasing bill declares `stockLines`; the ACCT-DOC S2 draft-hold is lifted for enrolled companies | 0.5 d | Yes | none | BC-1, ACCT-DOC-PAYABLES (S2); **fold into P2P-11** if that is next on `purchasing/definition.ts` | `packages/domain/src/purchasing/definition.ts`, release goldens |
| **BC-5** | **BILL-CLAIM-RETURNS**: returns before billing consume entitlements; after billing create a debit entitlement the supplier credit claims; R12 | 1 d | Yes | 1 | BC-2, P2P-6, P2P-7, IV P4 | `M/` new, P2P-6's return route call site |

**Serialization (AGENTS §3).**

- BC-1 and BC-2 enter the open-item issue path and the payable plan. They run serial with ACCT-DOC-CORE, ADP S1/S2,
  P2P-3 and P2P-8, and never alongside them.
- BC-1 also edits IV P3's retirement function, which is in the kernel chain. It runs after P3 and is serial with
  P4/P5.
- **Order:** ACCT-DOC-CORE ∥ IV P2 ∥ P2P-1/2 → IV P3 → P2P-3 → **BC-1** → BC-2 ∥ BC-3 → (ADP S2) → BC-4 → (P2P-6, P2P-7,
  IV P4) → BC-5.
- BC-1 cannot start before IV P3, because until then no enrolled company has a posted receipt to claim.

## 9. Owner decisions (each with a Recommended choice)

| # | Decision | Recommended | Alternative and its cost |
| --- | --- | --- | --- |
| D1 | Who owns bill-against-receipt posting | **This note (BC-1..5); IV drops P14; P2P posts nothing for stock lines.** | IV P14: puts an open-item-path change in the kernel chain and duplicates ACCT-DOC-CORE's guard work |
| D2 | Partial billing of a receipt line | **Allowed; relief = share of the remaining amount, the last units take the rest** (§3.3) | X22 Q3 and IV read amendment 34: full one-to-one only; one delivery invoiced on two invoices stays a draft. **The orchestrator rules (§2.1)** |
| D3 | A bill that differs from receipt cost | **Post the difference to Purchase price variance in the same entry; pools untouched** (agrees with IV D5, P2P D14). **Needs a dated ADR-0093 §3 amendment: STOP item 1** | ADR as written (exact or refuse): with BC PST every stock bill differs from receipt cost and refuses |
| D4 | Non-recoverable tax (PST/RST) on a stock line | **Into the variance, stored separately as tax variance** (shown split in BC-3). Accountant to confirm | Capitalize into the pool: needs IV revaluation for the on-hand share; or include expected PST in receipt cost (IV seam V1, which this note absorbs unchanged) |
| D5 | Clearing account at bill time | **The entitlement's stored account** (X22 A9) | Current map: strands the original credit after a remap |
| D6 | Stock-line classification | **Receipt link or stock-managed item, failing closed; one predicate shared with ACCT-DOC-CORE** (§3.2) | Receipt link only: a stocked item billed without a link silently expenses |
| D7 | Bill against a held or unposted receipt | **Refuse with the receipt's hold reason**; nothing to claim | Accrue later: a second deferred path |
| D8 | Units | **Base unit only in v1**; purchase-unit conversion via X39's frozen factor in a later packet | Convert now: one more exactness rule on money |
| D9 | P2P tolerance "expected" for goods lines in an enrolled company | **P2P-3 uses `clearingRelief` (c) as `expectedMinor`, so the held amount equals the posted price variance before tax** | P2P's round(q × unit): differs from the posted variance by a cent on splits (example B) |
| D10 | Receipt reversal after billing | **Refuse while any live settlement exists; void the bill first** (X22 line 70, P2P I9) | Auto-void: a money action nobody confirmed |
| D11 | Claims view | **Union of per-issuer tables; IV P3 creates it as a union** | One shared claims table: two owners write it |
| D12 | Charges on a stock bill | **The charge's declared choice (P2P read amendment 22): `expense` posts to its role; `capitalize` in an enrolled company stays a draft until IV V3.** Which one is the default is the accountant's call | IV D6 (always expense) or X22 Q3 (always a draft) alone |
| D13 | Price-variance role | **Role `purchase_price_variance` from IV P2** (one-way role ID, owner) | Label on `role.expense`: variance hidden among purchases |

## 10. What stops a build lane (AGENTS §3)

1. **ADR-0093 §3 (2026-11-29) says "exact … A difference requires separate confirmed resolution."** D3 and both
   parallel designs post the difference at issue. That is a ruling on money, so BC-1 needs a dated amendment before it
   builds the variance leg. The IV ruling of 2026-12-11 has already put this question (its D5) to the owner. Recommended wording: "the difference posts in the same entry to
   `purchase_price_variance`. The issue review, and beyond the owner's tolerance P2P's variance decision, is the
   confirmed resolution." If the owner refuses, BC-1 builds the exact-match mode instead: `billClaim.varianceUnresolved`
   on any v ≠ 0, the same tests with flipped expectations, and examples A, B and D become refusals.
2. The `purchase_price_variance` role ID is permanent (ACCT-DOC amendment 19). It is IV P2's owner decision. If it is
   refused, the D13 alternative applies.
3. ACCT-DOC-CORE lands a stock-line predicate that cannot see a receipt link: BC-1 stops (D6).
4. Any need for a second writer call in one transaction (for example a bill plus a landed-cost allocation entry): stop,
   because R4 belongs to the batch writer's own design read.
5. Any migration or generic SQL that names a first-party entity: stop (PRESS011).
6. IV P3 ships entitlements without a stored clearing account or amount (§4.1): BC-1 stops. It does not recompute
   them.
7. The orchestrator has not ruled D2 (partial or full quantity, IV read amendment 34): BC-1 builds full quantity only,
   the narrower rule, and records the switch.
