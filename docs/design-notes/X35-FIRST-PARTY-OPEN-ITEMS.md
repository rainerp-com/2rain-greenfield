<!-- Pinned copy of origin/notes/X35-FIRST-PARTY-OPEN-ITEMS at d93e125cc (base 45f25fe3d), brought onto the
     trunk by ACCT-DOC-CORE (design read ACCT-DOC-POSTING-DESIGN, amendment 1). Read
     docs/design-notes/ACCT-DOC-POSTING.md (origin/packet/ACCT-DOC-POSTING-DESIGN) first; where the two differ, that note
     wins. Corrections: the journal writer is north_star_internal.ledger_write_entry (not platform.); X3 guarded moves
     are on main (migration 0087, CROSS-RECORD-RULES-S1 guardMove), so no slice builds its own. Line and migration
     numbers below are those of the old base. Issue-with-application and the zero-total void are built generically by
     ACCT-DOC-CORE (migration 0141 on its base; packet record docs/execution/packets/ACCT-DOC-CORE.md). -->

# X35 · Issue and settle shipped invoices and bills on the open-item core

Lane P design decision, against `45f25fe3d` (G12 through the posting member, migration 0089). Build after that stack lands on main.
A clerk who invoices a shipment or pays a supplier should be able to follow the balance from the order line to the application, tax assessment and journal entry.
**Rule 17.** Any company-owned document can charge or settle a counterparty in one currency from reviewed amounts, with declared source evidence, tax treatment and posting roles, whether it bills goods, rental time or a repair.
Rules 19/20 put the names, links and business choices in released definitions. The same governed operations must work with a tenant's unrelated type and field names.

## Which definitions move

In the code references, `P/` means `packages/postgres-provider/src/`, `C/` means `packages/canonical-model/src/`, `D/` means `packages/domain/src/`, and `S` is `P/settlement-capability-executor.ts`. Migration numbers refer to files in `db/migrations/`.
The audit recommends moving the money, replacing the line copier and retiring the tax twin (HANDCODED-AUDIT, recommendations 1, 2 and 7). X35 takes those parts. Price-list selection stays with G15.
The shipped v6 package has ten affected routes. Invoice post/void, customer payment/credit post and sales order release/reopen select receivables. Bill post/void and vendor payment/credit post select payables.
The one-line source is `apps/web/release/app.authored.json:1`. The bindings are in `P/receivables-capability-executor.ts:25–56` and `P/payables-capability-executor.ts:25–57`. Their shared writer explicitly promises “No ledger” at S:51.
Change the definitions assembled at `D/app/builder.ts:78–101`, `D/sales/definition.ts:639–690,1043–1171` and `D/purchasing/definition.ts:938–979`. Keep user-facing document IDs and action IDs where their meaning survives. Carry the four v6 collections through composition and deduplicate their capability requirements (`D/app/builder.ts:345–365,392–405`).

| Shipped definition | Open-item declaration | G12 counter leg at issue |
| --- | --- | --- |
| customer_invoice + customer_invoice_line | receivable debit, net lines, output tax | Credit each declared income role |
| vendor_bill + vendor_bill_line | payable debit, net lines, input tax | Debit each declared cost role including its allocated nonrecoverable tax |
| customer_payment / vendor_payment | credit in its own direction, positive entered amount, untaxed | Debit undeposited funds / credit the selected cash account |
| customer_credit / vendor_credit | credit in its own direction, positive lines | Reverse the selected income / cost and any evidenced tax against the original tax point |

