# AI-COVERAGE: what the in-app assistant can do against what a person can do

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48476845855
Packet: AI-COVERAGE-AUDIT-1 (cloud audit lane, 2026-12-10). MEASURE only; nothing was built. Base: `origin/main` at branch time.
Owner ask 2026-12-10: "our AI must be able to do everything in the app, as many steps as needed, run tasks, understand and act, be an employee, set routines."
Every claim below was read from `origin/main`; line numbers are on that tree. Rows A1/A2 are generated from the compiled release
(`apps/web/release/app.compiled.json`, via `pinnedCatalog` and `businessMapStructure`) and are checked by
`test/unit/ai-coverage-reachability.test.ts`, so a new operation or query cannot ship without a row here.

## Summary (read this)

1. **Catalog: complete.** All 174 Semantic Operations and 186 Semantic Queries of the checked-in release are in the assistant's business
   map, and every capability operation is plannable. The assistant's reach is the whole catalog, filtered by what the signed-in person may
   do (`session.ts:388-445`, `previewTaskEligibility` / `previewEligibility`). No catalog gaps today (gap list in section G is empty).
2. **Not in the catalog, so out of reach: every screen that is not a Semantic Operation.** Approving or declining (record approvals,
   workflow approvals), Customize approve/activate/rollback, signing, customer portal, staff identity, document download, time-clock
   clock-out, address and map settings. The assistant has five tools (ADR-0009) and no sixth; these have no tool (section A3).
3. **Multi-step is bounded and in-memory.** 40 model turns per ask, 12 steps per plan, USD 1.50 per conversation, 5 conversations per
   person, 30 min idle drop, 10 min wait for a yes. A run survives the browser closing but not a server restart (section B).
4. **Unattended: nothing.** No code path starts the agent from a schedule, event or workflow. It exists only in `LOCAL_DEMO` identity mode
   and only while a person's request is open (section C).
5. **Guardrails are hard-coded.** Two risk classes, derived from the release; no tenant-configurable setting; `AutonomyGrant` does not
   exist in code (section D).
6. **Drafter: 46 of 59 patch kinds**; 13 dated exceptions (BOM-5 added `declareItemFlow`), 2 of them in flight on `packet/DRAFTER-COVERAGE-S1`. The assistant can only
   draft; it never approves or activates (section E).

## A. Capabilities a person can reach, and the assistant's path

Legend: discover = `erp_discover`/business map; plan = `erp_plan`; execute = `erp_execute`; verify = `erp_verify` (read-back query, `session.ts:2154,2294`).

### A1. Semantic Operations (174 on main)

Counts by effect/tier/confirmation: update 35 o0/none + 1 o0/humanRequired; create 34 o0/none; archive 34 o0/humanRequired; restore 34 o0/none;
transition 2 o0/none + 3 o0/humanRequired; registered capability 27 o1/humanRequired + 4 o1/none.
All 174 declare a read-back query, so verify = yes for all. Plan-time refusals that can make a row `partial` or `no`, by release content
(none of the 174 hits them today; the test pins this):

| Refusal | Where | Affects |
|---|---|---|
| "This action also hands over on the linked record. A person confirms it on the record's page" | `session.ts:1792` | any move that declares a linked step (LINKED-STEP) -> plan **no** |
| "Issue needs an existing draft..." (issue review, no arguments, person reviews amounts) | `session.ts:1788-1818` | issue operations -> execute **partial** |
| booking exact-set operations never read children, always need a yes | `session.ts:1568`, `risk.ts` | booking.exactSet/v1 operations |
| bulk plans refused | `session.ts:1678` | `requestedBulkMode` |
| more than 12 steps in a plan | `session.ts:1682` | long batches must be split by the model across plans |
| `Template review is unavailable.` | `session.ts:1759` | creates with an assigned record template when the host passes no `recordTemplates` |

Execution: a single reversible update runs at once with Undo; everything else waits for the person's yes (`risk.ts`, `assistant-endpoint.ts:299-313`).

