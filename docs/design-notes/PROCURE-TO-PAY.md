# PROCURE-TO-PAY · Receive against order lines, match bills, return to suppliers, pay in runs, land cost

Design only. No product code, no migration, no tests. Written 2026-12-11 on `packet/PROCURE-TO-PAY-DESIGN`, cut from
`origin/packet/TRAIN-3` `c3910fd2` (migration top `0140`, reader rung top 108). Packet record:
`docs/execution/packets/PROCURE-TO-PAY-DESIGN.md`. Abbreviations: `P/` = `packages/postgres-provider/src/`,
`C/` = `packages/canonical-model/src/`, `M/` = `db/migrations/`, `D/` = `packages/domain/src/purchasing/`.

Inputs read: `AGENTS.md`; `mission-cadence` (the design skill); the plan; `docs/execution/ledger.md`; `D/*`;
`docs/architecture/posting-kernel-guarantees.md`; design notes X26 (purchasing complete), X30 (approval block),
X31 (progress quantities), X9 (document stock), X22 (stock to ledger), FILES-STAGING; packet records PAYABLES,
X26-SUPPLIER-TOTAL, X31-PROGRESS-QTY/READER, X9-S1A..S3, X22-S1A/S1B, G12-S3-PAYABLES, VALUATION. Unmerged branches
read: `origin/packet/ACCOUNTING-STATUS-1` `8e4da021` (audit `docs/execution/audits/ACCOUNTING-STATUS.md`),
`origin/packet/ACCT-DOC-POSTING-DESIGN` `0b4f6f3f` (note `docs/design-notes/ACCT-DOC-POSTING.md`, "ADP" below),
`origin/packet/ACCT-AP-AGING-1` `19af9717` (record `ACCT-AP-AGING-1.md`), `origin/packet/FILL-FROM-FILE-1-DESIGN`.
`origin/packet/INV-VALUATION-DESIGN` **was not pushed** when this was written. This note designs no valuation; it
names four seams (§7) that INV-VALUATION owns.

Classification: **Critical** for every build packet except P2P-1 and P2P-10 (money, migrations, the posting kernel or
the open-item core).

## 0. In plain words, for the owner

A business orders from a supplier, receives the goods (often in pieces, sometimes a few more or a few less), gets a
bill, pays it, and sometimes sends goods back. Today the app does the order and the receipt well. The bill only
copies what was received at the order's price. The "three-way match" is only a label. Nothing stops a bill at a
higher price, a return has no document, a credit is a bare amount, bills are paid one by one, and freight never
reaches item cost in the books.

This design adds five **building blocks**. Each works on any document type a business builds in Customize, and the
built-in Purchasing documents use the same blocks:

1. **Receive against lines.** Any "receiving" line counts against any "ordering" line. Partial receipts leave the
   rest open. The owner sets an over-receipt allowance. A clerk can close a line short with a reason.
2. **Match.** Any bill line names what it pays for: an order line, and (for goods) what was received. The app works
   out the difference in price and quantity to the cent. Within the owner's tolerances the bill can be issued. Beyond
   them it is **held** until someone allowed to approve says yes to that exact difference.
3. **Return to supplier and supplier credits.** A return takes stock out against the receipt it came from. It lowers
   what can still be billed. If the goods were already billed, it drafts the supplier credit the supplier owes, and the
   bills it affects stay out of payment runs until that credit is issued.
4. **Payment runs.** Pick a date, see every bill due, untick what you do not want to pay, approve once. The app issues
   one payment per supplier, applies it to the bills and credits, posts each payment to the books and produces a
   remittance advice per supplier.
5. **Landed cost.** A freight or duty bill line is spread over the received items it belongs to, by value or quantity,
   to the cent. Each received line can take each charge only once.

The AI can read a supplier's PDF or photo and draft the bill, propose which receipt lines it matches and propose a
payment run. **A person always confirms money**: issuing a bill, approving a variance, approving a run.

## 1. What exists today (cited)

### 1.1 Built-in Purchasing

- **Purchase order.** Four states, five declared transitions; close and reopen are moved only by receiving
  (`D/definition.ts:68-131`). Entity-owned families include `goods_receipt`, `purchase_order_received`, `vendor_bill`,
  `vendor_bill_line`, `vendor_payment`, `vendor_credit` (`D/definition.ts:160-178`). PO approval and amendments:
  `D/approvals.ts:8-25`, `D/approval-workspace.ts`. Receipt event: `D/receipt-posted-event.ts:2-8`.
- **Receipt.** `P/goods-receipt.ts` posts through the inventory kernel (`#post`), locks order lines then the order,
  and refuses `RECEIPT_QUANTITY_OUT_OF_BOUNDS` when received would leave `[0, ordered]` (`P/goods-receipt.ts:493-510`).
  **Over-receipt is always refused; there is no tolerance and no short close of a line.** ADR-0065 fixes received
  quantity as a rebuildable ledger sum; `P/received-quantity-projection.ts` rebuilds it.