The debit/credit field describes the item's side relative to its counterparty. G12 translates a payable debit item into a **credit to A/P**. See `C/open-item-schema.ts:16–61` and migration 0087:126–194.
Declare a required counterparty relation, create-only currency, civil document and due dates, distinct exact-decimal subtotal/total/applied/balance roles and a five-state machine. Number and frozen figures start absent.
Bind draft-only parent and line edits, person-confirmed issue/void, and four application types (payment or credit to charge, one pair per direction). Split “paid” and “credited” displays by summing live applications of each type.
For credit adjustments entered today as one amount, present one explained line. Use an explicit exempt code for an allowance with no tax effect. A tax correction selects original lines, code and tax point and shows its gross credit before confirmation.
Declare document tax on the lined types, with a required catalog code and protected header tax total. Payments carry currency and no tax declaration. Declare one versioned `openItemPostings` rule per type, plus the company's governed account-map operation.
The binder prohibits another posting owner on the same type. It requires company ownership, exact scales, currency, a counterparty and a parent-scoped line relation (`C/open-item.ts:539–574,611–740,752–855`).
There is a branch discrepancy in the audit. The v6 `openItems` and `openItemApplications` keys exist, and a tenant fixture authors both at `test/helpers/open-item-fixture.ts:477–506`.
The Customize dispatch here has `declareDocumentTax` and `declareOpenItemPosting` (`packages/customization/src/apply.ts:238–241`), but lacks `declareOpenItem`. Supply that general authoring member and application authoring, including AI draft/replay, before claiming point-and-click parity.
Have the shipped declarations and a differently named tenant example compile through the same binders. Do not mount a first-party adapter to fill in missing roles.

## What must work before either family changes writer

| Clerk's action | Existing block or work needed |
| --- | --- |
| Invoice a shipment | X5 supplies declared links and classified lines. Add PROGRESS-QTY for each source line. If 10 were ordered, 6 shipped and 4 already invoiced, offer 2. Read corrections and voids under the source lock. |
| Bill a receipt | X26 binds the PO line, receipt and supplier reference. Three-way match shows ordered, received and billed per line, including the agreed price and receipt unit. Refuse uncovered quantity or an unexplained variance. Supplier returns are a separate X26 outcome. |
| Apply a discount | LINE-TOTALS computes quantity × unit price × (1 − percent/100), in exact decimal, rounded once to line cents. Keep the price, quantity and discount as evidence. A 100% discount produces zero. See `C/line-totals.ts:12–27` and `test/unit/line-totals.test.ts:87–109`. |
| Carry freight and fees | Supply separate positive charge lines with their own code, role and source. Claim each order charge once on its first live document under the order lock. Void releases that claim. Preserve the goods-only subtotal and pretax charges as display breakdowns of the core subtotal. |
| Set dates and terms | Preserve the entered sales date, the bill's issue day in the company calendar and civil due date from the order terms (S:1100–1148). Re-review if the computed day changes overnight. |
| Number the document | Use the issue transition's per-company, per-type series (INV, PAY, CM, BILL, VPAY, VCM). Show a draft reference until issue. Allocate last in the transaction. Refusal rolls the counter back, retries return the same number, and void retains it. See migration 0076:128–156,178 and billing ruling 14. |
| Post a payment or credit against one document | Add a declared issue-with-application option to the core for these four actions. Confirm the source, stored target link, amount, both revisions and posting plan together. Issue the source and apply the full amount in one transaction. Keep its positive amount bounded by the target's open balance. |
| Pay part, correct or void | Existing Apply locks both ends, supports partial use and sums all application types. Unapply archives application rows and restores both balances. Void withdraws tax, releases supply and reverses original journal legs even after a remap. Offer corrections only under their own permission. |
| Void a fully discounted shipment | S:1188–1197 allows void on an unapplied zero-total document. The core issues zero as settled and only voids open (`P/open-item-capability-executor.ts:1333,1714–1731`). Extend the declared void path to settled zero with zero live applications, so its quantities can be invoiced again. |
| Prevent a duplicate supplier bill | X13 must enforce a nonblank, trimmed, case-folded reference per tenant/environment/company/supplier among live issued bills, including paid ones. Drafts may collide. Concurrent issue admits one. Voiding releases the reference. See S:823–861,918–941. |
| Release or reopen an order | Move the two sales routes to declared lifecycle guards (X3/G13). Check complete ship-to, hold, currency and exposure under the customer lock. Sum open balances plus uninvoiced commitments once. Reopen only with no live invoice. Mirror the purchasing live-bill guard. |
| Read cost, margin and exposure | Bind progress, live state, item/unit/source links, quantities, dates, currency and pretax charge roles to the read models. Only goods lines consume receipt or shipment quantity. Keep per-order match, aging, paid/credited, invoice margin and credit-limit answers through the switch. |

