# X41-RETURNABLES · Who holds the item, and who owes the deposit?

Lane D · Distribution and warehouse · Critical money design · 2026-11-29

**Decision proposed.** Keep a custody balance for each declared kind and counterparty, in each direction.
Dated, attributed events explain every unit. A refundable deposit is optional. Its charge, credit, payment and forfeiture
go through the existing open-item and journal writers. A clerk can follow one delivered keg all the way to the returned cash.
The gap and rebuild direction are in `/home/rvham/2rain-missions/CROSS-BUSINESS-GAPS.md:135` and `MISSES-AUDIT.result.txt:12,54`.

Evidence below uses main `f980c37c2` unless a branch is named. Mission-file references are relative to `/home/rvham/2rain-missions/`.
PR #27 is a behavioural specification. Its Party-specific declarations, tenant-wide numbering and cash amounts entered on custody
would conflict with the general bindings and accounting authority below. See `origin/packet/RETURNABLE-ASSETS:docs/execution/packets/RETURNABLE-ASSETS.md:9–21`.

## What a business declares

A kind can be any record type. Bind its stable ID, count unit and deposit terms by currency. A position belongs to a stored company,
counterparty, kind, direction and currency. Keep “ours with them” separate from “theirs with us”, even for the same party.
One issue line identifies a lot, the units handed over together under the same terms. Pin its unit deposit and terms at issue. Later prices apply only to new lots.
A flat security deposit can bind one rental obligation with quantity one, including a rental covering several physical articles.
Scope and reuse follow `charters/MIGRATION-RULE.md:66–68,82–96`. The prior custody key and rate freeze are at `origin/packet/RETURNABLE-ASSETS:docs/execution/packets/RETURNABLE-ASSETS.md:16–19`.

| Business | An ordinary use of the same declarations |
| --- | --- |
| Distribution | Send 10 kegs or 6 gas bottles with a customer. Track 8 supplier pallets separately. Each crate type can have its own terms. |
| Rental and repair | A saw hire has one CAD 300 security deposit. Pickup opens that obligation. Return releases up to CAD 300 once. |
| Fabrication | Send 3 steel racks at CAD 80 with a delivery. Return 2 and credit CAD 160. Reels can use the same setup. |
| Logistics | A carrier takes 12 exchange pallets and returns 9. The carrier holds 3. Explicit deposit-free terms produce no money document. |
| Handyman | Lend a moisture meter for CAD 50. One signed handback supports one credit against the original loan. |

The counterparty Record shows positions in both directions. The custody Record shows issued, returned, forfeited, still out,
paid, available to refund and refunded, with links to each event, document and journal. List groups by company, direction and currency.
The delivery, rental or loan Record offers the same Task to review quantity, terms and any journal legs. Customize binds existing types and fields.
See `.agents/skills/ux-grammar/SKILL.md:49–65` and `packages/customization/src/apply/open-item.ts:14–30`.

Bind any document line to its source, kind, counterparty, quantity, direction, effective date, event action and optional money effect.
Resolve released IDs and typed relations at compile, activation and request load. Check company ownership, unit, currency,
eligible state edge and read/write permissions. Presence follows the declaration. An absent binding preserves old release bytes.
Generic code takes those roles as inputs. Business labels, field names and choices live in definitions. No tenant script computes money.
See `packages/canonical-model/src/open-item.ts:20–37,138–176` and `charters/MIGRATION-RULE.md:13–20,90–96`.
V1 counts whole returnable units in one currency per position. This keeps each return attributable to issued principal.
Serial tracking, rental duration, physical condition and freight valuation have different facts and belong on their own bound records.

## Quantity and stock

Post Issue for a handover in either direction, Return for a handback, Forfeit for units agreed lost, and Refund for money paid back.
Refund changes zero units. Record actor from the authenticated invocation, effective time, recorded time, source and line, lot, quantity,
reason for forfeit/correction, and payment method and reference where money moved. A posted event and its allocations are immutable.
Correct with a confirmed, linked compensating event that also unwinds dependent money in order. Preserve the original audit trail.
Store a declared date-time as a SavedDateTime object and compare its instant. Refuse an effective order that would break an earlier balance.
See `packages/canonical-model/src/date-time-field.ts:99–116` and `origin/packet/RETURNABLE-ASSETS:docs/execution/packets/RETURNABLE-ASSETS.md:16–20`.