- **Bill, payment, credit.** `P/payables-capability-executor.ts:9-17`: an internal bill for received-not-billed
  quantities at the PO line's frozen cost, discount and tax rate; "no ledger, no provider, no other currency". Run by
  the shared `P/settlement-capability-executor.ts` (1,729 lines). The supplier invoice total must equal the computed
  total, zero tolerance (`X26-SUPPLIER-TOTAL.md`; spec at `P/payables-capability-executor.ts:52-63`). One payment or
  credit per bill (PAYABLES ruling PY-I). A credit is an amount with no lines and no stock.
- **Three-way match is a label.** `threeWayMatch(received, billed)` (`P/commercial-amounts.ts:143-163`) returns
  Matched / Billed above received / Received, not billed / Not received. It compares **quantity only** and nothing
  reads it to block (PAYABLES ruling PY-G; `D/workspace.ts:897-913`). PAYABLES claim 6 records that "a receipt
  correction below what was billed is not refused".
- **Landed cost.** `P/inventory-landed-cost.ts` derives, for display only, bill freight and fees allocated by billed
  receipt value. No ledger effect.
- **Ledger.** The built-in money documents post nothing (audit `ACCOUNTING-STATUS.md`, row "First-party Sales /
  Purchasing posting: Not started"). ADP plans to make them declared open items (ADP §2, slices S1-S3) and delete the
  settlement engine.

### 1.2 Declared (Customize) building blocks already on the trunk

| Block | What it does | Where |
| --- | --- | --- |
| Open items | A declared document issues once (grant, number per company series, line digest); applications settle balances; void; direction `receivable`/`payable`, side `debit`/`credit` | `C/open-item-schema.ts:16-48`, `P/open-item-capability-executor.ts` (issue approval at `:530-533`), `M/0076_open_items.sql` |
| Open-item posting | Issue and void write one journal entry; payable bill: Cr payable, Dr cost + non-recoverable tax, Dr recoverable tax; credit mirrors | `M/0083`, `M/0094_open_item_payable_posting.sql`, latest plan `M/0103` (`open_item_post_plan` refuses payable inventory/COGS counters) |
| Document tax | Assessment per document at issue, frozen input-tax evidence | `M/0081_document_tax.sql`, `M/0085_document_tax_evidence.sql` |
| Progress quantities | A target line consumes an exact quantity of a source line up to a **stored cap**; signed allocations; concurrent issues serialized; source-edit floor; company-scoped staging reader | `C/progress-schema.ts:10-33`, `M/0114_progress_allocations.sql`, `M/0115_progress_remaining.sql`, `P/progress-remaining.ts` |
| Document stock | A declared document **issues** stock (quantity-only or moving average) and fully returns it; **no declared receive** | `C/inventory-document-posting.ts:60-64` (readers 26-28, `documentStock/v1..v3`) |
| Stock to ledger | Company enrolment; receipt Dr inventory / Cr GRNI (X22 lane 1 designed); bill clearing GRNI is X22 lane 3, **not built** | `X22-S1A-GATES.md`, `X22-S1B-RAILS.md`, X22 note §"The supplier bill clears the receipt" |
| Approval block | A transition or a staged change needs a decision bound to the revision image; self-approval off by default | `C/move-approval.ts:1-60`, `M/0119_record_move_approvals.sql`, `M/0120_record_approval_worklist.sql` |
| Record raises record | A source record drafts another (docgen) | `P/docgen-capability-executor.ts`, `X5-DOCGEN-1.md` |
| Supplier balances | Per supplier and currency: open bills, unapplied payments and credits, aging bands, payments in period (unmerged) | `ACCT-AP-AGING-1.md` claims 1-9 |
| Fill from file | AI reads PDF/sheet/photo and proposes form values; a person saves (designed) | `FILL-FROM-FILE-1-DESIGN.md` claims 1-7 |

**What is missing**, therefore: a progress cap that is another link's net (bill ≤ received − returned; X31 note
requirement 3, "completed in s6a", not built); over/short receiving; a match rule with price and tolerance; a hold
bound to the variance; a return document tied to receipt lines; credit lines matched to returns; a payment run; a
landed-cost allocation with claims; a declared stock **receipt**.

## 2. Principle: one shape, two kinds of documents

**Decision P (recommended; owner decision D1).** Every block is a **declaration** on canonical IDs, read by generic
SQL and executors that never name Purchasing (rule 17, the first-party-names guard
`test/architecture/first-party-names.policy.json`). Built-in Purchasing adopts the blocks by declaring them in
`D/definition.ts`, **after** ADP slice S2 makes the built-in bill, vendor payment and vendor credit declared open items.
No P2P packet edits `P/settlement-capability-executor.ts` or `P/payables-capability-executor.ts`; ADP S3 deletes them.

The one exception is receiving: the built-in goods receipt stays in the kernel (`P/goods-receipt.ts`), so over-receipt
tolerance and short close are built twice behind one pure function (`receiptCap`, §3.1): once in the kernel bound for
the built-in receipt, once in the progress SQL for declared links.