Rulings 1 and 15 in BILLING-RULINGS keep discounts in the line net and currency fixed at creation. For exposure, preserve the distinction between a new commitment (hold/limit can refuse) and issuing delivered work. Open billing drafts already counted in exposure are replaced by the issued balance once (ADR-0084:13).
The old quantity and first-charge checks are S:380–422,888–890,965–1061. The copier at S:1063–1098 writes every field by name. A generic generation rule needs **both** its mapping and a concurrency rule.
X5 stages a versioned proposal from scoped, stored order/receipt/shipment facts. Record stable proposed line IDs, source revisions, net progress, once-only charge identities, role, tax code and earned-through company day.
Keep the empty-target check for order-origin documents in ADR-0084:11. Store the reviewable proposal separately from the target's lines. At Issue lock the source order and progress in stable order, recompute, and materialize the exact reviewed lines once. A changed source, foreign line or competing issue requires a fresh review.
Extend G12 review to price that stored proposal through the same tax and posting planner used at commit. Bind its digest and the empty target's revision. On materialization verify the resulting line set, amounts and posting legs before consuming the number or committing.
X1 already carries net cents, role and code. Its supply API needs declared fields for provenance, quantities, units and charge classification (`P/open-item-capability-executor.ts:1974–2029,2146–2176`). Require the real earned day from the source. Migration 0087:265–269 refuses missing or future earned-through.
Billing-origin drafts keep their own supplied-line and charge-set fences, with separate hand-added lines and no order claim. Preserve earned versus advance treatment. Advance posting awaits deferral under ADR-0093, amendment to §§1/6.
Issue-with-application reuses core validations, the company-scoped sorted item locks and the equal-posted-status check at commit. One receipt covers both writes, one journal entry records the payment/credit, and applying generates no second entry.
Require each separately authorized leg (issue and apply) in the composite decision. Extend the deferred check at 0083:310–331 to the declared combined action, so an entry on just one end cannot commit.
A failed apply rolls back the source issue, number, tax and journal. A lost response replays the same application ID. Two independent gateway calls would leave a posted, unapplied payment if the second failed.
See S:1222–1305, `P/open-item-capability-executor.ts:1480–1593,1676–1786` and migration 0083:310–331. Positive entered settlements remain distinct from taxed credits with lines.

## Tax, ledger and two reproducible money checks

Replace the `tax_code` record, copied rate columns on lines/charges and the percent calculators. Change party/item defaults, order pickers, totals, credit exposure and order generation to read catalog business keys and use the governed preview.
Today's blank code means untaxed and a chosen code with missing rate means unstated (`P/commercial-read-model.ts:109–129`). Represent a deliberately untaxed supply with an effective zero/exempt code. Missing, unreadable, inactive or unknown classification cannot silently waive tax.
Migration 0072:52–76 supplies versioned starter codes/components. Migration 0081:170–218 assesses at the tax point, rounding once per component over the document. Store that assessment once on issue. The posting reads its frozen evidence and 0085's line allocations.
This changes rounding on **new** documents. Three CAD 0.10 lines at 5% yielded 0.03 under the old per-line rule and yield 0.02 under the component rule. Show 0.32 at review and issue. Never recompute a previously issued 0.33 obligation.
Bind a BC starter chart per company. Use A/R 1100, revenue 4000, other income 4500, A/P 2000, operating expense 6000 and other expense 6900. For payment receipts use 1050 undeposited funds. Explicitly map outgoing cash to the company's chosen bank (starter 1010).
Bind output `ca.gst` to 2100 and `ca-bc.pst` to 2110, and recoverable `ca.gst` to 1300. Present the proposed starter mappings for confirmation. Read company account IDs at posting. Codes here identify starter rows only.
Map lookup prefers exact currency then the company's currency-neutral binding for that role and qualifier. Only an unqualified role may use a single active matching account. Missing component, ambiguous cash or inactive destination refuses. See migrations 0074:195–232, 0086:49–94 and 0087:175–194.
With open books, issue writes assessment, issue number, disposition, balanced entry and trust evidence atomically. Closed books refuse. Surface G12's `booksNotStarted` and `zeroTotal` dispositions when no entry exists. Apply requires equal issue-entry status on both ends.
Keep the owner refusal for payable `cost_of_sales` and `inventory_asset` through X22 (`C/open-item.ts:550–563`). Require an explicit supported purchase treatment. A stock bill that requires capitalization stays a visible, unissued draft until X22. Never silently relabel it as an expense.