| operation | effect | tier/confirmation | discover | plan | execute | verify | note |
|---|---|---|---|---|---|---|---|
| advance_period_lock | updateRecord | o0/none | yes | yes | yes | yes |  |
| bookkeeping_account_put | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_bank_complete | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_bank_deposit | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_bank_deposit_void | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_bank_discard | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_bank_line_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_bank_match | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_bank_reopen | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_bank_statement | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_books_close | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_books_reopen | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_intercompany_designate | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_intercompany_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_intercompany_reverse | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_books_start_set | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_chart_setup | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_stock_setup | registeredCapability | o1/humanRequired | yes | yes | yes | yes | explicit-only: a role must name its permission (STOCK-ACCOUNT-SETUP-1); row added at batch 245 |
| bookkeeping_draft_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_draft_create | createRecord | o0/none | yes | yes | yes | yes |  |
| bookkeeping_draft_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_draft_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| bookkeeping_draft_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| bookkeeping_draft_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| bookkeeping_draft_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_draft_ready | transitionState | o0/none | yes | yes | yes | yes |  |
| bookkeeping_draft_reopen | transitionState | o0/none | yes | yes | yes | yes |  |
| bookkeeping_draft_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| bookkeeping_draft_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| bookkeeping_fixed_asset_accounts | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_fixed_asset_dispose | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_fixed_asset_register | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_fixed_asset_run | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| bookkeeping_recognition_run | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| bookkeeping_account_name | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| bookkeeping_currency_account | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| bookkeeping_currency_exchange | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| bookkeeping_currency_exchange_void | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| bookkeeping_currency_month_end | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| bookkeeping_currency_rate | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| bookkeeping_currency_setup | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| bookkeeping_recognition_reverse | registeredCapability | o1/humanRequired | yes | no | no | no | issue review: the ledger proposes, a person confirms; section G |
| customer_credit_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| customer_credit_create | createRecord | o0/none | yes | yes | yes | yes |  |
| customer_credit_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| customer_credit_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| customer_credit_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| customer_invoice_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| customer_invoice_create | createRecord | o0/none | yes | yes | yes | yes |  |
| customer_invoice_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| customer_invoice_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| customer_invoice_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| customer_invoice_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| customer_invoice_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| customer_invoice_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| customer_invoice_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| customer_invoice_void | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| customer_payment_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| customer_payment_create | createRecord | o0/none | yes | yes | yes | yes |  |
| customer_payment_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| customer_payment_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| customer_payment_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| goods_receipt_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| goods_receipt_create | createRecord | o0/none | yes | yes | yes | yes |  |
| goods_receipt_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| goods_receipt_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| goods_receipt_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| goods_receipt_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| goods_receipt_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| goods_receipt_return | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| goods_receipt_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| goods_receipt_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| inventory_transaction_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| inventory_transaction_create | createRecord | o0/none | yes | yes | yes | yes |  |
| inventory_transaction_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| inventory_transaction_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| inventory_transaction_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| inventory_transaction_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| inventory_transaction_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| inventory_transaction_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| inventory_transaction_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| item_alias_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| item_alias_create | createRecord | o0/none | yes | yes | yes | yes |  |
| item_alias_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| item_alias_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| item_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| item_create | createRecord | o0/none | yes | yes | yes | yes |  |
| item_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| item_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| legal_entity_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| legal_entity_create | createRecord | o0/none | yes | yes | yes | yes |  |
| legal_entity_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| legal_entity_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| location_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| location_create | createRecord | o0/none | yes | yes | yes | yes |  |
| location_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| location_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| party_address_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| party_address_create | createRecord | o0/none | yes | yes | yes | yes |  |
| party_address_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| party_address_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| party_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| party_create | createRecord | o0/none | yes | yes | yes | yes |  |
| party_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| party_role_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| party_role_create | createRecord | o0/none | yes | yes | yes | yes |  |
| party_role_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| party_role_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| party_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| price_list_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| price_list_assignment_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| price_list_assignment_create | createRecord | o0/none | yes | yes | yes | yes |  |
| price_list_assignment_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| price_list_assignment_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| price_list_create | createRecord | o0/none | yes | yes | yes | yes |  |
| price_list_entry_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| price_list_entry_create | createRecord | o0/none | yes | yes | yes | yes |  |
| price_list_entry_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| price_list_entry_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| price_list_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| price_list_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| purchase_order_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| purchase_order_cancel | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| purchase_order_close | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| purchase_order_create | createRecord | o0/none | yes | yes | yes | yes |  |
| purchase_order_draft_cancel | transitionState | o0/humanRequired | yes | yes | yes | yes |  |
| purchase_order_line_amend | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| purchase_order_line_apply_amendment | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| purchase_order_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| purchase_order_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| purchase_order_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| purchase_order_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| purchase_order_release | transitionState | o0/humanRequired | yes | yes | yes | yes |  |
| purchase_order_reopen | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| purchase_order_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| purchase_order_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| reopen_period | updateRecord | o0/humanRequired | yes | yes | yes | yes |  |
| reservation_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| reservation_create | createRecord | o0/none | yes | yes | yes | yes |  |
| reservation_release | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| reservation_reserve | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| reservation_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| reservation_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| sales_order_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| sales_order_cancel | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| sales_order_close | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| sales_order_create | createRecord | o0/none | yes | yes | yes | yes |  |
| sales_order_draft_cancel | transitionState | o0/humanRequired | yes | yes | yes | yes |  |
| sales_order_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| sales_order_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| sales_order_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| sales_order_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| sales_order_release | registeredCapability | o1/none | yes | yes | yes | yes |  |
| sales_order_reopen | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| sales_order_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| sales_order_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| shipment_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| shipment_create | createRecord | o0/none | yes | yes | yes | yes |  |
| shipment_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| shipment_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| shipment_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| shipment_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| shipment_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| shipment_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| shipment_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| stock_count_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| stock_count_cancel | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| stock_count_create | createRecord | o0/none | yes | yes | yes | yes |  |
| stock_count_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| stock_count_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| stock_count_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| stock_count_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| stock_count_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| stock_count_reopen | registeredCapability | o1/none | yes | yes | yes | yes |  |
| stock_count_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| stock_count_review | registeredCapability | o1/none | yes | yes | yes | yes |  |
| stock_count_start | registeredCapability | o1/none | yes | yes | yes | yes |  |
| stock_count_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| tax_code_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| tax_code_create | createRecord | o0/none | yes | yes | yes | yes |  |
| tax_code_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| tax_code_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| vendor_bill_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| vendor_bill_create | createRecord | o0/none | yes | yes | yes | yes |  |
| vendor_bill_line_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| vendor_bill_line_create | createRecord | o0/none | yes | yes | yes | yes |  |
| vendor_bill_line_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| vendor_bill_line_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| vendor_bill_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| vendor_bill_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| vendor_bill_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| vendor_bill_void | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| vendor_credit_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| vendor_credit_create | createRecord | o0/none | yes | yes | yes | yes |  |
| vendor_credit_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| vendor_credit_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| vendor_credit_update | updateRecord | o0/none | yes | yes | yes | yes |  |
| vendor_payment_archive | archiveRecord | o0/humanRequired | yes | yes | yes | yes |  |
| vendor_payment_create | createRecord | o0/none | yes | yes | yes | yes |  |
| vendor_payment_post | registeredCapability | o1/humanRequired | yes | yes | yes | yes |  |
| vendor_payment_restore | restoreRecord | o0/none | yes | yes | yes | yes |  |
| vendor_payment_update | updateRecord | o0/none | yes | yes | yes | yes |  |

### A2. Semantic Queries (186 on main: get 49, list 59, resolve 39, search 39; no `aggregate` in this release)

