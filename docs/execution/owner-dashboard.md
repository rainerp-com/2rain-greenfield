# Can an owner build the ERP from reusable blocks?

**13 December 2026 · Engineering snapshot** · [Main at a1cf6d318](https://github.com/rainerp-com/2rain-greenfield/tree/a1cf6d3180afcd1b1420058c9c96c350ed51ed57) · [Custom stock fields](https://github.com/rainerp-com/2rain-greenfield/pull/289) · [Queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49117141201)

**Next milestone — a signed-in owner builds an order and moves stock from it.** **0 of 2** complete from blank. Purchased goods and shipped goods move through supplied order types. The next test saves and reopens a record with a line through its generated editor. Selecting item, unit and quantity and connecting them to reconciled stock and accounting are still ahead.

**[Shipment accounting is the next blocker](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49122750502).** The same test file passed shipment quantity checks with renamed actions and fields. When the company enabled stock accounting, posting the shipment stopped before the journal. The engine needs to reduce inventory at the stored cost, debit cost of sales and reverse the original amounts exactly. For this example, shipping three units from seven at CAD 3.25 should leave **4 units worth CAD 13.00**. That accounting result is still unproven.

**[New line fields fit the stock engine in a compiler test](https://github.com/rainerp-com/2rain-greenfield/blob/e162d4d24f832d95fe4e6704320c95b3ec639a08/test/unit/customization.test.ts).** The test created two code fields and an exact decimal with custom names. The engine accepted them for item, unit and quantity and rejected swapped roles. The owner still needs a way to connect those roles to posting. [Six checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49121083472) passed.

**[Six configurable stock fields merged in PR #289.](https://github.com/rainerp-com/2rain-greenfield/pull/289)** The receipt and shipment each used their own item, unit and quantity fields. The release supplied the mappings. PostgreSQL recorded 7 received and 3 shipped, and reconciliation confirmed **4 on hand** after retries. The test used existing record types and permissions. A signed-in owner still needs to build those records and select the fields from blank. [Test and limits](https://github.com/rainerp-com/2rain-greenfield/blob/ddb499b99/docs/execution/packets/ORDER-FIELDS-RUNTIME-1.md) · [Integrated checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49109021359)

**[Stock and purchase accounting merged](https://github.com/rainerp-com/2rain-greenfield/pull/288).** A release with renamed actions received 7 units, reserved and shipped 3, and showed 4 left. We retried each action and checked the stored receipt keys and movement rows. A separate receipt at CAD 3.25 per unit posted CAD 22.75 to inventory and clearing once. Reversing that receipt through the same action returned all 7 units, retired the original clearing claim and left stock, inventory value and clearing at zero. We retried the reversal and checked the stored journal lines. Both tests used existing record types, grants and seeded master data. [PostgreSQL tests](https://github.com/rainerp-com/2rain-greenfield/blob/77fcff6a4fbddb4d6f75a38b3538ea6a2778f6c3/test/postgres/inventory-reconciliation-shipments.test.ts) · [Hosted checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49099731645).

**[A linked record type reached the live test release](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49116957667).** In a signed-in test, the author named a record, a line table and a whole-number line field. A separate reviewer approved the proposal. We checked the active release for both required links and the numeric field, then retried publication and confirmed the release stayed put. This used the test writer, a test passkey and an existing Location record type. [Submission checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49116323304) · [Five checks for the exact change and author](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49114750747)

**[A signed-in owner published a whole-number field in testing](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49109061270/job/151064511685).** A separate reviewer approved it. Publication stopped after storage was prepared. The retry reused that work and switched the live record once. The test checked the active field against the saved proposal. Text also published. Dates and yes-or-no fields have preview coverage. [Five checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49104001649) protect the selected type. The writer runs on a test host. A separate, slower local run returned HTTP 401 before the retry. Pilot rollout and signed rollback remain open.

**How close are we?** The [21 areas below](#erp-coverage) include 3 with reusable blocks, 3 with supplied workflows, 7 with partial evidence and 8 still unverified. Areas differ in size. A reusable block proves one part of an area. We have no defensible percentage for all of NetSuite.

**What takes time?** The form, the permission to act, the stock movement and the accounting entry must still agree after a retry, configuration change or reversal. A form that saves successfully only proves the first part. Two recent successful full test runs took [30 minutes](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49071407708) and [38 minutes](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49067562382). Integration repeats those checks on the combined changes. Timeouts added further waits.

**Parallel unit checks merged.** Two of the 171 unit test files now run alongside the other 169 in [PR #287](https://github.com/rainerp-com/2rain-greenfield/pull/287). The first two jobs took [10m 08s](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49080168948/job/150973258043) and [11m 58s](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49080168948/job/150973257812) in parallel. The previous combined job hit its 25-minute limit twice. Full CI and the merge queue take additional time.

| Where it stands | What changed | What still needs engineering |
|---|---|---|
| **Merged** | [Accounting reversals and delegated permissions](https://github.com/rainerp-com/2rain-greenfield/pull/278), then [document generation, material planning and reporting](https://github.com/rainerp-com/2rain-greenfield/pull/277). A custom request can generate a standard purchase order. | Let the owner define the order that receives goods. |
| **Purchase links on main** | The receiving engine finds the order, lines and received totals through declared relationships. | Let each receiving action select its own fields, states, permissions and posting rules. Preserve the selection on retry. |
| **Sales links on main** | Tests resolve renamed orders and lines through shipment links, even alongside the supplied records. | Configure a second shipping action, reserve and ship from it and reconcile its postings. |
| **Signed-in drafts on main** | Authorized staff can preview and save a Location field for review without changing the live record. | Create, approve, publish and roll back a linked order from an empty workspace. |

**What passed since the last update**

- **[Local demo restored](audits/RENTAL-CUSTOMIZE-GAPS.md).** We replayed six saved changes in a new demo company. Delivery, check-in, repair and both draft invoice amounts passed again. A browser confirmed a parts slip for one seal kit. The balance went from 10 to 9. The previous temporary database was lost, so these are new records.
- **[Separate fields for buying and selling](https://github.com/rainerp-com/2rain-greenfield/commit/499df93210b411a9aa6c63707d92bf4da08111a2).** Both stock readers selected a different item, quantity and unit on their own document lines. The tests supply the mapping. Publishing it from Customize remains open.
- **[Moving-average reversal check](https://github.com/rainerp-com/2rain-greenfield/commit/a439a4625ec419d3d8e37ea971673d1630d3d9dc).** The costing engine now refuses to undo a receipt while a later issue remains outstanding for that item and currency. This check still needs to reach the shipment writer.

- **[Shared stock costing](https://github.com/rainerp-com/2rain-greenfield/commit/1813092bde074cf0581f9adfe3cf90dc03187e29).** Document issues now use the shared engine to distribute cents across lines in the test branch. All 144 comparison cases produced the same stored cost details as before. This is a step toward shipment accounting. The shipment journal remains open.
- **[Combined checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931)** cover the purchase and sale actions, signed-in publishing, recovery and shared costing. The full run passed. The signed-in publication and costing changes still await integration.

- **[Separate order configurations merged](https://github.com/rainerp-com/2rain-greenfield/pull/286).** Each engine can distinguish two sets of records and actions in storage tests. The [full queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49080448641) passed. An owner still needs to define and publish those relationships through Customize.

- **Staff access merged.** [PR #283](https://github.com/rainerp-com/2rain-greenfield/pull/283) closes a gap on retry. If an author loses permission, even a request for an existing draft now fails. The [full queue checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49065716559) passed.
- **Merged.** [TRAIN-11](https://github.com/rainerp-com/2rain-greenfield/pull/282) added reusable pricing, line billing, quantity limits, time totals and schedule recovery. The signed-in Builder can preview an optional text field on Location.
- **[Buying and selling merged](https://github.com/rainerp-com/2rain-greenfield/pull/284).** All six purchase and five sales actions now use [the same lookup](packets/ORDER-ACTIONS-1.md) to keep the authorized operation and its target together. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49067585512). The action lists are still supplied in code.
- **[Eleven configured action names passed locally](https://github.com/rainerp-com/2rain-greenfield/commit/5d2ee741e293cc2ce54e75f35d9429747bf2a334).** One release compiled six buying and five selling actions with new IDs. Both engines selected those IDs and refused the old ones. Nine deliberate errors were caught, including dropping a role restriction from a cancel action. This used a test definition, existing permissions and one supplied stock setup per engine. Custom fields and records, shipment accounting and end-to-end owner setup remain open. [Full checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49081453963).
- **[Two order setups in tests](https://github.com/rainerp-com/2rain-greenfield/commit/9028348f3545a700fd70293a45980f148145a917).** In separate purchase and sale tests, two sets of actions chose their own documents and links in the same storage definition. The checks rejected a shared operation ID and a crossed link. [Four controls passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49070873621). Next, read these choices from a published configuration and move real stock through each setup.
- **[Signed-in drafts merged](https://github.com/rainerp-com/2rain-greenfield/pull/285).** A staff member signed in with a passkey in Chromium, previewed an optional “Dock instructions” field on Location and saved it for review. The live record stayed unchanged. A separate database test repeated the request on another host and found exactly one proposal. Both hosts used the same writer. [Browser and database evidence](https://github.com/rainerp-com/2rain-greenfield/blob/packet/BUILDER-DRAFT-2/docs/execution/packets/BUILDER-SAVE-1.md) · [Changed label and token checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49064935796) · [Hosted passkey test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49065890638)
- **[Signed-in field publication passed locally](https://github.com/rainerp-com/2rain-greenfield/commit/896584cf583b3b9c0321f3197411780dced03285).** The test submitted a saved field twice over HTTPS. PostgreSQL held one pending request. A different account approved with a test passkey. Activation added “Delivery reference” to the existing North depot record. A retry left the live version unchanged. [Hosted checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49073980128) also caught changes to the signature and field.
- **[Approval stays with one draft](https://github.com/rainerp-com/2rain-greenfield/commit/89b85904c4784c9994260f297af9fb79521e6ff8).** The local test added an equivalent draft after approval. That draft failed to publish and could not claim the original’s success afterward. The approved draft still worked. [Combined checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49087527931) passed.
- **[Competing proposals passed locally](https://github.com/rainerp-com/2rain-greenfield/commit/f87e10b9888f58c762b3f8ecf016a579a58bee27).** A second field can no longer interfere with the first field’s pending storage change. The first field was approved and published by itself. An interrupted preparation also blocked a competing field. [Two hosted controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49077157846) passed. An approved retry subsequently passed the recovery test above.
- **Next for publishing.** Connect the restricted writer to the pilot and verify rollback and recovery. The local test used an authenticated session fixture and a signed test assertion. It covered one optional field on a supplied record. The running demo still offers preview only.

The count below changes when a signed-in owner can complete the workflow from a blank workspace.

| Connected demonstration | Owner-built buy and sell cycles | Shared engineering priorities |
|---|---|---|
| 6 of 6 change sets activated in one local company | 0 of 2 verified from blank | 7 have working pieces. All have remaining work. |

[Business tests](#business-tests) · [Seven shared capabilities](#seven-shared-capabilities) · [ERP coverage](#erp-coverage) · [Next proofs](#next-proofs)

## Business tests

| Company | Best evidence | What works | What would move it forward | Evidence |
|---|---|---|---|---|
| **Rental + repair** | Ran in demo | Booking, handover, check-in, repair, one part withdrawn and two draft invoices. | Build it through signed-in Customize, then issue, collect and reconcile. | [RENTAL-CUSTOMIZE-GAPS](audits/RENTAL-CUSTOMIZE-GAPS.md) |
| **Distributor** | Supplied orders | Standard buying, receiving, reservation and shipping work. Custom documents can use catalog prices. | Rebuild both orders from blank and process partial receipts, shipments, returns and payment. | [DIST-CUSTOMIZE-GAPS](audits/DIST-CUSTOMIZE-GAPS.md) · [SHIP-ROLES-1](packets/SHIP-ROLES-1.md) · [RECEIVE-ROLES-1](packets/RECEIVE-ROLES-1.md) |
| **Fabrication + projects** | Partial | Phases, task dependencies, parts lists, material demand, time and stage totals. | Consume materials, complete a build into stock and reconcile labor, parts and margin against invoices. | [FAB-PROJECT-GAPS](audits/FAB-PROJECT-GAPS.md) · [BOM-3a](packets/BOM-3a.md) · [BOM-5](packets/BOM-5.md) · [TIME-TOTALS-1-JOIN](packets/TIME-TOTALS-1-JOIN.md) |
| **Field service** | Partial | Jobs, dispatch, technician time, notes and customer links for existing records. | Accept a new public request, dispatch by skill and area, and reconcile parts and labor to a bill. | [HANDYMAN-CUSTOMIZE-GAPS](audits/HANDYMAN-CUSTOMIZE-GAPS.md) · [X17-S4A](packets/X17-S4A.md) |
| **Logistics** | Partial | Schedules, linked deliveries, resource rows, customer documents and proof uploads. | Run a multi-stop job with exceptions, costs and a reconciled invoice from owner-built records. | [LOGISTICS-CUSTOMIZE-GAPS](audits/LOGISTICS-CUSTOMIZE-GAPS.md) · [X14-CUSTOMER-LINKS-S2](packets/X14-CUSTOMER-LINKS-S2.md) |

### What the rehearsal proved

A fresh local company activated 39 declaration changes in six batches through the Customize service. The completed rental used three agreed days at CAD 45. Chromium showed a CAD 135 rental draft and a separate CAD 85 repair draft for the same customer, with amounts on the lines. A repeat billing attempt added nothing. The confirmed stock slip took one item from 10 to 9. The test used a real booking clock independently of the agreed dates.

The demo used scripted setup, supplied master data and local staff identities. The inspection customer was selected manually. Signed-in publishing from blank, customer signature, time recording, invoice issue and payment were outside that run. [Rehearsal and limits](audits/RENTAL-CUSTOMIZE-GAPS.md) · [General examples with project milestones and freight charges](../../test/unit/rental-customize-discovery.test.ts)

## Seven shared capabilities

These are the current cross-cutting priorities in the [engineering plan](current-plan.md). The remaining ERP areas below may need additional engines. Each proof needs a configurable path and observable results. A special case with a fixed record name does not qualify.

| Capability | Working evidence | Next proof | Evidence |
|---|---|---|---|
| **Connect records to engines** | Dated catalog prices work on two custom documents. Receiving and shipping can find renamed order links. | Publish a custom order with its own receiving or shipping actions. Run two differently named orders side by side. | [PRICE-SOURCE-2](packets/PRICE-SOURCE-2.md) · [RECEIVE-ROLES-1](packets/RECEIVE-ROLES-1.md) · [SHIP-ROLES-1](packets/SHIP-ROLES-1.md) |
| **Track open quantities** | Custom rules count linked quantities, subtract returns and cap later actions. | Receive 10, return 2 and bill 5. Show 3 available and reject 4, even on simultaneous requests. | [PROGRESS-CUSTOMIZE-1](packets/PROGRESS-CUSTOMIZE-1.md) · [P2P-2](packets/P2P-2.md) |
| **Turn records into documents** | An inspection created a repair. Line amounts created a separate invoice. A request can create a supplied PO. | Bill two jobs together, split a line and retry without duplicating a charge. | [LINE-BILL-FORM-1](packets/LINE-BILL-FORM-1.md) · [X5-DOCGEN-2](packets/X5-DOCGEN-2.md) · [X5-DOCGEN-3](packets/X5-DOCGEN-3.md) |
| **Move stock and post costs** | Renamed actions received 7 and shipped 3. A CAD 22.75 receipt balanced and fully reversed. Retrying either action left the totals unchanged. | Use owner-built order records. Book the shipment, reverse each move and reconcile inventory and the ledger once. | [PARTS-FROM-STOCK-1](packets/PARTS-FROM-STOCK-1.md) · [POSTING-BATCH-1](packets/POSTING-BATCH-1.md) |
| **Show job actuals** | Stage totals and completed time entries roll up. Recorded hours can include unapproved time. | Show approved hours, labor cost, parts cost, billed value and margin. Correct a time entry and void a bill. | [TIME-TOTALS-1-JOIN](packets/TIME-TOTALS-1-JOIN.md) · [STAGE-TOTAL-FORM](packets/STAGE-TOTAL-FORM.md) |
| **Repeat and approve work** | Single approvals, pause, retry and recovery exist. Repeated work still needs a safe owner setup. | Recover one missed cycle, get the right approvals and prevent execution after access is revoked. | [SCHED-2b](packets/SCHED-2b.md) · [TRAIN-10](packets/TRAIN-10.md) |
| **Extend supplied records** | Location uses the shared field and relationship blocks. Transaction templates still have special wiring. | Copy and extend a transaction. Upgrade the original and reverse an older transaction without changing its meaning. | [PKG-CHAIN-1](packets/PKG-CHAIN-1.md) |

## ERP coverage

This is a working map of representative workflows informed by [Oracle’s NetSuite user guide index](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/preface_3710621755.html). Editions, localizations and extensions vary. A count of rows cannot establish a NetSuite completion percentage.

- **Reusable** means the listed building block works across record definitions in the demo or candidate. A full business process may still require engineering.
- **Supplied** means the installed application can do it. A replacement assembled by the owner remains unproven.
- **Partial** means parts work in isolation, in tests or through an API. The complete owner workflow remains open.
- **Unverified** means this inventory lacks proof of a working end-to-end workflow. Absence of proof does not establish absence of code.

| Area | Status | Current evidence or starting point | Remaining work or proof | Reference |
|---|---|---|---|---|
| **Record builder** | Reusable | Types, fields, links, lines, forms, statuses and validations | Full signed-in authoring, approval, publish and rollback | [BUILDER-PREVIEW-1](packets/BUILDER-PREVIEW-1.md) · [LINE-ROWS-1](packets/LINE-ROWS-1.md) |
| **Reports and analytics** | Reusable | Saved views, groupings, metrics and a limited pivot | Period comparisons and owner-built dashboards across records | [REPORTS-1](packets/REPORTS-1.md) · [RB-1](packets/RB-1.md) |
| **Customer documents** | Reusable | Templates, upload, decision and signature links | Authenticated customer and vendor portals with scoped access | [SIGN-SLOT-CUSTOMIZE-S3](packets/SIGN-SLOT-CUSTOMIZE-S3.md) · [X14-CUSTOMER-LINKS-S3](packets/X14-CUSTOMER-LINKS-S3.md) |
| **Sales and fulfillment** | Supplied | Sales orders reserve and ship. Custom price lookup works separately. | Custom order through partial shipment, return, invoice and collection | [SHIP-ROLES-1](packets/SHIP-ROLES-1.md) · [PRICE-SOURCE-2](packets/PRICE-SOURCE-2.md) |
| **Purchasing and receiving** | Supplied | Supplied orders receive goods. A custom request can raise one. | Custom PO through receipt, return, vendor bill match and payment | [RECEIVE-ROLES-1](packets/RECEIVE-ROLES-1.md) · [X5-DOCGEN-3](packets/X5-DOCGEN-3.md) |
| **Inventory and warehouse** | Partial | Stock movements, availability and confirmed parts slips | Costed custom movements, units, lots, serials, bins and pick / pack | [PARTS-FROM-STOCK-1](packets/PARTS-FROM-STOCK-1.md) · [DIST-CUSTOMIZE-GAPS](audits/DIST-CUSTOMIZE-GAPS.md) |
| **Projects and field service** | Partial | Stages, dependencies, resource bookings, time and logs | Labor rates, costs, profitability and dispatch rules | [FAB-PROJECT-GAPS](audits/FAB-PROJECT-GAPS.md) · [TIME-TOTALS-1-JOIN](packets/TIME-TOTALS-1-JOIN.md) |
| **Manufacturing and planning** | Partial | Nested parts lists and projected material needs | Routing, capacity, work in progress and finished goods | [BOM-3a](packets/BOM-3a.md) · [BOM-5](packets/BOM-5.md) |
| **Receivables and payables** | Partial | Custom documents, line charges, applications and posting roles | Aging, statements, payment runs and reconciliation from owner setup | [OPEN-ITEM-1](packets/OPEN-ITEM-1.md) · [POSTING-BATCH-1](packets/POSTING-BATCH-1.md) |
| **Accounting and reporting** | Supplied | Manual journals, ledger detail and trial balance | Configurable balance sheet, income statement, budgets and close | [LEDGER-REPORTS-1](packets/LEDGER-REPORTS-1.md) · [TRAIN-10](packets/TRAIN-10.md) |
| **Pricing and recurring billing** | Partial | Catalog prices and interval charges | Subscription amendments, renewals, proration and automated runs | [PRICE-SOURCE-2](packets/PRICE-SOURCE-2.md) · [LINE-BILL-FORM-1](packets/LINE-BILL-FORM-1.md) |
| **Workflow and approvals** | Partial | Record triggers, dates, approvals and scheduler recovery | Recurring owner rules, approval chains and delegated actions | [SCHED-2b](packets/SCHED-2b.md) · [TRAIN-10](packets/TRAIN-10.md) |
| **Access, AI and integrations** | Partial | Demo drafting, supervised actions, basic imports and signed-in field preview | Role authoring, signed-in publishing, broader imports and connector retries | [AGENT-3](packets/AGENT-3.md) · [ONBOARDING-IMPORT-1](packets/ONBOARDING-IMPORT-1.md) · [BUILDER-PREVIEW-1](packets/BUILDER-PREVIEW-1.md) |
| **CRM, marketing and support** | Unverified | Contacts, stages and lists could model a pipeline or case queue | Prove campaign to order, incoming case to resolution and outbound communication | [HANDYMAN-CUSTOMIZE-GAPS](audits/HANDYMAN-CUSTOMIZE-GAPS.md) |
| **Banking and payments** | Unverified | Payment records alone cannot prove settlement | Import, match and reconcile a bank statement and settle payments | No end-to-end evidence recorded |
| **Global finance and tax** | Unverified | Company, currency and tax fields cover only part of the workflow | Test exchange rates, consolidation, intercompany, multiple books and localization | [TAX-2](packets/TAX-2.md) |
| **Assets and revenue recognition** | Unverified | Registers and date rules are possible starting points | Depreciate, defer, recognize, amend and reverse by period | No end-to-end evidence recorded |
| **HR and payroll** | Unverified | Worker records and time logs cover inputs | Prove leave, payroll, deductions, remittance and reconciliation | No end-to-end evidence recorded |
| **Commerce and point of sale** | Unverified | Catalogs and order records cover inputs | Test storefront, checkout, tender, refunds and settlement | No end-to-end evidence recorded |
| **Mobile and offline work** | Unverified | Selected mobile browser forms have tests | Prove disconnected entry, synchronization and conflict handling | [STAGE-TOTAL-FORM](packets/STAGE-TOTAL-FORM.md) |
| **Product configuration and quoting** | Unverified | Basic quote records and prices cover inputs | Test product options, compatibility rules, pricing and order conversion | [PRICE-SOURCE-2](packets/PRICE-SOURCE-2.md) |

## Next proofs

Proposed order for measuring progress. Work on independent capabilities can run in parallel.

1. **Publish from a blank workspace.** A signed-in owner creates, approves, publishes and rolls back a linked document using Customize. No scripts or hand-edited definitions.
2. **Buy with a custom order.** Configure a new order, receive 10, return 2 and bill 5. Show 3 available, reject overbilling and reconcile stock and ledger.
3. **Sell with a custom order.** Price a line, reserve, partially ship, return, bill and collect. Retry and reverse without duplicate stock movements or postings.
4. **Repeat in another business.** Reuse those same operations for fabrication and service. Roll labor, stock and invoice facts into one project margin.
5. **Close the remaining coverage gaps.** Turn each unverified area into a representative workflow. Count it only after an owner can assemble it and the resulting records reconcile.

## How to update

At a checkpoint, update the date and commit links, change only the rows supported by new evidence, and identify the next observable test. Keep expectations of refusal separate from successful business transactions. Only count an order cycle after a signed-in owner can assemble it without developer changes and the resulting quantities, money, permissions, retries and reversals check out. A branch test stays labeled as a candidate until the integrated build passes and lands.