**Sale, CAD.** Ship 2 units at 50.00 less 10% (90.00), a second line at 80.00 and a third at 40.00. Apply GST+BC PST to all three. The 210.00 base bears 10.50 GST and 14.70 PST. Issue total and open balance are 235.20.
The journal reads Dr 1100 for 23,520 cents, Cr 4000 for 21,000, Cr 2100 for 1,050 and Cr 2110 for 1,470. Compare the old 12% result of 25.20 with both frozen components. A correct gross alone would miss a misposted PST leg.
Receive 100.00 against that invoice (Dr 1050, Cr 1100). Apply a 22.40 credit for 20.00 net plus 1.00 GST and 1.40 PST at the original tax point. Paid 100.00, credited 22.40, applied 122.40, open 112.80. A further 112.81 refuses. The net A/R control equals 112.80.

**Purchase, CAD.** Receive 8 units at actual cost 10.00 and 2 at 10.00 on a second line. A GST-registered BC company expressly expense-codes this purchase and adds 20.00 freight on the first bill. All three lines use GST+BC PST.
Goods 100.00 + freight 20.00 gives a core subtotal of 120.00. Recoverable GST is 6.00 and nonrecoverable PST is 8.40. Dr 6000 128.40, Dr 1300 6.00, Cr 2000 134.40. Pay 50.00 and the bill balance and net A/P are 84.40.
ADR-0067:38–43 allocates the **pretax** 20.00 freight by actual receipt value, 80 to 20. The two receipt portions become 96.00 and 24.00, or 12.00 per unit before any sale. Payment/credit has no effect on that allocation. An unapplied bill void removes the allocation.
Use the existing allocator at `P/inventory-landed-cost.ts:81–137`. Replace the named bill reads at `P/inventory-valuation-read-model.ts:208–259,312–314`. Unknown receipt cost stays unknown even when the PO has a price. Valuation remains a derived inventory read.

## Entry points and information boundaries

UI (including counter sale), direct semantic gateway and AI operator use the released operation and the same server review. G12 binds the human grant to the release fence, revision, line-set digest, total and posting digest (`packages/runtime/src/semantic-operation-gateway.ts:372–383,858–886`).
Workflow and import may generate authorized drafts. A request to issue/apply/void/unapply must present the required decision on its supported channel or refuse before any write. X2 consumes committed transition occurrences. It grants no authority to post.
Class 6 includes create/update/archive/restore, line edit, bulk import and assistant tools. Remove protected figures, posted state and application CRUD from their input catalogs. Use the same draft-only guard on every line writer. Recheck current permissions even on replay.
Class 1 derives the company from the stored item, then checks tenant, environment and company on both ends, source lines, progress, map, registration and reads. Bind the grant to this decision. Verify the same party identity on both links, including when the party master is shared. The client cannot choose a wider scope. Keep currency and direction checks under lock.
Class 4 requires three distinguishable answers. An authorized empty history gives zero billed. An absent receipt cost gives unknown coverage. A denied bill/line dependency withholds the amount and disables the action without revealing whether a bill exists.
Pin the channel matrix on the shipped release. For each channel assert one authorized disposition/application or an explicit refusal with no changed rows. Attempt protected-field writes through every generic input, including imports. A scoped principal given another company's real ID must receive the same answer as for an absent ID.
If read-back alone becomes denied after commit, return committed status and permitted receipt evidence with the fields withheld. Never offer another payment as a retry. See `P/commercial-read-model.ts:370–401` and `P/open-item-capability-executor.ts:277–311,726–752`.

## Landing sequence and release evidence