Discover yes, plan/execute/verify not applicable (reads). `erp_query` enters `SemanticQueryGateway` with the person's permissions
(`session.ts:1020-1260`). Report and grouped-report screens: no registered `aggregate` query exists in the release, so report output
authored through Customize (`addReportRevision`) becomes readable by the assistant only if it registers a query; the aggregate path itself
exists (`session.ts:1170`). **Gap G-REPORT (see G):** pinned report measures and the grouped-report screen (`apps/web/src/grouped-report.ts`) are not readable as a report by the assistant today.

| query | type | discover | plan | execute | verify |
|---|---|---|---|---|---|
| bill_comparison_get | get | yes | n/a | n/a | n/a |
| bookkeeping_balance_sheet | get | yes | n/a | n/a | n/a |
| bookkeeping_draft_get | get | yes | n/a | n/a | n/a |
| bookkeeping_draft_line_get | get | yes | n/a | n/a | n/a |
| bookkeeping_draft_line_list | list | yes | n/a | n/a | n/a |
| bookkeeping_draft_line_resolve | resolve | yes | n/a | n/a | n/a |
| bookkeeping_draft_line_search | search | yes | n/a | n/a | n/a |
| bookkeeping_draft_list | list | yes | n/a | n/a | n/a |
| bookkeeping_draft_resolve | resolve | yes | n/a | n/a | n/a |
| bookkeeping_draft_search | search | yes | n/a | n/a | n/a |
| bookkeeping_gl_detail | get | yes | n/a | n/a | n/a |
| bookkeeping_income_statement | get | yes | n/a | n/a | n/a |
| bookkeeping_trial_balance | get | yes | n/a | n/a | n/a |
| commercial_lines | list | yes | n/a | n/a | n/a |
| commercial_order_get | get | yes | n/a | n/a | n/a |
| commercial_order_lines | list | yes | n/a | n/a | n/a |
| commercial_purchase_lines | list | yes | n/a | n/a | n/a |
| commercial_purchase_order_get | get | yes | n/a | n/a | n/a |
| commercial_purchase_order_lines | list | yes | n/a | n/a | n/a |
| commercial_purchase_order_list | list | yes | n/a | n/a | n/a |
| counter_sale_list | list | yes | n/a | n/a | n/a |
| customer_credit_get | get | yes | n/a | n/a | n/a |
| customer_credit_list | list | yes | n/a | n/a | n/a |
| customer_credit_resolve | resolve | yes | n/a | n/a | n/a |
| customer_credit_search | search | yes | n/a | n/a | n/a |
| customer_invoice_get | get | yes | n/a | n/a | n/a |
| customer_invoice_line_get | get | yes | n/a | n/a | n/a |
| customer_invoice_line_list | list | yes | n/a | n/a | n/a |
| customer_invoice_line_resolve | resolve | yes | n/a | n/a | n/a |
| customer_invoice_line_search | search | yes | n/a | n/a | n/a |
| customer_invoice_list | list | yes | n/a | n/a | n/a |
| customer_invoice_resolve | resolve | yes | n/a | n/a | n/a |
| customer_invoice_search | search | yes | n/a | n/a | n/a |
| customer_payment_get | get | yes | n/a | n/a | n/a |
| customer_payment_list | list | yes | n/a | n/a | n/a |
| customer_payment_resolve | resolve | yes | n/a | n/a | n/a |
| customer_payment_search | search | yes | n/a | n/a | n/a |
| expected_receipt_list | list | yes | n/a | n/a | n/a |
| fulfillment_order_lines | list | yes | n/a | n/a | n/a |
| goods_receipt_get | get | yes | n/a | n/a | n/a |
| goods_receipt_line_get | get | yes | n/a | n/a | n/a |
| goods_receipt_line_list | list | yes | n/a | n/a | n/a |
| goods_receipt_line_resolve | resolve | yes | n/a | n/a | n/a |
| goods_receipt_line_search | search | yes | n/a | n/a | n/a |
| goods_receipt_list | list | yes | n/a | n/a | n/a |
| goods_receipt_resolve | resolve | yes | n/a | n/a | n/a |
| goods_receipt_search | search | yes | n/a | n/a | n/a |
| inventory_document_list | list | yes | n/a | n/a | n/a |
| inventory_movement_get | get | yes | n/a | n/a | n/a |
| inventory_movement_list | list | yes | n/a | n/a | n/a |
| inventory_movement_resolve | resolve | yes | n/a | n/a | n/a |
| inventory_movement_search | search | yes | n/a | n/a | n/a |
| inventory_period_lock_get | get | yes | n/a | n/a | n/a |
| inventory_period_lock_list | list | yes | n/a | n/a | n/a |
| inventory_transaction_get | get | yes | n/a | n/a | n/a |
| inventory_transaction_line_get | get | yes | n/a | n/a | n/a |
| inventory_transaction_line_list | list | yes | n/a | n/a | n/a |
| inventory_transaction_line_resolve | resolve | yes | n/a | n/a | n/a |
| inventory_transaction_line_search | search | yes | n/a | n/a | n/a |
| inventory_transaction_list | list | yes | n/a | n/a | n/a |
| inventory_transaction_resolve | resolve | yes | n/a | n/a | n/a |
| inventory_transaction_search | search | yes | n/a | n/a | n/a |
| inventory_value_get | get | yes | n/a | n/a | n/a |
| inventory_value_list | list | yes | n/a | n/a | n/a |
| item_alias_get | get | yes | n/a | n/a | n/a |
| item_alias_list | list | yes | n/a | n/a | n/a |
| item_alias_resolve | resolve | yes | n/a | n/a | n/a |
| item_alias_search | search | yes | n/a | n/a | n/a |
| item_buying_list | list | yes | n/a | n/a | n/a |
| item_get | get | yes | n/a | n/a | n/a |
| item_list | list | yes | n/a | n/a | n/a |
| item_planning_list | list | yes | n/a | n/a | n/a |
| item_resolve | resolve | yes | n/a | n/a | n/a |
| item_search | search | yes | n/a | n/a | n/a |
| item_stock_list | list | yes | n/a | n/a | n/a |
| item_stock_positions | list | yes | n/a | n/a | n/a |
| legal_entity_get | get | yes | n/a | n/a | n/a |
| legal_entity_list | list | yes | n/a | n/a | n/a |
| legal_entity_resolve | resolve | yes | n/a | n/a | n/a |
| legal_entity_search | search | yes | n/a | n/a | n/a |
| location_get | get | yes | n/a | n/a | n/a |
| location_list | list | yes | n/a | n/a | n/a |
| location_resolve | resolve | yes | n/a | n/a | n/a |
| location_search | search | yes | n/a | n/a | n/a |
| party_address_get | get | yes | n/a | n/a | n/a |
| party_address_list | list | yes | n/a | n/a | n/a |
| party_address_resolve | resolve | yes | n/a | n/a | n/a |
| party_address_search | search | yes | n/a | n/a | n/a |
| party_credit_get | get | yes | n/a | n/a | n/a |
| party_get | get | yes | n/a | n/a | n/a |
| party_list | list | yes | n/a | n/a | n/a |
| party_resolve | resolve | yes | n/a | n/a | n/a |
| party_role_get | get | yes | n/a | n/a | n/a |
| party_role_list | list | yes | n/a | n/a | n/a |
| party_role_resolve | resolve | yes | n/a | n/a | n/a |
| party_role_search | search | yes | n/a | n/a | n/a |
| party_search | search | yes | n/a | n/a | n/a |
| posted_stock_balance_get | get | yes | n/a | n/a | n/a |
| posted_stock_balance_list | list | yes | n/a | n/a | n/a |
| posted_stock_balance_resolve | resolve | yes | n/a | n/a | n/a |
| posted_stock_balance_search | search | yes | n/a | n/a | n/a |
| price_list_assignment_get | get | yes | n/a | n/a | n/a |
| price_list_assignment_list | list | yes | n/a | n/a | n/a |
| price_list_assignment_resolve | resolve | yes | n/a | n/a | n/a |
| price_list_assignment_search | search | yes | n/a | n/a | n/a |
| price_list_entry_get | get | yes | n/a | n/a | n/a |
| price_list_entry_list | list | yes | n/a | n/a | n/a |
| price_list_entry_resolve | resolve | yes | n/a | n/a | n/a |
| price_list_entry_search | search | yes | n/a | n/a | n/a |
| price_list_get | get | yes | n/a | n/a | n/a |
| price_list_list | list | yes | n/a | n/a | n/a |
| price_list_resolve | resolve | yes | n/a | n/a | n/a |
| price_list_search | search | yes | n/a | n/a | n/a |
| purchase_order_get | get | yes | n/a | n/a | n/a |
| purchase_order_line_get | get | yes | n/a | n/a | n/a |
| purchase_order_line_list | list | yes | n/a | n/a | n/a |
| purchase_order_line_resolve | resolve | yes | n/a | n/a | n/a |
| purchase_order_line_search | search | yes | n/a | n/a | n/a |
| purchase_order_list | list | yes | n/a | n/a | n/a |
| purchase_order_received_get | get | yes | n/a | n/a | n/a |
| purchase_order_received_list | list | yes | n/a | n/a | n/a |
| purchase_order_received_resolve | resolve | yes | n/a | n/a | n/a |
| purchase_order_received_search | search | yes | n/a | n/a | n/a |
| purchase_order_resolve | resolve | yes | n/a | n/a | n/a |
| purchase_order_search | search | yes | n/a | n/a | n/a |
| receiving_receipt_lines | list | yes | n/a | n/a | n/a |
| reservation_balance_get | get | yes | n/a | n/a | n/a |
| reservation_balance_list | list | yes | n/a | n/a | n/a |
| reservation_balance_resolve | resolve | yes | n/a | n/a | n/a |
| reservation_balance_search | search | yes | n/a | n/a | n/a |
| reservation_get | get | yes | n/a | n/a | n/a |
| reservation_list | list | yes | n/a | n/a | n/a |
| reservation_resolve | resolve | yes | n/a | n/a | n/a |
| reservation_search | search | yes | n/a | n/a | n/a |
| sales_order_get | get | yes | n/a | n/a | n/a |
| sales_order_line_get | get | yes | n/a | n/a | n/a |
| sales_order_line_list | list | yes | n/a | n/a | n/a |
| sales_order_line_resolve | resolve | yes | n/a | n/a | n/a |
| sales_order_line_search | search | yes | n/a | n/a | n/a |
| sales_order_list | list | yes | n/a | n/a | n/a |
| sales_order_resolve | resolve | yes | n/a | n/a | n/a |
| sales_order_search | search | yes | n/a | n/a | n/a |
| sales_order_shipped_get | get | yes | n/a | n/a | n/a |
| sales_order_shipped_list | list | yes | n/a | n/a | n/a |
| sales_order_shipped_resolve | resolve | yes | n/a | n/a | n/a |
| sales_order_shipped_search | search | yes | n/a | n/a | n/a |
| shipment_get | get | yes | n/a | n/a | n/a |
| shipment_line_get | get | yes | n/a | n/a | n/a |
| shipment_line_list | list | yes | n/a | n/a | n/a |
| shipment_line_resolve | resolve | yes | n/a | n/a | n/a |
| shipment_line_search | search | yes | n/a | n/a | n/a |
| shipment_list | list | yes | n/a | n/a | n/a |
| shipment_resolve | resolve | yes | n/a | n/a | n/a |
| shipment_search | search | yes | n/a | n/a | n/a |
| stock_count_count_lines | list | yes | n/a | n/a | n/a |
| stock_count_get | get | yes | n/a | n/a | n/a |
| stock_count_line_get | get | yes | n/a | n/a | n/a |
| stock_count_line_list | list | yes | n/a | n/a | n/a |
| stock_count_line_resolve | resolve | yes | n/a | n/a | n/a |
| stock_count_line_search | search | yes | n/a | n/a | n/a |
| stock_count_list | list | yes | n/a | n/a | n/a |
| stock_count_resolve | resolve | yes | n/a | n/a | n/a |
| stock_count_search | search | yes | n/a | n/a | n/a |
| tax_code_get | get | yes | n/a | n/a | n/a |
| tax_code_list | list | yes | n/a | n/a | n/a |
| tax_code_resolve | resolve | yes | n/a | n/a | n/a |
| tax_code_search | search | yes | n/a | n/a | n/a |
| valuation_customer_invoice_get | get | yes | n/a | n/a | n/a |
| valuation_shipment_get | get | yes | n/a | n/a | n/a |
| valuation_shipment_line_list | list | yes | n/a | n/a | n/a |
| vendor_bill_get | get | yes | n/a | n/a | n/a |
| vendor_bill_line_get | get | yes | n/a | n/a | n/a |
| vendor_bill_line_list | list | yes | n/a | n/a | n/a |
| vendor_bill_line_resolve | resolve | yes | n/a | n/a | n/a |
| vendor_bill_line_search | search | yes | n/a | n/a | n/a |
| vendor_bill_list | list | yes | n/a | n/a | n/a |
| vendor_bill_resolve | resolve | yes | n/a | n/a | n/a |
| vendor_bill_search | search | yes | n/a | n/a | n/a |
| vendor_credit_get | get | yes | n/a | n/a | n/a |
| vendor_credit_list | list | yes | n/a | n/a | n/a |
| vendor_credit_resolve | resolve | yes | n/a | n/a | n/a |
| vendor_credit_search | search | yes | n/a | n/a | n/a |
| vendor_payment_get | get | yes | n/a | n/a | n/a |
| vendor_payment_list | list | yes | n/a | n/a | n/a |
| vendor_payment_resolve | resolve | yes | n/a | n/a | n/a |
| vendor_payment_search | search | yes | n/a | n/a | n/a |
| workspace_reservations | list | yes | n/a | n/a | n/a |
| workspace_stock | list | yes | n/a | n/a | n/a |
| workspace_stock_reservations | list | yes | n/a | n/a | n/a |

