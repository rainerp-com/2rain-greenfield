# FROM-BLANK-JOURNEYS-1 — Scoreboard: a purchase and a sale from a blank company, with each remaining operator or service step named

Status: Built (merged at da6663bdc); integrated batch-242 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50264877820
Tier: test and helper files only. No production code, no migration, no grant added or widened. Shard wiring for 113 and 114 (111 and 112 in the lane; renumbered at the batch-242 merge, where batch-241 already held 111 and 112) in `.github/workflows/ci.yml`, `package.json` and `scripts/run-matrix.sh` follows how shard 110 was added. The `.github` change needs the orchestrator's Critical read before it is queued (AGENTS §5).

## Claims

1. `test/postgres/from-blank-purchase.test.ts` (shard 113). The owner enrolls and signs in, publishes 4 designs (supply plan, priced receipt, supplier bill, supplier payment), each approved by an invited second person. The owner then sets the books start and the Canadian v2 starter chart, receives 5 units at CAD 4, issues the bill, pays it and applies the payment. Net balances: inventory +20.00, received not billed 0, payable 0, cash -20.00. Both documents are settled, and applying the payment posts nothing.
2. `test/postgres/from-blank-sale.test.ts` (shard 114). Same start. Four designs: an order with stock issue and invoice, a customer receipt, a supply plan and a priced receipt. The owner receives 10 units at CAD 2.50, ships 6, invoices CAD 33.06, then enters, issues and applies the receipt through the signed-in forms. Net balances: revenue -33.06, cost of sales +15.00, receivable 0, undeposited funds +33.06 (cash received, not yet deposited), inventory +10.00, received not billed -25.00. The stock list shows 4 on hand.
3. Every step not done through a signed-in request goes through `test/helpers/from-blank-debts.ts`. Each journey asserts its exact debt set with `assertDebts`, so retiring a debt is a one-line change in that set.

## Debts: what a real owner cannot yet do, and what would remove each one