One serial lane owns each slice. Each cutover activates one complete family with its readers, grants, tests and seed. The active release selects exactly one money writer per type.
Current operation floors are 10 for open items, 14 for tax, 15 for historical untaxed posting, 16 for mapped receivables and 17 for posted payables. Both mapped cases use issue/v2 (`C/open-item.ts:59–62,91–115,947–952`).
X1 classified billing drafts use surface floor 69, X2 transitions 70. G12 s4 reads the existing issue binding with 0089, without a new query member. The branch tops are operation 17, query 8, surface 70 and migration 0089 (`C/reader-rungs.ts:112–179`).

1. **Reviewed generation and progress.** Deliver the tenant authoring and the X5/PROGRESS-QTY dependencies above on a tenant-named document. Demonstrate two competing drafts for the same six shipped units. Only one can issue them.
   Proposed 0090 for scoped proposal/claim evidence and its grant functions, operation 18 for the new reviewed generation contract and query 9 for declared progress. Use surface 71 only if emitting a new surface member. Keep both shipped families on their existing routes during this slice.
2. **Receivables, including the counter sale.** Switch invoice, payment, credit, their application types, order confirm/reopen, margin/exposure and sales tax reads in one release. Resolve X3/G13 guards here or take their landed definitions. Exercise the 235.20 sale through to the 112.80 balance.
   Proposed 0091 and operation 19 for atomic issue-with-application and the zero-total void admission. Include the exact-target grant, deferred disposition/application checks and rollback. Mapped receivable issue itself still needs only 16. Purchasing continues on its intact legacy family.
3. **Payables and valuation.** Switch bill/payment/credit, receipt matching, X13, the PO lifecycle guards, landed-cost reads and purchasing tax together. Show the 134.40 bill, its balance after payment, then void a separate unsettled bill and inspect valuation.
   Proposed 0092 for scoped live-reference enforcement, operation 20 for its declared guard, and query 10 if the landed-cost role binding adds query bytes. Reuse earlier X13/X26 rungs when already landed. Payable issue requires at least 17. Remove the last legacy registration at activation.
4. **Delete the old machinery.** With both families already running on core, remove the unreachable provider and tax code and close the class 5 checks below. Install the fresh shipped release and repeat both journeys. No new migration or reader rung for deletion alone.

Numbers are provisional per family. Renumber new migrations/rungs at merge, take the maximum required floor in each emitted catalog, and omit new keys on unrelated releases. A changed strict-parsed contract needs a named older-reader refusal. Use rule 21's preceding-binary rehearsal before the first tenant.
ADR-0066:28–43 and rule 24 apply. Re-baseline the disposable first-party release at each incompatible cutover. Migrate **no** old invoice, bill, number or balance rows. Never backfill a journal entry or infer components by splitting a stored percent.
For each family capture the predecessor examples on a separate disposable database. Re-run the same source business actions on a fresh successor database. Compare line nets, goods/charges, tax, total, paid, credit, balance, source quantities and valuation. Verify new journal legs independently.
Generate `apps/web/release/app.authored.json` from the builder (`apps/web/scripts/generate-app-authored.ts:4–19`), then rebuild `app.compiled.json` with `build:app-release -- --pre-tenant-rebaseline`. Recompute normalized bytes, release root, storage/operation/query/surface/agent projections and policy bindings affected by the new operations.
Reset local demo storage and reseed through the governed operations (`apps/api/src/composition-root.ts:611–640`). Replace distributor tax UUID/rate seeds (`D/app/seed.ts:139–150,528–542`) with catalog codes, reviewed versions/registration, chart, component bindings and books start.
Seed EXEMPT and any retained HST demo case explicitly through the catalog. Fresh drafts obtain legal numbers only by Issue. Rebuild affected release/golden fixtures, language coverage, `db/schema.snapshot.json` and `test/postgres/fresh-tenant-full-replay-schema.snapshot.json` from their generators. Check app and demo releases. Keep historical-reader fixtures separate.
A failed development cutover restores the matching predecessor release **and** its disposable database. A release toggle cannot make older writers safe over newly posted rows.

## Delete by following the callers