### A3. Human-reachable capabilities outside the catalog

| Capability | Where a person reaches it | discover | plan | execute | verify | Exact refusal / missing path |
|---|---|---|---|---|---|---|
| Record approval decide (approve/decline) | `app-server.ts:564-620` (`?recordApprovals`, `approvalGateway.decide`) | no | no | no | no | No tool. The person must approve. By design: the agent never approves its own work (ADR-0009, plan 9.1). |
| Workflow approval decide, retry, cancel | `app-server.ts:628-660`, `workflow-approvals.ts:59-82` | no | no | no | no | Same. Human-only form post. |
| Customize: describe a change | `customize-screen.ts:471` | yes (hand-off) | yes (`kind: customization`, `session.ts:1690`) | partial (draft only) | partial | `customize` option on the endpoint (`assistant-endpoint.ts:102`); absent, the panel says where to make the change. |
| Customize: approve, activate, rollback, revert, reverify | `customize-screen.ts:722-761` | no | no | no | no | Human-only by ADR-0009 ("cannot approve or activate"). |
| Customize: review workflow | `customize-screen.ts:716` | no | no | no | no | Human screen. |
| Time-clock clock-out | `app-server.ts:702` | no | no | no | no | Not a Semantic Operation; own gateway (`gateways.timeClock.ownClockOut`). |
| Address/map settings, suggest, map image | `app-server.ts:269-380` | no | no | no | no | Own routes; no tool. |
| Documents (PDF issue/download) | `app-server.ts:420` (`/documents`) | no | no | no | no | HTTP download, no tool. Assistant cannot open or attach files. |
| Customer portal: begin/finish, sign-begin/finish, upload | `contact-http.ts:136-139,590,611`, `contact-upload-http.ts` | n/a | n/a | n/a | n/a | Counterparty-facing, deliberately not an employee surface. |
| Signing (staff side review) | `staff-identity-http.ts:437-446` (`/contact-review`), `signature-receipt.ts` | no | no | no | no | Human passkey/signature; cannot be delegated. |
| Staff identity (passkeys, sessions) | `staff-identity-http.ts` | no | no | no | no | Human credential ceremony. |
| User/role admin | no screen exists outside Customize `narrowPermission` / `unNarrowPermission` | partial (draft) | partial | no (human approves) | no | `ai-draft-kinds.ts:387`; role/user records are not registered operations on main. |
| Company settings | no single screen; settings are Customize members and Semantic Operations on setting records | yes where an operation exists | yes | yes (`confirmationRequiredFor` makes them needsYes, `risk.ts`) | yes | Per-setting; `catalog.confirmationRequiredFor`. |
| Kiosk admin | **absent**: no `kiosk` symbol anywhere under `apps/` or `packages/` | n/a | n/a | n/a | n/a | Nothing to cover; recorded so the owner's list is accounted for. |
| Files (upload on a record) | `files-fields.ts`, `addDocumentField`/`addUploadCategory` | no | no | no | no | The assistant has no file input; a person uploads. Upload categories are draftable. |
| Undo of the assistant's own change | `assistant-endpoint.ts:364` | yes | n/a | yes | yes | Own conversation only, latest change, never while running. |