Read the balance from posted events linked to the position. For each issue lot, outstanding = issued − returned − forfeited.
Use a complete, authorized sum for each event type, with drafts excluded and linked corrections applied once. Present each direction's sums separately, including when the company is both lender and borrower.
Main supports on-read sums over parent-owned lines. G13 adds a filtered sum over a reverse link in the same company, with a complete child read.
See `packages/canonical-model/src/line-totals.ts:1184–1206` and `origin/packet/G13-FILTERED-AGGREGATES:packages/canonical-model/src/filtered-aggregates.ts:17–45`.

G13 computes the displayed sum. Admission of the next event still requires a locked write. Its binder refuses children a server writer can insert directly.
Admit the custody writer only after it enforces the same parent lock and child cap at every ingress. Keep the refusal for other writers.
Reserve room for outstanding handbacks before accepting new issues. When that capacity is spoken for, route new issues to a successor under the same position key.
Group those one-hop sums by position for the statement. Keep each existing lot's closing capacity and links, including refund after the last unit returns.
See `origin/packet/G13-FILTERED-AGGREGATES:docs/execution/packets/G13-FILTERED-AGGREGATES.md:3,6–12` and that branch's `packages/canonical-model/src/filtered-aggregates.ts:131–140,157–172`.

A returnable may also be a stocked item. Custody answers who must give it back. Only an independently declared, confirmed X9
warehouse movement changes on-hand at a location. X9 reserves reversal for a full mirror of its original terminal issue.
For 10 filled kegs shipped once, record one shipment and 10 containers out. Returning 6 empties reduces custody to 4.
If empties are stocked, receive 6 through their own eligible stock document. Supplier-owned pallets never add owned stock by default.
Link both facts to their source and show a pending stock document if needed. Deposit principal is never an inventory cost.
See `docs/architecture/posting-kernel-guarantees.md:10–12,29`, `origin/notes/X9-DOCUMENT-STOCK:docs/design-notes/X9-DOCUMENT-STOCK-POSTING.md:38–42,48–55` and `X9-design-read.result.txt:31–39,65–75`.

## Follow the money

The customer control is `customer_deposits` (credit liability). The supplier mirror is `supplier_prepayments` (debit asset).
Receivables and Payables own their respective controls. Book income only upon an approved customer forfeiture, and expense upon a supplier forfeiture.
The roles and starter accounts already exist. See `docs/decisions/ADR-0093-ledger-and-posting-rules.md:95–105`,
`db/migrations/0071_ledger_journal_core.sql:50–56` and `db/migrations/0074_ledger_books_by_hand.sql:209,219`.

Use the open-item core for positive charge, credit, settlement and refund documents. Its applications link credit-side to debit-side items
of one direction, company, party and currency. Issue draws the gap-free number for that document type and company. Drafts carry a reference.
Voided documents keep their number. A return credit is a positive credit document. See `packages/postgres-provider/src/open-item-capability-executor.ts:56–75`,
`db/migrations/0076_open_items.sql:124–154`, `test/postgres/open-items.test.ts:379–415,439–468` and `BILLING-RULINGS.md:9,22–23`.

**What needs building.** Main's G12 issues untaxed receivables. The binder excludes subledger controls from line choices and SQL enforces it.
Even G12's payable branch admits only its normal payable or receivable control. Migration 0089 reviews account labels in the draft's company.
That migration is on the G12 branch. Labelling an ordinary revenue line “Deposit” would still book income.
See `docs/execution/packets/G12-DOCUMENT-POST.md:3–7`, `packages/canonical-model/src/open-item.ts:71–98,484–509`,
`db/migrations/0083_ledger_open_item_post.sql:55–69,255–271` and `origin/packet/G12-S4-POSTING-MEMBER:db/migrations/0087_open_item_payable_posting.sql:63–69,133–136`.
See also `origin/packet/G12-S4-POSTING-MEMBER:db/migrations/0089_open_item_issue_review.sql:1–16`.

Extend the owning open-item posting contract with a restricted, source-backed control leg. Derive its role, side and amount from the
released binding, stored custody allocation and authenticated subledger ownership. Only that owner may charge, release or reclassify a deposit.
Validate the same derivation in the binder, preview, executor and SQL writer. Manual journals and ordinary line-role pickers retain their refusal.
A positive money effect requires an open posting period in active books, a reviewed mapping and an entry in the same commit. Bind the entry to the exact issued document or forfeit disposition.
An unavailable posting leaves the proposed effect pending. A quantity-only handback can still be recorded and its pending credit seen.
For a declared forfeiture the subledger posts the restricted reclassification directly. Issuing an ordinary trade item here would add a spurious receivable or payable.
See `docs/decisions/ADR-0093-ledger-and-posting-rules.md:46–63,217–237` and `db/migrations/0083_ledger_open_item_post.sql:275–308,312–331`.