| Debt (P = purchase, S = sale) | Where the step runs now | What would remove it |
|---|---|---|
| `operatorInstallsTenantWithCompany` P S | `createComposedApplicationRuntime` with `COMPOSED_APPLICATION_INVENTORY_SCOPE`, called by `withStaffBrowser` | A signed-in tenant and company onboarding flow (none exists) |
| `fixtureSeedsFirstLocation` P S | fixture role plus `location_create` in `withStaffBrowser` | Test-only change: the owner creates the location on `surface.location_form`, then opens the Builder from that page |
| `operatorInvitesFirstOwner` P S | `bootstrapStaff` (`apps/api/src/staff-identity.ts`, `staff-main bootstrap`) | Owner self sign-up (none exists) |
| `operatorGrantsOwnerInstalledPermissions` P S | the grant loop in `withStaffBrowser` (`bootstrapStaff` gives the owner role but no permissions) | `bootstrapStaff` or the installer grants the installed release's `currentPolicyBindingsFromPermissions` to `staff-owner` |
| `operatorGrantsCustomizeAuthor` P S | `grantPreview` (`staff-builder-preview.ts`), from `beginPlanning` | The owner grant above includes `permission.customize_author` |
| `operatorMakesReviewerEligible` P S | `provisionDecisionMembership` and `platform.set_release_approver_eligibility`, in `inviteReviewer` | An owner decision on `/staff` (`staff-identity-http.ts`) that grants decision membership and eligibility. The 0118 `staff_membership_authority` path needs the owner's own eligibility, which an operator also sets |
| `serviceAppliesReviewerDecision` P S | `applyCustomizationProofs` / `applyStaffDecision` (`apps/api/src/staff-decisions.ts`) plus the competing-proof check, in `inviteReviewer` | The decision verifier deployed as a worker (today it runs only as the operator's `staff-main decisions` command), or applied when the reviewer confirms |
| `serviceActivatesApprovedRelease` P S | `PostgresCustomizationService.activate` (`customization-service.ts`), in the fixture's `review.activate` | A deployed `PostgresModuleStorageMaterializer.executeApprovedAttempt` plus `runDecisionVerifier`, the path `staff-receipt-payable` already shows ending in `SWAPPED_VERIFIED` |
| `operatorGrantsPublishedPermission` P S | `planGrant` (`staff-planning-session.ts`), including grants inside `publishInflowDesign` and `publishSupplyForSale` | Assigning a published role on the decisions page (0118, BUILDER-STAFF-PUBLISHED-GRANT-1) once the owner is eligible, or granting the author's new permissions at activation |
| `operatorGrantsTemporaryBookkeeper` P S | `provisionStaffBookkeeper` (`LEDGER_BOOKS_GRANT`), in `prepareStockAccounts` and `ownerRetiresAccount` | `permission.books_configure` included in the owner's grants |
| `operatorDesignatesStockAccounts` P S | `north_star_internal.stock_enrol_company`, via `actualReceiptBooks` (P) and `enrolBuilderBooks` (S) | A published owner operation that applies the selection `reviewStockBooksSelection` (`published-stock-books-selection.ts`) already reviews |
| `operatorDesignatesCostOfSales` S | `north_star_internal.stock_designate_cost_of_sales`, via `enrolBuilderBooks` | The same apply operation for the cost of sales slot |
| `operatorEnablesStockBooksRoute` P S | `north_star_internal.stock_enable_document_books`, via `books.enable` | Route enablement in that apply operation or at activation |
| `serviceSendsOwnerCommand` P S | `staffDocumentGateway`: an in-process gateway under the owner's session, with confirmations from `issueConfirmationGrant` or `prepareIssueConfirmation` | Driving the published `_form` and `_detail` surfaces from the signed-in session (test-only change where a surface exists, such as `party_form`). Not verified for the receive, take, ship and invoice-generate actions |

Purchase command steps: supplier, request and line, opening the request, receipt header and line, mark ready, posting the receipt, bill header and line, and the gateway reads of the bill and payment issue previews. Sale command steps: customer, order and line, opening the order, stock take, posting the shipment, invoice generation, date and issue, the receipt issue preview read, and an over-application refusal. These steps were signed in through forms: item creation, books start, chart setup, retiring the account, payment entry, bill and payment issue confirmations, receipt issue and both applications.

Listed debts not used by either journey, routed so they cannot hide: `fixtureFabricatesReviewer` (the fixture's default SQL approver) and `serviceMaterializesApprovedStorage` (`review.materializeAttempt`).

Not debts, test observations only: SQL reads of pending terms that identify the change to approve, rolled-back reads in `checkStockChoices`, reads of ledger, headers and movements, `active()` release reads, and `assertReviewerApprovals` and `assertEnrolledAuthor`.

## Decisions

- One journey per shard. Each journey must start from blank, so splitting it would repeat the same setup and save no time. No limit was raised.
- Phase timing showed about 80 s per design publication and about 15 s for all business steps. `publishInflowDesign` and `publishSupplyForSale` take `probes = true`. The journeys pass `false` to skip the refusal probes that the staff inflow tests already run. Existing callers are unchanged.
- Retire cash account 1010 "Bank" through the signed-in account put. Starter v2 has two cash accounts, and payment issue refuses with `ledger.ambiguousRole`. No owner operation can choose between them.
- Add `receiveOnly` to `prepareStockAccounts` and `receivingAccounts` to receive previews. These ignore the starter chart's cost of sales account. The checks are unchanged for existing callers.
- The sale records cash as undeposited funds, the account the released receipt design debits.

## Gates

Typecheck (tsc, 5120 MB): 0 errors. ESLint and Prettier on all 21 touched files: clean. `regen-shared --check`: current. `test-reachability` 23/23 pass. `test-lock-observability` 18/20 pass. Its 2 failures are the root-sandbox lease tests, which also fail on the untouched base `357561176`. Single runs at `c86a687`, PostgreSQL solo in the lane: purchase 1/1 pass in 435 s, sale 1/1 pass in 453 s. In both journeys the designs take about 80 s each and the business steps about 15 s in total. `staff-supplier-settlement` (the fixture's default approver and activation wrappers): 1/1 pass. Full CI has not run. The tag estimates (440 and 460 s) are lane times, not CI times.

## Controls

`test/evidence/from-blank-journeys-1.expected-red.json`. Hide the customize author grant from the purchase ledger, or the cost of sales designation from the sale ledger. Each journey then fails with "the journey used a different set of operator or service steps". Both reproduced and restored with `expected-red.mjs run` at `c86a687`: the baseline was green, then the mutated run was red. This packet makes no other claim about silent harm. The balance assertions observe existing posting code.

## Test it yourself

1. Install PostgreSQL as AGENTS.md describes, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/from-blank-purchase.test.ts`. It takes about 8 minutes and prints `ok 1`.
2. Do the same for `test/postgres/from-blank-sale.test.ts`.
3. Read the `assertDebts([...])` list at the end of each file: those are the steps an owner still cannot do alone. Delete one line, and the run fails until that step really goes away.

## Review

Test-only packet; not independently reviewed. The journeys run in PostgreSQL shards 113 and 114.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FROM-BLANK-JOURNEYS-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"c86a687dc3cc6bf34b887a5ad51f79e4728d3ee4","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/from-blank-journeys-1.expected-red.json","test/helpers/actual-receipt-books.ts","test/helpers/builder-stock-books.ts","test/helpers/from-blank-debts.ts","test/helpers/from-blank-journey.ts","test/helpers/reachability-producers.ts","test/helpers/staff-books-start.ts","test/helpers/staff-browser-fixture.ts","test/helpers/staff-document-stock.ts","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-passkey-review.ts","test/helpers/staff-planning-session.ts","test/helpers/staff-stock-choices.ts","test/helpers/staff-stored-receipt.ts","test/helpers/staff-supply-for-sale.ts","test/postgres/from-blank-purchase.test.ts","test/postgres/from-blank-sale.test.ts"],"symbols":[{"path":"test/helpers/from-blank-debts.ts","name":"FROM_BLANK_DEBTS"},{"path":"test/helpers/from-blank-debts.ts","name":"DebtLedger"},{"path":"test/helpers/from-blank-debts.ts","name":"assertDebts"},{"path":"test/helpers/from-blank-debts.ts","name":"operatorGrantsPublishedPermission"},{"path":"test/helpers/from-blank-debts.ts","name":"operatorDesignatesStockAccounts"},{"path":"test/helpers/from-blank-journey.ts","name":"ownerRetiresAccount"}]}
```