Proof of genericity, owed by every packet: the same PostgreSQL scenario runs on **two unrelated declared fixtures**
with renamed fields (a distributor's "Purchase order / Delivery / Supplier invoice" and a fabricator's "Material
request / Yard intake / Mill bill"), and, from P2P-11 on, on built-in Purchasing.

## 3. The blocks and their engine pieces

### 3.1 Receive against lines (extends X31 progress)

Declaration changes to `progressLinks` / `progressMeasures` (`C/progress-schema.ts`):

- `cap.kind = 'link'` with `{ linkIds: [...], reduceLinkIds?: [...] }`: a measure's cap is the **net live
  quantity of other links** on the same source line (bill line cap = received − returned). X31 note requirement 3.
- `overTolerance: { settingId }` on a measure whose cap is a stored field: the cap becomes
  `receiptCap(ordered, pct) = ordered + floor_to_scale(ordered × pct / 100)` at the quantity's declared scale. The
  percent is an owner setting per company (§4.1), default **0** (today's behaviour).
- `shortClose: { operationId }`: a governed operation on the **source line** that records a closure quantity with a
  reason. Effective cap = cap − closed. A closure never takes the cap below the live consumption.

Engine pieces: SQL in a new migration beside `M/0114`/`M/0115` (the allocation check reads the chained cap under the
same parent-then-line lock order); `P/progress-remaining.ts` reports `ordered`, `allowance`, `closed`, `consumed`,
`remaining`. The built-in receipt calls the same `receiptCap` in `P/goods-receipt.ts` bounds and reads the same
closure table by order line.

**Floor on corrections (the PAYABLES claim 6 hole).** A receipt correction or reversal, built-in or declared, is
refused when it would make net received < live billed + live returned on that line (`PROGRESS_FLOOR_BELOW_CONSUMED`).
For declared links this is X31's source-edit floor extended to chained caps; for the built-in receipt it is one more
check in `P/goods-receipt.ts` reading the live consumption of the links that name `purchase_order_line`.

### 3.2 Match rule (new block `documentMatches`)

```
documentMatches[]: {
  id, version,
  target: { lineType, parentRelation, quantityField, unitPriceField, amountField, lineClassField? },
  sources: {
    order:   { relation, priceField, discountField?, quantityField },          // always
    receipt: { progressLinkId, unitCostField? } ,                              // goods lines
  },
  priceBasis: 'receiptCostElseOrder' | 'order',                                // owner D2
  twoWayClasses: [lineClass...],     // services, freight: order only, cap = ordered − billed
  toleranceSettingId,                // §4.1
  decider: permissionId,             // X30 decider; requesterMayDecide false
}
```

Pure engine `C/match-variance.ts` (shared by the preview, the issue SQL's oracle tests and the AI draft):

- Per target line: `expectedUnit` from the basis; `billedMinor = roundHalfUp(qty × billedUnit)` exactly as the bill
  computes its line today; `expectedMinor = roundHalfUp(qty × expectedUnit)`; `varianceMinor = billedMinor −
  expectedMinor`; `pricePct = |billedUnit − expectedUnit| / expectedUnit` (exact rational, compared, never rounded).
- Per document: `Σ varianceMinor`; quantity status per line from the chained cap (§3.1); a line over its cap is a
  **refusal**, not a variance (quantity over-billing cannot be approved; X26 §2).
- `outcome = within | held`, and `varianceDigest = sha256(canonical JSON of [lineId, qty, billedUnit, expectedUnit,
  varianceMinor] sorted by lineId, plus document total variance, tolerance revision, currency)`.

The issue path (open-item core) runs the same computation **in SQL under the issue locks** (source lines locked in
ascending order, the X31 order), recomputes the digest, and:

- `within` → issue proceeds; the evaluation row is written with outcome `within`.
- `held` → issue is refused `MATCH_HOLD_REQUIRED` with nothing written but the evaluation row (outside the refused
  transaction, see §4.2) and the hold shown on the bill; or issue proceeds if an **approved decision on the same
  digest** exists, which the issue consumes once.

### 3.3 Hold and approval (reuses X30 decisions)

A hold is a **fact**, not a new lifecycle state (owner decision D4). The bill stays `draft` in the open-item machine
(`C/open-item-schema.ts:7-14` has five fixed states; adding one would change every open-item type). The page and lists
show a derived badge "Held: price 4.00% over (CAD 42.00)". The decision is an X30-style row bound to (company, record,
stored revision, variance digest, release) and decided by a holder of the declared decider permission, never the
requester. It appears in the existing approvals worklist (`M/0120`). Any edit to the bill, to a source price, or to the
tolerance changes the digest and leaves the decision **stale** (`MATCH_DECISION_STALE`).

### 3.4 Supplier return and supplier credit lines

- **Return** = a declared document with a `documentStock` **issue** (exists, `documentStock/v3`) whose lines carry a
  required link to a **receipt line** and a progress link of kind `reduce` against that receipt line's measure.
  Cap: returned ≤ received − returned on that receipt line; stock: the kernel's negative-stock refusal still applies
  (kernel note row 3). Relief cost is valuation seam V2 (§7).
- **Effect on billing**: the bill-line cap (§3.1) is received − returned − billed. A return **before** billing only
  lowers what can be billed (owner D9).
- **Return after billing**: the return's issue raises (docgen) a **draft supplier credit** whose lines link to the
  return lines (quantity) and the original bill lines (price = billed unit). The affected bills carry a fact
  "credit expected CAD 200.00" and are excluded from payment runs until the credit is issued or a decider releases
  them (owner D8).
- **Supplier credit lines** use the same `documentMatches` block with sources `return line` (quantity cap = returned
  − credited) and `bill line` (expected price = billed unit). A price-only credit (supplier gives 0.40 off) sources a
  bill line with quantity cap = billed − credited-for-price. One application per credit stays the core's rule.

### 3.5 Payment run (new block `paymentRuns`)

```
paymentRuns[]: {
  id, runType, lineType, lineParentRelation, lineItemRelation (→ payable open item),
  payDateField, currencyField, bankRoleField?, paymentType (declared payable credit open item),
  applicationType (declared application), remittanceTemplateId?, decider
}
```

- **Draft**: a selection read (the AP-AGING population, `ACCT-AP-AGING-1` claim 3) proposes every issued payable debit
  item of the company and currency with balance > 0 and due date ≤ the run's "pay through" date, minus items held
  (§3.3 cannot apply: unissued) and items with a credit expected (§3.4), plus available supplier credits and
  unapplied payments of the same suppliers. The clerk unticks lines and may lower an amount (partial payment).
- **Claim**: saving a line claims the item for the run (`payment_run_claims`, one live claim per item across runs).
- **Approve**: an X30 move approval on `draft → approved`, bound to the run's line-set digest (items, amounts,
  credits used, pay date, bank role). Self-approval off.
- **Process**: one confirmation; the executor issues **one payment per supplier** and applies it (and the supplier's
  selected credits) to that supplier's lines. The ledger writer accepts one call per transaction
  (`M/0103:36-38`, ADP §3), so each supplier payment is **its own transaction**, keyed `(run, supplier)`, using ADP
  S1's issue-with-application. Each payment rechecks every bill balance under the bill's lock; a changed balance fails
  that supplier's payment with `PAYMENT_RUN_BALANCE_CHANGED` and moves nothing for that supplier. The run ends
  `completed` or `completedWithFailures` with each failure listed; "Resume" re-runs the remaining suppliers
  idempotently. Claims are released on completion, failure or run cancel.
- **Posting**: each payment posts through the core: Dr payable, Cr the mapped bank account (ADP Q6).
- **Remittance**: one docgen document per payment listing bills, credits, amounts, supplier invoice numbers; emailed
  through the existing outbound path if the supplier has an address, else downloadable. A CSV bank file of the
  payments is offered; the CPA-005 and NACHA formats are later work (owner D11).

### 3.6 Landed cost (new block `landedCosts`)

- A bill line of a declared class `charge` (freight, duty, brokerage) may name **receipts** it applies to (any
  supplier's receipts: a carrier's bill can land on another supplier's goods; owner D13) and a basis
  `value | quantity`.
- The engine allocates the charge's minor units over the receipt lines with **largest remainder** (ties by
  `(receiptId, lineId)` ascending) so Σ shares = the charge exactly.
- At bill issue, each share writes one **claim** `(billLine, receiptMovementId)`, unique while live; bill void releases
  it once. In a company not enrolled in stock accounting the charge posts to its declared expense role and the
  allocation shows on item cost reads (today's `P/inventory-landed-cost.ts` becomes a reader of claims instead of a
  re-derivation). In an enrolled company the claim hands `(movementId, minorDelta, currency)` to valuation seam V3; until
  INV-VALUATION lands it, a capitalizable charge in an enrolled company **stays a draft with its reason** (X22 A12 and
  note line 75: freight awaiting capitalization stays unissued).

### 3.7 Declared stock receipt (`documentStock/v4`, effect `receive`)

So that a Customize receiving document can put stock in: effect `receive` with an item, location, base unit, exact
positive quantity, the progress link to its order line, and a unit cost (`actual` from a declared field, required in an
enrolled company, X22 ruling "an ordinary unpriced gain is held"). It enters the kernel's `#post` like X9's issue, with
source lock, signed line check, read-back, forward-date and period rules, and the progress allocation in the same
transaction. Its full return mirrors X9-S2. Valuation of the receipt is seam V1.

### 3.8 AI first

- **Draft a bill from a supplier file**: FILL-FROM-FILE s1's `file-read` core fills the bill header and lines; a
  P2P-specific step proposes the order and receipt lines each bill line matches (by supplier, PO number, supplier item
  code, quantity, price) through the **same staging reader** a person uses, so the AI sees only what the person may
  read. The draft shows the match preview (§3.2). The AI never issues, approves or pays.
- **Propose a payment run**: an agent tool drafts a run from a plain request ("pay everything due by Friday except
  Acme") through the run's draft operation. Approval and processing stay human.
- **Explain a hold**: the preview's line variances are the explanation; the assistant reads them, it does not compute
  its own.

## 4. Data model and migrations

All tables tenant/environment/company scoped with RLS like `M/0076`; append-only where marked; no DELETE grant to
runtime roles; numbers are provisional (renumbered at merge by `scripts/renumber-migrations.mjs`).

### 4.1 Owner settings (P2P-3 migration)

`platform.procurement_tolerances` (one row per company and setting ID, revisioned, governed put operation, change
document): `price_pct numeric(9,4) ≥ 0`, `price_abs_minor bigint ≥ 0` (per line), `total_abs_minor bigint ≥ 0` (per
document), `over_receipt_pct numeric(9,4) ≥ 0`, `currency` (absolute amounts apply only to documents of that currency;
none = absolute checks off). Defaults: all zero (owner D3). A tolerance edit bumps `revision` (part of the digest).

### 4.2 Match (P2P-3 migration)

- `platform.document_match_evaluations` (append-only): company, entity, record, stored revision, match ID/version,
  tolerance revision, currency, `total_variance_minor`, `outcome`, `variance_digest`, `lines jsonb` (immutable),
  evaluated at/by. Written by the preview and by a refused issue in a **separate autonomous step before the issue
  transaction** (the refused transaction rolls back); the issue's own evaluation is written inside it.
- Decisions: X30's decision row with a new kind `matchVariance` bound to `variance_digest` (owner D4/D5), consumed once
  by the issue grant. If the design read prefers a separate table, it carries the same columns and the same
  worklist projection.

### 4.3 Progress (P2P-2, P2P-4 migrations)

- P2P-2: chained cap evaluation in the allocation check and the staging reader; `reduce` links (signed negative
  contribution to the measure's net); the floor check for chained consumers.
- P2P-4: `platform.progress_closures` (append-only: company, source type, source line, measure, quantity, reason,
  by, at, `reversal_of`); cap arithmetic with `over_receipt_pct`. Built-in: the same table keyed by the order line's
  canonical type.

### 4.4 Payment run (P2P-8 migration)

`platform.payment_run_claims` (company, run, item, amount_minor, state `live|released|paid`, unique live claim per
item); `platform.payment_run_results` (run, supplier, payment record, outcome, refusal code, attempt key, at). Run
header and lines are ordinary declared record types (first-party template shipped as Customize-installable).

### 4.5 Landed cost (P2P-9 migration)

`platform.landed_cost_claims` (company, bill line, receipt movement, basis, share_minor, currency, state
`live|released`, unique live per `(bill_line, movement)`), written at bill issue, released at bill void.

### 4.6 Kernel (P2P-5 migration)

`documentStock/v4` receive: no new table; the existing movement, fact and progress allocation tables; operation reader
rung top + 1.

## 5. Invariants that must hold to the cent

Money in integer minor units per currency; quantities exact `numeric(38,18)` at the declared scale; no float anywhere.

| # | Invariant | Example (CAD) that the oracle checks |
| --- | --- | --- |
| I1 | Σ line `varianceMinor` = bill goods subtotal − Σ `expectedMinor`, exactly; variance is computed from line amounts, never from unit-price differences × qty | 7 × 1.115 billed = 7.81; 7 × 1.113 expected = 7.79; variance **0.02** (the unit-difference shortcut gives 0.01) |
| I2 | Per receipt line: live billed + live returned ≤ net received; per order line: net received ≤ ordered + allowance − closed | Ordered 100, allowance 5% → receive 60 + 45 = 105 admitted; a further 1 refused |
| I3 | A bill beyond tolerance never issues without an unconsumed approved decision on its exact digest | 105 × 10.40 = 1,092.00 vs 1,050.00 → variance 42.00 (4.00%) > 2% → held; approve; edit price to 10.50 → stale |
| I4 | Returned goods are never payable: billable = received − returned − billed | Received 100, returned 20, bill for 100 refused; bill for 80 = 800.00 |
| I5 | A return after billing creates exactly one expected credit = Σ round(qty × billed unit), and the bill is out of payment runs until it is issued or released | Billed 100 × 10.00; return 20 → credit draft 200.00; supplier owes 800.00 after issue |
| I6 | Per payment run: Σ payments = Σ applications = Σ selected amounts − Σ credits used; no item has two live claims; no payment exceeds an item's balance at its own lock | A 1,000.00 + B 250.50 − credit 50.00 = S1 1,200.50; S2 D 75.25; run 1,275.75; Dr payable 1,275.75 / Cr bank 1,275.75 |
| I7 | Per company and currency: Σ supplier net owed = payable control balance (ACCT-AP-AGING-1 claim 5) after every P2P action | After I6: S1 owes 400.00 (bill C), S2 0.00, control 400.00 |
| I8 | Σ landed shares of a charge = the charge; each (bill line, receipt movement) claimed at most once while live | 100.00 over three equal lines → 33.33, 33.33, **33.34** (largest remainder; per-line rounding loses 0.01) |
| I9 | A receipt correction never takes net received below live consumption | Received 100, billed 100; reverse 20 → refused `PROGRESS_FLOOR_BELOW_CONSUMED` |
| I10 | Company walls: no source, decision, claim or run line crosses companies; a foreign and an unknown ID refuse with identical bytes | X31-reader pattern |

## 6. Refusals (stable codes, plain messages)

| Code | When | Message |
| --- | --- | --- |
| `RECEIPT_QUANTITY_OUT_OF_BOUNDS` (built-in, existing) / `PROGRESS_QUANTITY_EXCEEDED` (declared, existing) | Over ordered + allowance − closed | "This receives 106; the most this line can take is 105." |
| `PROGRESS_CLOSE_BELOW_CONSUMED` | Short close below what was received | "90 are already received; close at most 10." |
| `PROGRESS_FLOOR_BELOW_CONSUMED` | Correction below billed + returned | "20 of these are billed; void or credit the bill first." |
| `MATCH_QUANTITY_OVER_CAP` | Bill/credit line over its chained cap | "Only 80 received and not billed or returned." |
| `MATCH_SOURCE_REQUIRED` | Goods line without a receipt line, or any line without an order line, where the declaration requires it | "Choose the order line this bill line pays for." |
| `MATCH_HOLD_REQUIRED` | Beyond tolerance, no decision | "Held: price 4.00% over the order (CAD 42.00). Ask an approver." |
| `MATCH_DECISION_STALE` | Decision digest ≠ current | "The bill changed after approval. Ask again." |
| `MATCH_SELF_APPROVAL` | Requester decides | "Someone else must approve this." |
| `RETURN_OVER_RECEIVED` | Return over received − returned | "Only 15 of this receipt are left to return." |
| `PAYMENT_RUN_ITEM_CLAIMED` | Item already in another live run | "Bill B-104 is in run PR-12." |
| `PAYMENT_RUN_CREDIT_EXPECTED` | Item has a pending expected credit | "A credit of CAD 200.00 is expected on this bill." |
| `PAYMENT_RUN_BALANCE_CHANGED` | Balance moved after approval | "Bill B-104 now owes 150.00, not 250.50. Re-approve." |
| `PAYMENT_RUN_STALE` | Line set ≠ approved digest | "The run changed after approval." |
| `LANDED_COST_CLAIMED` | Share already claimed | "Freight from bill B-77 is already on this receipt." |
| `LANDED_COST_UNVALUED` | Capitalizable charge in an enrolled company before V3 | "This company values stock; landing freight is not available yet." |
| `RETURN_VALUATION_UNAVAILABLE` | Return in an enrolled company before V2 | "This company values stock; returns at receipt cost are not available yet." |

## 7. Seams with work written in parallel (named, not designed here)

- **INV-VALUATION** (not pushed): **V1** the unit cost a declared receipt freezes (actual from the line, else order
  price); **V2** the cost a return relieves (recommended: the receipt line's frozen cost, X26 risk 4; until V2 lands,
  returns in an enrolled company refuse, D7); **V3** how a landed-cost share enters the pool (on-hand vs already
  consumed split); **V4** where an approved price variance goes in an enrolled company (recommended v1: the whole
  variance to a declared `purchase_price_variance` expense role on the bill's clearing entry, pool adjustment later;
  X22 A12 requires an exit before matching ships). Interface P2P owes: `matchEvaluation.lines[].varianceMinor` and
  `landed_cost_claims` rows, both immutable and company scoped.
- **ACCT-DOC-POSTING**: S1's issue-with-application (P2P-8 needs it); S2's declared payables (P2P-11 needs it);
  Q5 stock bills in enrolled companies (P2P-3's issue check must sit before the stock-bill refusal so a held bill says
  "held", not "unsupported").
- **X22 lane 3** (bill clears GRNI): consumes the receipt link P2P-3 validates; the match decides **which** receipt
  movement a bill line clears, X22 lane 3 posts it.
- **ACCT-AP-AGING-1**: the payable population and "payments made" read are the payment-run selection; P2P-6 adds a
  "credit expected" column to the supplier balance page.
- **FILL-FROM-FILE s1**: the `file-read` core under P2P-10.

## 8. How tests prove it

- **Oracles.** `C/match-variance.ts`, `receiptCap`, the landed-cost allocator and the run arithmetic are pure and
  carry a **separate reference implementation** in the test (BigInt minor units, rational quantities) driven by a
  table of the §5 examples plus a seeded property test (10,000 random bills: Σ variance identity; 10,000 random
  allocations: Σ shares identity, each share within 1 minor unit of the exact share). The SQL path is checked
  against the same oracle on every PostgreSQL scenario (the evaluation row's lines must equal the oracle's lines).
- **Scenarios** (PostgreSQL, one file per packet, two declared fixtures each, §2): the §5 examples end to end, plus
  races: two bills for the last 5 received (one wins, the other `PROGRESS_QUANTITY_EXCEEDED`); approve then edit
  (stale); two runs claiming one bill; payment run vs a manual payment on the same bill (balance changed); return vs
  bill for the last units; receipt reversal vs bill issue (floor).
- **Expected-red controls** (one per silent-harm claim, `test/evidence/P2P-<n>.expected-red.json`):

| Packet | Mutation | Must turn red |
| --- | --- | --- |
| P2P-1 | Compute variance as (Δunit × qty) rounded | I1 oracle (0.02 vs 0.01) |
| P2P-2 | Drop `reduceLinkIds` from the chained cap | I4 (bill for 100 after return 20 issues) |
| P2P-2 | Remove the floor for chained consumers | I9 |
| P2P-3 | Skip the digest comparison when consuming a decision | I3 stale case issues |
| P2P-3 | Evaluate tolerance on Σ only, not per line | Two lines +42.00 / −42.00 issue within a 2% line tolerance |
| P2P-3 | Drop the company predicate on decision lookup | Company B's decision releases company A's bill |
| P2P-4 | Apply allowance after subtracting closure (`(ordered − closed) × (1+p)`) | Ordered 100, closed 10, 5%: cap must be 95, mutant gives 94.5 |
| P2P-5 | Skip the progress allocation in the kernel receive | Declared receipt over the order line posts |
| P2P-6 | Return issues without the `reduce` allocation | I4 |
| P2P-6 | Expected credit computed at receipt cost, not billed price | 20 × 10.40 = 208.00 expected; mutant gives 200.00 |
| P2P-8 | Drop the live-claim unique index | Two runs pay one bill |
| P2P-8 | Recheck balance before the bill lock, not under it | Race with a manual payment overpays |
| P2P-9 | Round each share independently | I8 (99.99) |
| P2P-9 | Release claims on void twice | Re-issue then void then issue lands freight twice |
| P2P-11 | Built-in bill skips the match (route back to the label) | X26 risk 1: 10.40 bill posts without approval |

- **Name law**: every new migration passes PRESS011 (no first-party entity named).

## 9. Build packets (each about one day for one Opus lane)

Sizes: S ≈ half a day, M ≈ one day. "Files" lists what the packet owns; hot shared files (the reader-rung registry,
`C/schemas.ts` key list, coverage decisions) are per-packet edits under HOT-FILES-1 and resolved by
`scripts/regen-shared.mjs`.

| Packet | Outcome | Size | Critical | Migration | Depends on | Files owned |
| --- | --- | --- | --- | --- | --- | --- |
| **P2P-1 MATCH-DECL** | `documentMatches` declaration, binder, compiler checks, Customize member `declareDocumentMatch` + AI draft kind, pure `match-variance.ts`, oracle + property tests | M | No | none | — | `C/document-match*.ts`, `C/match-variance.ts`, `packages/compiler/src/document-match.ts`, `packages/customization/src/apply/document-match.ts`, `test/unit/match-*.test.ts` |
| **P2P-2 PROGRESS-CHAIN** | Chained caps (`cap.kind='link'`), `reduce` links, floor for chained consumers; bill cap = received − returned − billed for declared types | M | Yes | 1 | — | `C/progress*.ts`, `P/progress-remaining.ts`, new `M/` beside 0114/0115, `test/postgres/progress-chain.test.ts` |
| **P2P-3 MATCH-HOLD** | Tolerance settings + put operation; evaluation table; issue-time check in the open-item issue path; X30 decision kind `matchVariance`; held badge, worklist entry, preview on the bill | M | Yes | 1 | P2P-1, P2P-2 | `P/open-item-capability-executor.ts` (issue path only), new `M/`, `P/document-match-*.ts`, `apps/web/src/` bill preview block |
| **P2P-4 RECEIVE-TOLERANCE** | Over-receipt allowance and short close, declared (progress SQL) and built-in (`P/goods-receipt.ts` bounds + floor I9) | M | Yes (kernel) | 1 | P2P-2 (same SQL), P2P-3 (settings table) | `P/goods-receipt.ts`, `P/received-quantity-projection.ts` (closure read), progress SQL, `test/postgres/receive-tolerance.test.ts` |
| **P2P-5 DECLARED-RECEIVE** | `documentStock/v4` effect `receive` with progress link and actual cost; full return mirror | M (may run to 1.5) | Yes (kernel, manifest) | 1 | P2P-2; serial with every kernel lane (P2P-4, PARTS-FROM-STOCK slices, INV-VALUATION build) | `P/inventory-posting-service.ts` (document-stock route), `C/inventory-document-posting.ts`, `test/architecture/engines.manifest.json` |
| **P2P-6 SUPPLIER-RETURN** | Return document on receipt lines (X9 issue + `reduce` link), docgen draft credit with matched lines, "credit expected" fact and supplier-page column | M | Yes | 1 (expected-credit fact) | P2P-2, P2P-1; ACCT-AP-AGING-1 merged for the column | `P/supplier-return-*.ts`, docgen declarations, `P/open-item-detail.ts` (column), new `M/` |
| **P2P-7 CREDIT-MATCH** | Supplier credit lines matched to return lines and bill lines through `documentMatches` (no new engine); price-only credits | S | Yes | none | P2P-3, P2P-6 | fixtures, `test/postgres/credit-match.test.ts`, declarations |
| **P2P-8 PAYMENT-RUN** | Run block, selection read, claims, X30 approval, per-supplier issue-and-apply, resume, failures listed | M | Yes | 1 | ADP S1 (issue-with-application), ACCT-AP-AGING-1, P2P-6 (credit-expected exclusion; may stub to "none" if P2P-6 lags) | `C/payment-run*.ts`, `P/payment-run-*.ts`, new `M/`, `apps/web/src/` run page |
| **P2P-9 LANDED-COST** | `landedCosts` block, largest-remainder allocator, claims at issue/void, expense posting when not enrolled, `LANDED_COST_UNVALUED` when enrolled; `P/inventory-landed-cost.ts` reads claims | M | Yes | 1 | P2P-1, P2P-2; V3 for the enrolled path | `C/landed-cost*.ts`, `P/inventory-landed-cost.ts`, new `M/` |
| **P2P-10 AI-BILL** | Bill from supplier file (match proposal on the staging reader), payment-run draft tool; refusal evals (AI cannot issue, approve or pay) | M | No (proposal only) | none | FILL-FROM-FILE s1, P2P-1, P2P-2, P2P-8 for the run tool | `packages/operations-agent/` tools, `test/agent/` cases |
| **P2P-11 BUILT-IN-ADOPT** | Built-in Purchasing declares match, return, run and landed cost; `threeWayMatch` label replaced by the engine's status; remittance template | M | Yes | none | ADP S2, P2P-3, P2P-6, P2P-8, P2P-9 | `D/definition.ts`, `D/workspace.ts`, `P/commercial-amounts.ts` (delete `threeWayMatch`) |
| **P2P-12 REMITTANCE** | Remittance docgen per payment, email via the outbound path, CSV bank export | S | No | none | P2P-8 | docgen template, `apps/web/src/` export |

**Waves (parallel within a wave; no shared owned file):**

- **Day 1:** P2P-1 · P2P-2 · (P2P-5 may start only if no other kernel lane is open; else day 3).
- **Day 2:** P2P-3 (after 1, 2) · P2P-4 (after 2; kernel) · P2P-6 (after 1, 2).
- **Day 3:** P2P-7 (after 3, 6) · P2P-8 (after ADP S1 + AP-AGING-1) · P2P-9 (after 1, 2) · P2P-5 if not started.
- **Day 4:** P2P-10 · P2P-12 · P2P-11 (after ADP S2).
- **Serial chains to respect:** P2P-4 and P2P-5 both enter `inventory-posting-service.ts`/`goods-receipt.ts` (kernel):
  one after the other, and after/before any INV-VALUATION or PARTS-FROM-STOCK kernel slice. P2P-3, P2P-8 and ADP
  S1/S2 all touch the open-item issue path: P2P-3 → ADP S1 → P2P-8 → ADP S2 → P2P-11, or the orchestrator orders
  ADP first; never two at once. P2P-2, P2P-4 and P2P-6 share the progress SQL functions: 2 → 4, 2 → 6 (4 and 6 may run
  in parallel only if 6 adds no change to the allocation function, which this design intends).

## 10. Owner decisions (each with the Recommended choice)

| # | Decision | Recommended |
| --- | --- | --- |
| D1 | Build P2P on declared documents only and let built-in Purchasing adopt after ADP S2, or also patch the settlement engine now | **Declared only.** The settlement engine is deleted by ADP S3; patching it is throw-away. Built-in receiving is the one exception (kernel, §2). |
| D2 | Expected price for a goods line | **Receipt's frozen unit cost, else the order line's net price** (X26 Q1). Two-way lines: order net price. |
| D3 | Default tolerances | **All zero** (any variance holds; over-receipt refused as today). Owner widens per company. |
| D4 | Hold as a lifecycle state or a fact | **A fact with an X30 decision bound to the variance digest**; the open-item five-state machine is unchanged. |
| D5 | Who approves a variance | **A declared decider permission ("Approve bill variances"); the requester may never approve their own.** No amount thresholds in v1. |
| D6 | Over-receipt beyond allowance: refuse or hold | **Refuse** at the dock; the clerk receives up to the allowance and a supervisor raises the allowance or amends the order. |
| D7 | Supplier returns in a company that values stock before INV-VALUATION's V2 | **Refuse** (`RETURN_VALUATION_UNAVAILABLE`); admit in companies that do not value stock. No silent average relief. |
| D8 | Expected credit and payment | **Draft the credit automatically from the return; keep affected bills out of payment runs until it is issued or a decider releases them.** |
| D9 | Return before billing | **Only lowers what can be billed; no credit.** |
| D10 | Payments per run | **One payment per supplier per run**, each its own transaction behind one approval; partial failure listed and resumable. |
| D11 | Bank file | **CSV export in v1**; CPA-005 (Canada) and NACHA later, one packet each when a tenant asks. |
| D12 | Run approval | **Required, X30 move approval on draft → approved, self-approval off.** |
| D13 | Landed cost basis and sources | **Value by default, quantity as an option; a charge may land on any supplier's receipts.** Weight and volume later. |
| D14 | Price variance in a company that values stock | **Whole variance to a declared purchase-price-variance expense role in v1** (seam V4); pool adjustment later by INV-VALUATION. |
| D15 | Debit memo when a supplier never credits | **Not in v1**; the expected credit stays visible; a person writes it off by manual journal. |
| D16 | AI authority | **AI drafts bills, proposes matches and runs; a person issues, approves and pays** (owner direction 2026-12-11, confirmed here). |
| D17 | Bill before receipt for stock lines (prepayment) | **Refuse in v1** (`MATCH_QUANTITY_OVER_CAP`); a deposit is a payment left unapplied until the bill exists. |

## 11. What stops a build lane (AGENTS §3)

1. ADP S1 not merged when P2P-8 starts: stop (no issue-with-application; do not build a second writer call).
2. A kernel slice of INV-VALUATION or PARTS-FROM-STOCK open when P2P-4 or P2P-5 starts: stop (dependency collision).
3. Any packet that would make generic SQL or a migration name a first-party entity: stop (PRESS011).
4. A tolerance or rounding rule that differs from §5 on an issued document: stop (money ruling).
5. A design read that rejects D4 (hold as a fact): P2P-3 stops; the alternative needs an open-item state change.