## B. Multi-step

| Question | Answer | file:line |
|---|---|---|
| Model turns per ask | **40** (`maximumTurns` default; the endpoint does not override it). Stop reason `turn-limit`. | `loop.ts:410,560`; `assistant-endpoint.ts:581` |
| Steps per plan | **12** | `session.ts:1682` |
| Spend per conversation | **USD 1.50**, checked before each model call (`spend-cap`) | `assistant-endpoint.ts:37`, `loop.ts:414` |
| Conversations | one transcript per person per company; **5 per person, 200 in process**, idle drop **30 min**; a working or pending one is never dropped | `assistant-endpoint.ts:56-62,181,200` |
| Survives the browser closing | **Yes while the server lives.** The run is not tied to the response (`!response.destroyed` guard); the panel recovers via `history`/`latest` actions and the stored transcript. | `assistant-endpoint.ts:403-442,510`; `assistant-panel.ts:393-461` |
| Survives a server restart | **No.** Conversations are a `Map` in process memory ("v1: no migration, nothing durable"). | `assistant-endpoint.ts:2-6` |
| Resume | By the person only: reopen the page, `history` replays the transcript; a pending plan stays decidable until the 10 min timer. No agent-initiated resume, no checkpoint. | `assistant-endpoint.ts:52,299,690` |
| Plan awaiting a yes | Declined automatically after **10 minutes**. | `assistant-endpoint.ts:52,690` |
| Long tasks | None: no job object, no queue, no progress ledger. A long job is the 40-turn x 12-step envelope (at most 480 steps in theory; USD 1.50 binds first), then the person asks again. | `loop.ts:410` |
| Conversation context | Replayed history under the system prompt it was made under (`historySystem`); what the loop does when the prompt differs was not measured. | `assistant-endpoint.ts:144,592-604`; `loop.ts:199,232` |
| Company | A conversation stays in the company it opened in. | `assistant-endpoint.ts:138,331-349` |