Remove `P/settlement-capability-executor.ts`, `P/receivables-capability-executor.ts` and `P/payables-capability-executor.ts`, their package exports and factories. Product registration and verified fixtures must install the same general engines (`apps/api/src/erp-capabilities.ts:7–26`).
Remove old capability requirements, permission bindings and domain exports. Keep historical event decoders where a retained fixture needs them. Bind new consumers to open-item events and X2 occurrences exactly once. Replace Task/action child lists (`D/app/capability-children.ts:60–71`), workflow/agent discovery and the direct route fixtures. Resolve every active operation against its released binding at boot.
Remove legacy tax fields, header fee-rate fields, rate-copy pickers and rate math from commercial, credit and valuation callers, including `D/app/order-entry.ts:509–519,628–672` and `P/credit-read-model.ts:219–228`. Keep exact net arithmetic that still serves valuation.
Retarget `test/postgres/{receivables,payables}.test.ts`, valuation and browser counter-sale/credit/bill journeys. Replace internal spec/helper calls with released operations. Update both customization boot fixtures, the verified-release and full-replay generators, CI selectors and writer inventories.
Inspect mutation files, selectors and anchors in `test/evidence/*.expected-red.json`, including WORKFLOW-3-s1 (writer inventory at lines 242–248 and 371–375), GUARD-WIDEN, OPEN-ITEM-1, X1, X2 and G12. Retarget each displaced claim to an observed failure on the shipped release. Retire a control only when its behavior is gone or another live control kills the same defect.
Remove the settlement manifest entry (`test/architecture/engines.manifest.json:80–89`) and both name-guard fixture allowances. Lower `test/architecture/first-party-names.baseline.json` with `guard:lower-baseline` in the conversion commits. Check PRESS010–015 in strict mode despite build-mode reporting.
Class 5 exit requires zero executable references to the old factories, helpers, capability IDs and percent-tax path across source, generated release, tests, controls and package exports. Historical records can retain their citations. There is no fallback route.

## Silent-harm controls for the build

Each mutation must fail an observation on the released app. A balanced journal or a successful response alone cannot establish these claims.

| Break one thing | Observation that must turn red |
| --- | --- |
| Drop the line discount at generation | The 90.00 line, 210.00 subtotal and 235.20 opening balance all move on the shipped sale. |
| Round GST separately on each line | Three 0.10 lines must yield one assessment, GST 0.02 and a 0.32 receivable with the same journal total. |
| Remove the source-line remaining-quantity check at Issue | Race two reviewed drafts for the same remaining two units. Exactly two units and one first-live freight charge may reach issued lines. |
| Read only goods lines when summing landed charges | The 134.40 bill still balances, but the persisted receipt inputs must reproduce 96.00 and 24.00 of landed value. |
| Apply to the first eligible invoice of the same customer | Choose the second of two equal 235.20 invoices. A 100.00 payment leaves the first at 235.20, the second at 135.20, and one application to the second ID after retry. |
| Resolve the PST leg using the GST binding | Confirm the persisted 1470 cents on 2110 and 1050 cents on 2100. The combined tax and entry still balance under the mutation. |
| Drop the stored-company predicate in review | Use an A-only principal and the correct B document ID in the same tenant/environment. The preview must withhold B's existence, tax and accounts, and yield no grant or mutation. |
| Restore a legacy route on one shipped action | Walk the compiled catalog and invoke the action through the product gateway. Each of the eight money actions must resolve to its core binding and produce the expected disposition or application. A missing binding must refuse activation. |

## Questions for the design read

1. Where should order-generated lines live before confirmation? Keep them in the stored X5 proposal until Issue. This preserves ADR-0084's empty-target check and lets the clerk see the exact G12 entry.
2. Should posting a payment and allocating it become two operator decisions? Keep one confirmed, target-bound transaction for the shipped task. A separately declared on-account receipt can still use core Issue and later Apply.
3. How should the clerk explain a gross credit? Require a selected tax treatment. Show the underlying original lines for a tax reversal and an explicit allowance for a tax-neutral adjustment. Guessing the split would change the tax accounts.
4. Which purchase treatment can ship before X22? Offer declared expense treatment with separately derived landed cost. Refuse a requested inventory or cost-of-sales posting until stock posting can relieve it.
5. What evidence is sufficient for the rounding change? Pin both the matching 235.20 case and the three-dime difference in the predecessor/successor comparison. Adopt component rounding for fresh issues and preserve prior disputed totals in the comparison record.