| Confirmed step, with an explicitly untaxed policy for these examples | Debit | Credit |
| --- | --- | --- |
| Deliver 10 customer kegs at CAD 30 and issue the deposit charge | Receivable 300 | Customer deposits 300 |
| Collect and apply CAD 300 to this deposit | Cash 300 | Receivable 300 |
| Accept 6 back and issue their CAD 180 return credit | Customer deposits 180 | Receivable 180 |
| Pay out the credit and apply it to the refund document | Receivable 180 | Cash 180 |
| Customer forfeits 1 of the 4 still out, fully funded | Customer deposits 30 | Forfeiture revenue 30 |
| Receive 8 supplier pallets at CAD 15 and issue the supplier bill | Supplier prepayments 120 | Payable 120 |
| Pay and apply the supplier bill | Payable 120 | Cash 120 |
| Send 5 back and record the supplier's credit | Payable 75 | Supplier prepayments 75 |
| Receive the supplier's refund and match the credit | Cash 75 | Payable 75 |
| Supplier keeps CAD 15 for 1 lost pallet | Forfeiture expense 15 | Supplier prepayments 15 |

The customer still holds 3 kegs backed by CAD 90. We still hold 2 supplier pallets backed by CAD 30. Both trade balances clear.
Rebuild each deposit control as charged principal less issued return credits and posted forfeitures, including linked reversals. Show unpaid charges separately from cash taken.
Issue of a return credit moves principal out of the deposit control once. Payout settles that credit. Application itself moves no cash.
A partly funded loss keeps only its funded share. Cancel any remaining unpaid deposit charge against its original line before closing the lot.
The open-item sides and journal basis are in `packages/canonical-model/src/open-item.ts:149–159,180–195` and `docs/decisions/ADR-0093-ledger-and-posting-rules.md:57–63,118–133`.

A charge is distinct from money taken. Bind each payment application to the original deposit line, lot and funded units or exact shares.
An undivided payment on a mixed invoice cannot make every deposit line refundable. Reserve funded shares when issuing a return credit.
Suppose two crates cost CAD 20 each and only crate A's CAD 20 was paid. Return B first. Its CAD 20 credit cancels its unpaid charge.
Cash refundable is CAD 0. Return A next. Its credit can repay CAD 20 once. The same allocation cannot fund both credits.
Limit cash refunded plus approved unpaid refunds to the funded principal of returned units. Limit kept money to funded forfeited units.
Unapply, void and reversal must recheck those allocations under the same lock. Reverse downstream uses first. A credit cannot also pay unrelated fees.
See `packages/postgres-provider/src/open-item-capability-executor.ts:1221–1245,1264–1302,1398–1416,1506–1536` and `origin/packet/RETURNABLE-ASSETS:docs/execution/packets/RETURNABLE-ASSETS.md:17`.

Keep one create-only currency for each position and money document. Multiply a pinned exact unit deposit by whole units in integer minor units.
CAD 12.35 × 3 gives CAD 37.05. CAD 12.345 or a USD refund of CAD principal refuses. Reuse the source allocation for partial returns.
Explicit deposit-free terms complete a handover with no money due. A missing price, paid allocation, currency, tax basis or unreadable operand
withholds the figure and blocks the dependent money action. Only a complete, authorized empty sum or explicit zero establishes zero.
See `docs/decisions/ADR-0093-ledger-and-posting-rules.md:122–133`, `db/migrations/0083_ledger_open_item_post.sql:248–257` and `BILLING-RULINGS.md:23`.

**Rental and document generation.** For a CAD 90 saw hire with CAD 300 security, the customer invoice shows two positive lines totalling CAD 390 before tax.
Billing rates the CAD 90. Supply one CAD 300 deposit line from the custody lot, with the same source key whether entered from hire or delivery.
A return credits CAD 300 against the same lot. A new billing cycle, damage fee or end-of-hire recalculation cannot earn or repeat that deposit.
ADR-0083 lists time, fixed, meter and percentage components. The billing rulings cover charges and credits. The custody binding supplies the refundable-deposit lifecycle.
Accounting already lists deposits in its Billing slice. See `docs/decisions/ADR-0083-period-and-usage-billing.md:28–37,134,144–146`, `BILLING-RULINGS.md:9–12,22–25` and `docs/execution/packets/ACCOUNTING-1.md:83`.

