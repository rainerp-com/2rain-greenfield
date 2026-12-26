# BATCH-272 — the tax pieces joined, and one last text of each function they share

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BATCH-272` from `packet/BATCH-270` `8622e48a0`; batch 271 merged up to `bf00f009c` (the second join) and `origin/main` `96d3ec037` with batch 270. Join review: ACCEPT at `4524e3c7e`, second join ACCEPT at `597f286e5`. Integrator lane. Both batches land as one pull request from this branch; batch 271 keeps its own record. The three `-try` branches are not to be merged.

## Pieces, each in its BUILT state
| Piece | Joined at | Migration, reader | For the owner |
|---|---|---|---|
| SALES-TAX-T7A | `10ce765fa` | 0317, reader 232 | A supplier's bill takes its tax, also as the paper prints it, within a limit you type. Goods sent back give back exactly the tax of their bill. |
| SALES-TAX-T8 | `b81ee97d4` | 0318 | One page shows the tax of a period and compares it with your books. What does not agree is named. |
| JOB-MARK-1 | `b7c7a5b2b` | 0319 | A cost spread over months keeps its job. Part of the goods comes back from an archived job too. |
| this lane | | 0320 | Income spread over months waits for a review of its own in the real sign-in. Costs over months did already. |
| SALES-TAX-T4A | `ff49482ba` | 0321, reader 233 | Your own rules say which tax code a kind of line gets in a place. The invoice's page shows why, and nothing is guessed. |
| SALES-TAX-T5 | `8a9fb5f67` | 0322 | A customer with a proof is not charged that tax, and the invoice prints why. The proof ends on its day by itself. |

## One last text of each shared function (0322 holds them all)
| Function | Piece | What it adds |
|---|---|---|
| `tax_subject_state`, `tax_review`, `tax_confirm`, the two CHECK lists of actions | T4A | `putRule`; a rule's company is asked for |
| the same | T5 | `putProof`, `endProof`; four kinds of ID in one spelling; an overlap is told by its table |
| `open_item_post_facts` | T4A | wraps the older text and gives each line the code its rule answered. T5 and T7A read it, never `open_item_post_typed_facts` |
| `open_item_post_preview` | T7A | printed tax, tax parts of a credit for goods, `printedTax` beside the entry |
| | T5 | `tax_with_proofs` around the exemptions; `tax_plan_with_proofs` around the plan, inside T7A's `printedTax` |
| `open_item_assess_tax` | T7A, T5 | the bill's own type for a credit, the printed tax read from the draft; `tax_issue_exemptions` BEFORE both ways on, so the printed one passes it too |
| `open_item_post` (inner) | T7A, T5 | the credit of a supplier's bill; `exemption_scope='line'`, `tax_require_proofs`, `tax_plan_with_proofs` |
| `tax_compute_credit`, `tax_assess_credit` | T7A | one more argument; the 0297 ones are dropped |
| `ledger_manual_plan`, `ledger_apply_document_post`, `ledger_intercompany_plan`, `staff_kind_never_opened`, the claim and credit plans | T7A | alone |
| `ledger_write_entry`, `platform.open_item_post` (not the inner one), the plans of the months | JOB-MARK-1 | alone |
| `staff_part_waits` | this lane | batch 271's text (0311) and one row, income over months (0320) |
`open_item_post_claimed` and `open_item_post_scheduled` compare a digest without proofs. That is right: they do so only for suppliers, and a proof is only for customers.

## Crossings and notes, answered
1. **T7A with T8, given to this lane:** the column "Tax to claim back, entered by hand", also in print, spreadsheet and behind its figure. A payment is not in it; a reversal takes it back. It stands beside the difference, not in it; the page names that as the accountant's question.
2. **T7A with T8:** billed on 1300, the account is now 1320, credited: 1300 is back, 1320 untouched, the report ties; a printed 5.01 is 5.01 there. Test for 1 and 2: `batch-272-joined`.
3. **T7A with JOB-MARK-1:** printed tax, 1,200.00 over twelve months and 100.00 at once, both for one job. Tax not claimed back stays on the job for the line at once, and is refused in words for the line over months. Test `batch-272-printed-months`.
4. **T4A with T5 and T8:** the rule names the code, the proof takes tax B away: 1,210.00, not 1,250.00; the credit gives back 1,210.00 after both changed; the paper prints the proof; the report ties. Test `batch-272-rules-proofs`. On a type without posting 105.00 is reviewed and issued, not 112.00: `batch-272-rules-no-posting`. The notes ask for the rule's reason on the paper too: T4A shows it on the page only, and nothing was added here.
5. **Income over months** (0320): no ready form for staff writes `recognizeOverTime` today. A set with it is refused by the worker and the database; in the builder's trial it works (`job-months-invoice`). A test walks every field of that kind.
6. **Older controls** that named a replaced text follow it, among them `t1-registration-overlap`, `tax-company-live-review`, `t4a-rule-over-an-unseen-one`, `t5-credit-follows-its-invoice`. No control is gone.
7. **T7A's copy of a lock** (`tax_assess_printed`, from 0085) has its control now: a new rate waits for the printed bill that is being issued, then is refused.

## The second join: batch 271 under batch 272
Migrations 0317 to 0322 and readers 232, 233 stand behind 271's. One function is restated by both, `staff_part_waits`; `ledger_entry_planned`, the stock functions and `staff_member_closed_part` are 271's alone. By hand, on PostgreSQL:
| Crossing | Amounts | Test |
|---|---|---|
| Sections on one draft, rules, two places, a proof | 400.00 + 1,000.00 + 500.00: total 2,146.00; one section leaves: 1,006.00; with a proof for B: 990.00 | `batch-272-sections` |
| The Void check before tax | the first bill cannot go before the second (684.00); the refused Void moves no tax, no entry | the same |
| Shares and rounding | tax is worked out bill by bill: 66.10 whole has 6.61, in two halves 3.31 + 3.31 = 6.62. The cent is named, not hidden | the same |
| Proof and income over months | 1,320.00 owed, A 120.00, 1,200.00 waits and is earned in full | `batch-272-proof-months` |
| Direct delivery with tax | 80.00 and 8.00: the job costs 80.00, shelf 0, both taken back to zero; tax not claimed back is refused. Sold at 120.00: 136.80 owed, 40.00 earned | `batch-272-direct` |
| Open bills brought in | 1,500.00 and 450.00: no rule asked, no tax kept, the report stays, also after the Void | `batch-272-opening` |
| One payment for several taxed bills | 110.00 + 57.00 = 167.00 with one yes; the payment entry has two lines and no tax | `batch-272-monthly` |
| A journal with tax that repeats | the tax is not copied, the page says so, and the draft is not posted before a person fills it in | the same |
- **Fault found and cured:** that page named the two fields by their internal IDs. `stepFieldLabels` knows the fields of a form's lines now. A wording, so a test and no control. **Two reds only both batches together had, cured:** the assistant's short list of changes was 16,504 B of 16,384: two first sentences are shorter ("Tax on journal lines", "Open bills"), no limit moved. The gateway named a "transaction" and a "source" in the words of a direct delivery.
- **"Cancelled":** no part of the tax asks for it; the drafts it reads follow 271's one rule, with its first stage. **Margin:** it reads line amounts, so what was billed before tax. Income over months counts when it is billed, not when it is earned. **Shares and months:** a share drafts a line without months; a person types them on that line, so a later share starts only its own.

## The general rule: does a compile check become stricter for something that could be live?
T7A: no. A supplier's bill and its credit for goods were refused with any tax; now only when one of them has it. T4A: no. A code beside a charge became optional, and the new refusals need the new `rules`. T8, T5, JOB-MARK-1 and this lane: no compile check.

## Customer B
Compared kind by kind with batch 270 and again with 271 at the second join, nothing of either side lost: `declareDocumentTax` (T7A, T4A), the new `declareJournalTax` (T7A) and their names in `changeSet`. One new offer in Customize: "Tax on journal lines" (T7A). Release, prompt and the approver's text did not move.

## Controls
- **Run red and restored here:** `b272-payment-told-from-claimed-back`, `b272-reversal-means-its-entry`, `b272-income-months-open-in-sign-in`, `b272-income-months-open-in-sql`, `b272-untaxed-line-shown-as-taxed`, `b272-printed-tax-does-not-hold-the-code`, `t8-hand-not-collected`, `t5-the-post-asks`.
- **For GitHub, new:** all of SALES-TAX-T7A (17), T8 (33), T4A (30), T5 (28), JOB-MARK-1 (5). T8's were to be run on the joined tree: only the one above was.
- **For GitHub, older ones changed or re-pointed by this batch (112; those of 271 stand in its record):** `aba-closed-database`, `batch-268-price-kind-open-in-sql`, `clock-fix-credit-waits-in-sql`, `close-route-writer`, `document-post-company-scope`, `document-post-grant-capability`, `document-post-header-lock`, `document-post-permission`, `document-post-revision`, `entry-outside-the-plan`, `exact-claims-confirmed`, `exact-claims-hidden`, `exact-full-quantity`, `exact-line-share`, `exact-order-currency`, `exact-saved-amount`, `exact-supplier`, `exact-unit-price`, `g12-balanced`, `g12-mirror`, `g12-s2-confirmed-digest`, `g12-s2-earned-through`, `g12-s2-stored-code`, `g12-s2-stored-exemption`, `g12-s3-missing-allocation`, `g12-s3-stored-cost`, `jp1-line-keeps-link`, `jp1-reversal-keeps-link`, `ledger-account-lock`, `ledger-balance-lock-order`, `ledger-books-not-started`, `ledger-books-start`, `ledger-civil-basis-kinds`, `ledger-close-lock`, `ledger-closed-through-boundary`, `ledger-control-refusal`, `ledger-entry-tripwire`, `ledger-inactive-account`, `ledger-instant-offset`, `ledger-line-read-lock`, `ledger-opening-exception`, `ledger-period-company`, `ledger-projection-assertion`, `ledger-role-from-account`, `ledger-role-misfit`, `ledger-writer-account-company`, `link-days-closed-in-sql`, `me3a-dimension-role`, `me3a-intern-order`, `me3a-kind-entity`, `me3a-preview-digest`, `me3a-void-members`, `me3a-x21-bytes`, `mtb-reviewed-account-swapped`, `oo-1-control-role-subledger`, `oo-1-opening-control-admission`, `oo-1-opening-counter`, `oo-1-opening-date`, `oo-1-sealed`, `posting-rule-closed-period-posted`, `posting-rule-post-written-as-mirror`, `posting-rule-reversal-not-mirror`, `prepaid-account-at-issue`, `prepaid-credit-takes-rows-first`, `prepaid-open-in-sql`, `reverse-closed-held`, `reverse-manual-only`, `reverse-mirror-cost-sets`, `reverse-mirror-sides`, `reverse-needs-obligation`, `reverse-needs-review`, `reverse-obligation-written`, `reverse-on-after-date`, `revrec-closed-period`, `revrec-permission`, `revrec-preview-changed`, `role-choices-wait-in-sql`, `supplier-credit-difference-elsewhere`, `supplier-credit-line-twice`, `supplier-credit-more-than-went-back`, `supplier-credit-taxed`, `t1-changed-since-review`, `t1-correction-keeps-prior`, `t1-id-compared-as-an-id`, `t1-id-kept-in-one-spelling`, `t1-registration-overlap`, `t1-table-refusals-in-words`, `t3a-credit-at-todays-rate`, `t3a-credit-below-zero`, `t3a-credit-counts-a-voided-one`, `t3a-credit-currency`, `t3a-credit-of-an-exempt-line`, `t3a-credit-rounded-alone`, `tax-company-live-review`, `tax-confirm-live-grant`, `tax-release-fence`, `tax-review-digest`, `tax-review-principal`, `tax-review-single-use`, `tax-review-size`, `tax2-grant-this-xact`, `train10-writer-opening-date`, `train10-writer-reversal-obligation`, `train7-writer-digest-call`, `void-route`, `x2-document`, `x21-mirror`, `x21-target-lock`, `x22-claim-transaction`, `x22-manual-origin`, `x22-origin-label`, `x22-receivable-origin`.

## Gates (sandbox: PostgreSQL 16, Node 22.22.2, Chromium; trees `f69b708cd` and, after 271's repairs, `f55ba1a51`; no product code moved since but two sentences of the assistant)
- **PostgreSQL, 85 files, 750 tests, none red on its last run:** all of `batch-271-*` (5 files) and `batch-272-*` (9), every `sales-tax*`, `supplier-tax*`, `tax-*`, `document-tax*` and `sections-*` file named by a piece, `waiting-stock*` (5), `direct-delivery*` (4), `billed-stands` and `-free`, `opening-*`, `payment-run`, `repeating-journals`, `job-months-*`, the ledger's writers. `migrations` 10 and `tax-catalog` 44 need a cluster sorted by `C.UTF-8`; `tax-report-size` once hit the 2 s limit beside three other files and is green alone.
- **Types** 0 errors, **ESLint** whole tree 0, **Prettier** 683 changed files, `git diff --check`, `regen-shared --check`, `expected-red validate` (7,671): clean. **Production build**, boundaries (1,725 files), app and demo release, release lineage: clean. **Database picture:** 322 migrations, no difference.
- **Architecture:** 501 passed, 6 red here: two need a user other than root and pass as one (`test-lock-observability`: a lease that cannot be recorded), four need a real Docker and are named below.
- **Units, all 476 files:** about 6,300 tests at the top level, none red on its last run. Two reds were cured on the way (the assistant's list above; two tests 271 had cured itself), and four came from a loaded machine and are green alone: `language-conformance-ledger` 24 (it needs 5 GB), `compile-perf-combined` 5, `logistics-discovery` 90, and in the compiler suite `performance-budget` 7. **Compiler** 246, **integration** 479: none red. The first 200 unit files ran before the two sentences changed; what reads them ran again.
- **FIX-272, the fault and its cure:** the menu asked `stock_parts_shown` (0306) on every page in a role switch of its own, so nine pages of the page budget stood 2 to 4 statements above their ceiling. The statement that opens a page's read snapshot carries the question now (`STOCK_PARTS_SHOWN`, `openingRead`): same function, same person, no SQL changed, nothing kept after the snapshot, no ceiling moved.
- **FIX-272, the counts,** before, now and ceiling: home 45, 42, 43; order list 37, 33, 35; order detail 40, 36, 38; new order 27, 23, 23; stock by item 31, 27, 28; sales order 60, 56, 56; task open and review 49, 45, 46. Test `batch-272-menu` 7, control `b272-menu-answer-of-an-earlier-page` red and restored. Run again: 20 PostgreSQL and clicked files 163 tests, 120 unit, integration and web files, the timed `ordered-for-lines` and `performance-budget` 7: green; types, lint, Prettier, `regen-shared --check`, `expected-red validate` clean. Found and cured beside it: the web contract test was red since BOOKS-MONTH-1, whose renderer named a provider file. Batch 271's commits after `bf00f009c` (tests and records, `0a0a3b9c9`) came in with the merge after it. **The right a stock press asks for is worked out once** (0311, `stock_read_held`, 0301's text with one `SELECT` round the mark): it was worked out again for every right in the store. Found by STOCK-SPEED-1 (61 of about 107 seconds of 20 presses). Two full runs had each lost one stock test to the 15-second limit on a slow machine. The answer is the same; `role-choices-take-needs-its-tick` and `role-choices-take-own-company` point there now.

## Not verified
- Four architecture tests need a real Docker: "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition" (`dependency-boundaries`), "matrix lock and legacy-process waits fail busy at their bounded deadline" (`repository-hygiene`). The full run on GitHub and the controls named above; reachability, language coverage and performance as whole runs; the other PostgreSQL files; the real sign-in. 539 shards stand in three jobs.

## Test it yourself
Bill two sections of one job in shares with tax on: one draft, and its page shows for each line the tax code and why. Enter a proof for the customer on "Sales tax", press Issue: the review names the tax that is not charged. Open the tax report of that month: it agrees with the books.