## C. Unattended

- **Nothing runs the agent on a schedule or event.** `runOperationsAgent` has exactly two callers: the panel (`assistant-endpoint.ts:581`) and
  the terminal `pnpm agent` (`agent-cli.ts:112`, which refuses to approve anything without an interactive terminal).
- `worker-scheduler.ts` only supervises polls of workers (`superviseWorkerPolls`); `startWorkflowScheduler` (`workflow-worker.ts:205`,
  wired at `composition-root.ts:271`) runs workflow bodies. `workflow-schedule.ts` computes the `scheduledOnField` instant for a
  date field; it has no agent concept.
- **Who a workflow acts as:** its `automation_principal_id` (`workflow-gateway.ts:132`, `workflow-execution.ts:99`), with the trigger
  principal recorded for provenance; grants are exactly the operations and queries it names.
- **Confirmation with nobody present:** a workflow that invokes a confirmation-class operation creates a pending plan and waits on
  `requestApproval` for a human (plan 12.5 "Confirmation-class calls", plan line 3398: unattended execution needs an N5 autonomy grant and "before N5
  it never happens"). The assistant has no equivalent: its plan has no owner to wait for after the 10 min timeout.
- The assistant exists only when `runtime.identityMode === 'LOCAL_DEMO'` (`composition-root.ts:232`); other identity modes get no panel.
- `AutonomyGrant`, agent skills, approval budgets and schedules for the agent (plan 12.8, N5-04) have **no code on main**
  (no match for `AutonomyGrant` under `apps/` or `packages/`). Plan section 2.3 (line 282) lists "unattended high-risk autonomy" as an exclusion
  until then. This is a plan boundary, not an implementation gap alone: the owner's "set routines" requires an N5 ruling.
- Closest existing path to "routines": a Customize `saveWorkflow` (scheduled on a date field, or a condition on a record) running as the
  automation principal. The drafter offers it as code (`ai-draft-kinds.ts` `saveWorkflow`), so the assistant can *propose* a routine that a
  human approves and activates, but the routine does not run the assistant.

## D. Guardrails today

| Guard | Rule | file:line |
|---|---|---|
| Tools | exactly five (ADR-0009); no raw SQL, shell, HTTP | `tools.ts:1-145` |
| Risk class | `reversible` (single revision-checked o0 update, fields declared exact/restorePriorValues, no consumer) runs at once with Undo; **everything else `needsYes`** | `risk.ts:49-181` |
| needsYes causes | tier o1 (moves stock/money/status); confirmation != none; create; archive/restore; transition; booking exact-set; fields in `confirmationRequiredFor`; guarded fields; unknown tier | `risk.ts:50-181` |
| Plan card | person sees digest-bound plan; decision bound to `planId` + `digest`, typed text kept | `assistant-endpoint.ts:299-313` |
| Prompt-injection | record and tool data wrapped and escaped as data | `tools.ts:asData`, system prompt |
| Verify | success only after `erp_verify` says verified | system prompt, `session.ts:2559` |
| Spend / turns / steps | USD 1.50, 40 turns, 12 steps | section B |
| Same-origin, Host check, principal bound | conversation belongs to the principal that opened it | `assistant-endpoint.ts:3-9,275` |
| Tenant-configurable settings | **None.** No setting changes the cap, turn limit, risk class, who may use the panel or which operations are agent-eligible; eligibility is the person's own permission. | search of `apps/api` and `assistant-endpoint.ts` options |

## E. Drafter (Customize AI) coverage vs every patch kind

59 `CUSTOMIZATION_PATCH_KINDS` (`patch.ts:747`): 47 drafted (`DRAFTER_KINDS`), 12 dated exceptions (`DRAFTER_EXCEPTIONS`,
`ai-draft-kinds.ts:417`); the existing test `customization-ai-draft-slice2.test.ts:86-114` fails closed on a new kind. Not duplicated here.
**DRAFTER-COVERAGE-S1** (open on `origin/packet/DRAFTER-COVERAGE-S1`) removes `addDocumentTemplateRevision` and
`retireDocumentTemplate`; design `docs/design-notes/DRAFTER-COVERAGE.md` plans `terms`, automations (`saveAutomation`) and a "mine" card
on top of it. Publish/approve/activate are never the drafter's: `customize-screen.ts:722-761` is human only.

| patch kind | drafted | allowed inside changeSet | exception (since owner) |
|---|---|---|---|
| declareResourceBlock | yes (schema) | yes | - |
| declareResourceEligibility | yes (schema) | yes | - |
| declareBookingClass | yes (schema) | yes | - |
| declareBookableResource | yes (schema) | yes | - |
| declareBookingSlot | yes (schema) | yes | - |
| addBookingSlotTasks | no | - | 2026-12-06 BOOKING-SLOT-UI slice 3 |
| limitBookingStates | yes (schema) | yes | - |
| addRatePlanVersion | yes (schema) | yes | - |
| bindRatePlan | no | - | 2026-12-06 BILLING-BINDINGS slice 2 |
| declareLineStock | no | - | 2026-12-06 PARTS-FROM-STOCK slice 5 |
| declareLineFill | yes (choice) | yes | - |
| declareStructure | yes (schema) | yes | - |
| declareItemFlow | no | - | 2026-12-11 BOM-6b PLAN-READ |
| addTimeEntries | no | - | 2026-12-08 TIME-CLOCK slice 3 |
| setTimeClockRules | no | - | 2026-12-08 TIME-CLOCK slice 3 |
| addWorkLog | no | - | 2026-12-08 WORK-LOG slice 4 |
| declareDocumentGeneration | no | - | 2026-12-06 X5-DOCGEN slice 4 |
| addDateTimeField | yes (schema) | yes | - |
| addAddressField | yes (choice) | yes | - |
| addMapPlacement | yes (choice) | yes | - |
| addRecordType | yes (schema) | yes | - |
| addField | yes (schema) | yes | - |
| addChoice | yes (schema) | yes | - |
| addLink | yes (schema) | yes | - |
| addLineTable | yes (schema) | yes | - |
| declareLifecycle | yes (schema) | yes | - |
| extendLifecycle | yes (schema) | yes | - |
| requireApproval | yes (schema) | yes | - |
| addLinkedStep | no | - | 2026-12-08 LINKED-STEP slice 2 |
| declareDocumentTax | yes (schema) | yes | - |
| declareDocumentMatch | yes (schema) | yes | - |
| declareJournalCostObject | yes (schema) | yes | - |
| declareOpenItemPosting | yes (schema) | yes | - |
| addPostingRule | yes (schema) | yes | - |
| endPostingRule | yes (schema) | yes | - |
| arrangeLayout | yes (schema) | yes | - |
| addLayoutRevision | yes (choice) | no | - |
| addMapViewRevision | yes (choice) | yes | - |
| addPopupActionRevision | yes (schema) | no | - |
| addPresentationRevision | yes (schema) | no | - |
| addBoardViewRevision | yes (choice) | yes | - |
| addCalendarViewRevision | yes (choice) | yes | - |
| addCalendarResourceRowsRevision | yes (schema) | yes | - |
| declareBookingSet | yes (schema) | yes | - |
| addTimelineViewRevision | yes (schema) | yes | - |
| declareRecordTree | yes (schema) | yes | - |
| declareOddRule | yes (schema) | yes | - |
| declareExpectedNeed | yes (schema) | yes | - |
| declareRecordCopy | yes (schema) | yes | - |
| declareTakenLimit | yes (schema) | yes | - |
| declareNewBeside | yes (schema) | yes | - |
| declareMenuCount | yes (schema) | yes | - |
| declareReadySet | yes (schema) | yes | - |
| declareEnginePart | yes (schema) | yes | - |
| declareReadyBefore | yes (schema) | yes | - |
| declareMatching | yes (schema) | yes | - |
| declareRowRule | yes (schema) | yes | - |
| declareLoadLimits | yes (schema) | yes | - |
| declarePlacePlan | yes (schema) | yes | - |
| declareFarDates | yes (schema) | yes | - |
| declareCompanyLook | yes (schema) | yes | - |
| declareOwnCompanyBills | yes (schema) | yes | - |
| declareClockStart | yes (schema) | yes | - |
| declareClockAsks | yes (schema) | yes | - |
| declareDueTerms | yes (schema) | yes | - |
| declareFollower | yes (schema) | yes | - |
| declareResultMark | yes (schema) | yes | - |
| declareJournalTax | yes (schema) | yes | - |
| declareBudget | yes (schema) | yes | - |
| declareOrderedCost | yes (schema) | yes | - |
| declareFirstPage | yes (schema) | yes | - |
| declareOutsideView | yes (schema) | yes | - |
| declareOutsidePage | yes (schema) | yes | - |
| declareOutsideForm | yes (schema) | yes | - |
| declareErasing | yes (schema) | yes | - |
| declareStepDeadline | yes (schema) | yes | - |
| declareHeldMoney | yes (schema) | yes | - |
| declareChangeHistory | yes (schema) | yes | - |
| declareFileImport | yes (schema) | yes | - |
| declareRecordCodes | yes (schema) | yes | - |
| declareOtherNames | yes (schema) | yes | - |
| declarePartnerCodes | yes (schema) | yes | - |
| declareBuyingOrders | yes (schema) | yes | - |
| declareMonthlyBooks | yes (schema) | yes | - |
| declareNoBillYet | yes (schema) | yes | - |
| declareMadePlan | yes (schema) | yes | - |
| declareCostPlan | yes (schema) | yes | - |
| declareNumbering | yes (schema) | yes | - |
| declareClockStages | yes (schema) | yes | - |
| declareDayClock | yes (schema) | yes | - |
| declareTimeCorrections | yes (schema) | yes | - |
| declarePreparedBills | yes (schema) | yes | - |
| declareStartingValue | yes (schema) | yes | - |
| declareKeptWhile | yes (schema) | yes | - |
| declareKeptLinks | yes (schema) | yes | - |
| declareLinkLater | yes (schema) | yes | - |
| declareDocumentEmail | yes (schema) | yes | - |
| addWorkPlan | yes (schema) | yes | - |
| addMeterReading | yes (schema) | yes | - |
| declareDue | yes (schema) | yes | - |
| declareRoleReads | yes (schema) | yes | - |
| declareStockCosts | yes (schema) | yes | - |
| declareCostLines | yes (schema) | yes | - |
| declareLabourCost | yes (schema) | yes | - |
| declarePermissionByName | yes (schema) | yes | - |
| guardMove | yes (choice) | no | - |
| addRecordTemplateBindingRevision | yes (schema) | yes | - |
| addReportRevision | yes (choice) | yes | - |
| addMeasureRevision | yes (choice) | yes | - |
| saveListView | yes (schema) | yes | - |
| addValidation | yes (choice) | no | - |
| addCalculatedDisplayField | yes (choice) | no | - |
| addDerivedValue | yes (schema) | yes | - |
| addMetricCard | yes (schema) | yes | - |
| addDocumentField | yes (choice) | yes | - |
| amendSignatureConsent | no | - | 2026-12-06 SIGN-SLOT-CUSTOMIZE slice 4 |
| retireSignatureSlot | no | - | 2026-12-06 SIGN-SLOT-CUSTOMIZE slice 4 |
| addUploadCategory | yes (choice) | yes | - |
| declareOpenItem | yes (schema) | yes | - |
| declareOpenItemApplication | yes (schema) | yes | - |
| declareOpenItemCarryIn | yes (schema) | yes | - |
| declareCustomerLink | yes (schema) | yes | - |
| addDocumentTemplateRevision | no, in flight (DRAFTER-COVERAGE-S1) | - | 2026-11-21 AI-BUILD-1 slice 3 |
| retireDocumentTemplate | no, in flight (DRAFTER-COVERAGE-S1) | - | 2026-11-21 AI-BUILD-1 slice 3 |
| narrowPermission | yes (schema) | no | - |
| unNarrowPermission | yes (schema) | no | - |
| saveStaffRole | yes (schema) | no | - |
| saveWorkflow | yes (schema) | no | - |
| saveLogicBlock | yes (schema; a calculation only) | no | - |
| removeCompanyRule | no | - | 2026-12-23 COMPANY-RULES-1 slice 4 |
| changeSet | yes (schema) | no | - |

## F. What is missing to meet the owner's ask (measured, not designed)

1. **Approve/decline what it prepares.** Deliberately none. The owner must decide whether an employee-assistant may decide approvals
   within bounds. That is the N5 autonomy grant (plan 12.8), a one-way door.
2. **Routines that run the assistant.** No scheduler -> agent path, no durable run, no principal for it, no way to confirm with nobody
   present (section C).
3. **Durable, resumable runs.** In-memory only (section B).
4. **Screens with no tool**: clock-out, documents/PDF, files, signing, address/map settings (section A3).
5. **Reports** as a readable query (G-REPORT).
6. **Drafter**: 12 kinds (section E).
7. **Configurability**: nothing is tenant-settable (section D).

## G. Dated gap list (the unit test reads this table)

A catalog operation or query that the assistant cannot reach must appear here as `catalog:<local id>` with a date; a row whose subject
is reachable again is stale and fails the test. Non-catalog gaps use `surface:<name>`.

| Gap id | Since | Owner | Note |
|---|---|---|---|
| surface:record-approval-decide | 2026-12-10 | N5 ruling | section A3 |
| surface:workflow-approval-decide | 2026-12-10 | N5 ruling | section A3 |
| surface:customize-approve-activate | 2026-12-10 | ADR-0009 (by design) | section A3 |
| surface:time-clock-out | 2026-12-10 | unowned | section A3 |
| surface:documents-pdf | 2026-12-10 | unowned | section A3 |
| surface:files-upload | 2026-12-10 | unowned | section A3 |
| surface:signing | 2026-12-10 | by design (human credential) | section A3 |
| surface:address-map-settings | 2026-12-10 | unowned | section A3 |
| surface:report-read | 2026-12-10 | unowned | G-REPORT, section A2 |
| surface:unattended-agent | 2026-12-10 | N5 ruling | section C |
| surface:durable-run | 2026-12-10 | unowned | section B |
| catalog:bookkeeping_recognition_run | 2026-12-18 | DEFERRED-REVENUE-1 (engine review, person confirms) | an AI employee reaches it through the same review |
| catalog:bookkeeping_recognition_reverse | 2026-12-18 | DEFERRED-REVENUE-1 (engine review, person confirms) | an AI employee reaches it through the same review |
| catalog:bookkeeping_account_name | 2026-12-31 | RULE-ACCOUNT-1 (engine review, person confirms) | a person presses the button the company placed |
| catalog:bookkeeping_currency_account | 2026-12-30 | CURRENCY-1 (engine review, person confirms) | a person presses the button the company placed |
| catalog:bookkeeping_currency_exchange | 2026-12-30 | CURRENCY-1 (engine review, person confirms) | a person presses the button the company placed |
| catalog:bookkeeping_currency_exchange_void | 2026-12-30 | CURRENCY-1 (engine review, person confirms) | a person presses the button the company placed |
| catalog:bookkeeping_currency_month_end | 2026-12-30 | CURRENCY-1 (engine review, person confirms) | a person presses the button the company placed |
| catalog:bookkeeping_currency_rate | 2026-12-30 | CURRENCY-1 (engine review, person confirms) | the assistant never names a rate of its own |
| catalog:bookkeeping_currency_setup | 2026-12-30 | CURRENCY-1 (engine review, person confirms) | a person presses the button the company placed |

## Appendix: method

Catalog from `compiledAppView()` (the checked-in release). Reachable = present in `businessMapStructure` (the assistant's discover
surface), operation exists in `pinnedCatalog`, capability operations resolve through `capabilityChildren` with their child queries present,
and none declares an issue review or linked step (`requiresIssueReview`, `moveDeclaresLinkedStep`). Per-person permission filtering is a
runtime fact (`#usableIds`) and is not measurable without a principal. The assistant's real-model behaviour was not measured here.