Use X5 to generate a draft from a delivery. For a bound line supply one additional positive line with the frozen amount, role and tax code.
X5 v1 maps one output per source line. Extend its declaration with an optional conditional output and stable output ID if both goods and deposit use the same source.
Key the effect on tenant, environment, company, original custody issue line and output purpose. Hire and delivery must resolve to that same origin.
Keep the key across draft and issue. A person confirms issue against source revisions, eligible state, terms and line set. Void frees it only after downstream uses unwind.
See `origin/notes/DESIGN-CORE-WAVE-1:docs/design-notes/X5-DOCUMENT-GENERATION.md:7–17,24–30,39–58,86–89` and `packages/postgres-provider/src/open-item-capability-executor.ts:1024–1042,1718–1744`.

**Tax decision for the owner.** Require an approved treatment by jurisdiction, direction, kind and event. For an ordinary refundable principal,
recommend an explicit outside-tax treatment where the owner verifies it. Hold issue if unknown. Statutory container charges and forfeitures may need
different codes. A credit uses the original tax point and frozen assessment, with separate principal and tax allocations for a partial return.
A taxable forfeiture must show its principal, tax and any extra amount due before confirmation. Never sweep tax into income or refund it twice.
0072 supports an explicit no-component code. 0081 freezes each line's code/version and rounds once per component per document, half away from zero.
See `db/migrations/0072_tax_catalog.sql:95–125`, `db/migrations/0081_document_tax.sql:3–14,39–53,150–169` and `docs/execution/packets/G12-TAX-EVIDENCE.md:3–6`.

## One posting decision under lock

1. Authorize every link, lookup, label, unfiltered child list and money operand for tenant, environment, stored company and the caller's read grants.
   Recheck inside the transaction under the policy epoch, including on replay. A tenant-shared master needs its read grant in the entered company.
   Hidden, foreign, archived and unknown IDs return byte-identical unavailable responses across preview, issue and lookup. No counts, IDs or labels leak.
2. Bind human confirmation to principal, release/fence, company, source revision, line-set and posting digests. Consume its grant first, lock release and
   policy, then the scoped counterparty key and sorted position keys. Serialize the first issue on the full position key, including before its row exists.
   For ledger-bound work take any ADR-0093 (company, record, rule) keys in ascending order ahead of record locks. Recheck discovered keys after locking.
3. Lock custody rows FOR NO KEY UPDATE in stable ID order. Lock source headers before dependent events or lines, then all touched open items by ID.
   Use that order on issue, generation, allocation and reversal. Re-read posted quantities, funded shares, allocations and revisions after every wait.
   Including the proposed event, require returned + forfeited ≤ issued and refunds reserved or paid ≤ funding on the returned units, per lot.
4. Finish source fences and tax locks (codes then registrations in ID order) before drawing the open-item document number. Issue calls the journal next.
   With the record locks held, take the company master, closed-through row FOR SHARE, map row when used, accounts FOR SHARE in ascending ID order,
   sorted balance rows including new ones, then the journal counter last. All writers acquire custody locks ahead of both counters.
5. Use READ COMMITTED and at most one journal writer call per transaction. A mixed invoice posts all its lines in one entry. Store event, allocations, open-item change,
   journal/disposition, audit and receipt together. Enforce uniqueness on the scoped source occurrence and effect even with a fresh request key.
   Exact authorized replay returns the existing receipt. A changed digest conflicts. A failed money post commits neither an event claiming payment nor a number.
6. UI, imports, direct engine/executor calls, workflow and AI must use the same checked write. Generic CRUD cannot post, edit, delete, archive,
   relink or restore posted facts. Deny direct table writes and reject declarations that expose an unchecked writer.

The lock contracts are in `db/migrations/0076_open_items.sql:7–10,93–121`, `packages/postgres-provider/src/open-item-capability-executor.ts:546–595,769–793,1040–1052,1221–1245`,
`db/migrations/0081_document_tax.sql:11–17`, `docs/decisions/ADR-0093-ledger-and-posting-rules.md:217–237`, `X9-design-read.result.txt:57–63` and `prompts/lane-lead-common.txt:29–37`.

## Build slices and evidence

One fresh Codex lane per slice, in order. The lane lead obtains the independent money/locking design read and the Critical silent-harm review. Migrations and reader rungs take each family's top + 1 on the main that receives the slice.
At the inspected main the last SQL file is `db/migrations/0086_stored_computation_row_probe.sql:1`. Operation 16 and query 9 are the maxima
(`packages/canonical-model/src/line-totals.ts:35–44`, `packages/canonical-model/src/reader-rungs.ts:156–180,187–196`).
Thus 0087 / operation 17 / query 10 are provisional next slots here. G13 itself carries query 10 and operation 18 on its branch.
Recount after G13, G12 and X5 land. No slot is reserved. See `charters/MIGRATION-RULE.md:1–20,157–162`.

| Slice | Clerk's checkpoint | Dependency and numbering |
| --- | --- | --- |
| 1 · Custody | Issue 3 free racks, return 2, see 1 beside its dated history. | G13. Add scoped position/effect uniqueness and append-only facts at SQL top + 1. Operation top + 1 for event binding. Reuse G13 query shape. |
| 2 · Customer deposits | Run the keg example, including the actual cash refund and one forfeit. Reconcile CAD 90. | G12 posting/preview and slice 1. SQL top + 1 for owner-checked posting and paid allocations. Operation top + 1 for the new money binding. |
| 3 · Supplier deposits | Pay deposits on 8 supplier pallets, send 5 back, recover CAD 75 and inspect the remaining asset after the forfeiture. | Slice 2 and G12 payable/tax support. Reuse the allocation storage. Take the next operation rung for newly admitted payable semantics and next SQL if its posting function changes. |
| 4 · Generate and configure | Bind a hire or delivery in Customize. Generate twice, issue once and trace the return credit. | X5 and slices 1–3. Its conditional output/consumption key takes next operation rung/SQL when new. Reuse existing surface and query readers for ordinary Records and Lists. |

**Expected-red controls for the build**

1. Check returns and forfeits against issued units independently. Race Return 1 and Forfeit 1 on the last keg. Only one may commit.
2. Pool funded shares across units. Return the unpaid CAD 20 crate and attempt a payout. Its allowance stays zero. Two claims on the paid crate share one CAD 20 ceiling.
3. Route a confirmed deposit charge through its ordinary sales counter-role. The stored keg journal must credit deposits 300 and leave revenue at zero.
4. Swap the supplier leg. The pallet sequence leaves a CAD 30 asset, with no customer liability or stock change.
5. Authorize the aggregate without the scoped child read. Exercise two companies, a hidden child and an unknown ID. Compare refusal bytes and prove no partial totals or writes.
6. Include the generating route in the source-effect key. Race Billing and X5 on the same lot with different request keys. Only one CAD 300 charge can issue.
7. Coerce a missing price to zero. Omit it on a deposit-bearing kind and prove no number, credit, journal or posted money event appears.
8. Bypass the common posting check through import, workflow or AI. Attempt to mark a return paid and change the actor. Neither event nor audit receipt is forged.
9. Detach the journal from the transaction. Close books between preview and confirm. The failed issue leaves no posted event, number, application or new journal row.

Also check a missing tax code, a remap after preview and an unauthorized control role. Use two database sessions for the races and inspect stored legs, receipts and both companies. Repoint all controls when replacing or dropping SQL
and run `test/architecture/expected-red-live-target.test.ts` on the build branch. Each mutation keeps every bound SQL parameter referenced. Include every test that matches a changed refusal in files-mode evidence.
See `prompts/lane-lead-common.txt:25–37` and `charters/MIGRATION-RULE.md:122–125`.

## Owner decisions and first tenant

- Which tax treatments apply to refundable containers, rental security and forfeits? Approve each company's classifications and tax points before enabling money.
- Which deposit may a partial payment fund? Recommend explicit line/lot allocation. An unallocated receipt stays visible until matched.
- May staff retain a deposit for damage to a returned item? Recommend a separately assessed damage charge and confirmed settlement. Quantity forfeit means a unit stayed out.
- Should a physical return also put an empty in stock? Recommend an opt-in X9 receipt for a stocked kind. Keep exchanges and borrowed supplier pallets custody-only by default.

Before the first tenant, record each deferred floor proof in `FIRST-TENANT-OWED.md`. Exercise the actual preceding binary's named refusal and supported query,
verify old declarations still serve, and rehearse upgrade and rollback with funded, partly returned lots. Reconcile every company/currency to its control account,
outstanding trade credits and paid allocations on fresh replay. Verify tax with the owner, enforce all money/isolation controls, and review every writer and grant.
Run the build-mode hardening read, restore strict name/digest/CI gates and demonstrate the five businesses using released declarations only.
See `charters/MIGRATION-RULE.md:44,56,100–104,137–144` and `origin/packet/G12-S4-POSTING-MEMBER:docs/execution/packets/G12-S3-PAYABLES.md:5–7`.
