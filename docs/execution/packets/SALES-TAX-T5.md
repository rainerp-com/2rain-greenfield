# SALES-TAX-T5 — customers without a tax: the proof a company holds, and what it does to a bill

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/SALES-TAX-T5` from `packet/BATCH-270` `b07ff7aaa` (T1, T2, T3A are in it). Critical: money. Every rate, name and number is invented (tax A 10 %, tax B 4 %). No new role, permission, ledger role or account; no release and no reader rung changes; closed in the real sign-in. No question is open.

## What is there now
1. **A proof** (`platform.tax_customer_proofs`): one company, one customer, one tax, the number or paper in the company's own words, a first day, and a last day or none. The program knows no kind of customer and no reason: the typed text is the reason, and the field says that it is printed on the customer's paper. A sign that the paper cannot print (№, a long hyphen, ł) is refused by name when it is entered.
2. **Entered on the page "Sales tax",** part "Customers without a tax": find the customer by name, look, say yes, with the review, history and "somebody else changed this" of a tax number. A proof gets a last day or an earlier one, or is taken back from its first day; it never gets longer or other words, also not in the table. Two proofs of one customer for one tax never share a day.
3. **A bill** asks one function in the database, `tax_item_proofs`: the customer from the stored bill, the taxes from the codes of its lines, on its tax date. The review, the assessment and the post all ask it. Only proofs for taxes on this bill are passed on.
4. **Said beside the tax code** (design read). The review: "Tax B is not charged: “Paper 4471”. The lines keep their tax code BOTH: a proof takes its tax away by itself." or "Tax B is charged: the proof “Paper 12” ended on 2026-01-14." The page of a draft says it too, before anybody types a code without tax. The yes covers the reason as well: another one at the same total is asked again.
5. **Only a bill that charges follows a proof** (ruling of the orchestrator). A credit of invoice lines follows its invoice. A credit that names no invoice keeps the tax of the codes on its lines, and its review tells the person of the proof, from which day and until which, also when it has ended, and what to type if the invoice was issued without that tax.
6. **The paper** prints "Tax B: not charged on 100.00. Paper 4471" (T3A's print, unchanged). The stored evidence has scope `party`.
7. **A customer with a proof that counts is not merged away;** the merge says to end the proof first, and works from the day after its last day. Otherwise its next bill would bear the tax without a word.

## Who
Entering, ending and reading the list: whoever may enter this company's tax numbers. Every yes is a person's (T2's check). Names on the list only of customers the person may open. The notice on a draft: whoever may read that draft. The words of the review: whoever may issue it.

## Amounts, all on PostgreSQL, the review and the bill equal to the cent
| Case | Result |
|---|---|
| 100.00 with A and B, a proof for B | A 10.00, B 0.00, 110.00; entry: receivable 110.00, revenue 100.00, A 10.00; a void mirrors it |
| the proof ended the day before / on that day | 114.00 / 110.00 |
| the proof starts the day after | 114.00 |
| the proof of another company, or of another customer | 114.00 |
| a proof for B, a bill with A only | 110.00, no word of B |
| 100.00 A and B, 50.00 without tax, 10.00 A only | 171.00 |
| a proof for each tax | 100.00 |
| the 110.00 bill credited after its proof was taken back | 110.00, A 10.00 |
| a 114.00 bill credited after a proof for its day came | 114.00 |
| a credit typed by hand, codes A and B, tax date in the days of a proof (5 % and 7 % of 10.10) | 11.32, as its codes say, with the sentence |
| a proof taken back between the review and the yes | nothing is issued; reviewed again: 114.00 |
| a proof taken back while a bill is being issued | it waits; the bill is 110.00, no deadlock |
| a type without posting (5 % and 7 % of 20.20, proof for the 7 %) | 21.21; a reason typed on a line stays for that line |

## Migration 0322 (0304 on its own branch), and the join with T4A and T7A
One table, 16 new functions. Six are restated whole from their last text, each with a call or a few words more: 0296 `tax_subject_state` (two WHEN), `tax_review` (two actions, two IDs, the company check), `tax_confirm` (two WHEN, two refusals); 0297 `open_item_post_preview` (`tax_with_proofs(...)` around `exemptions`, `tax_plan_with_proofs(...)` around the plan), `open_item_assess_tax` (`tax_issue_exemptions(...)` around `exemptions`), `open_item_post` (`exemption_scope='line'` in the line check, one `PERFORM tax_require_proofs(...)`, `tax_plan_with_proofs(...)` around the plan). At the join put these calls into the text of T4A and T7A; never take one side whole.
- The table "Crossings for the join" in `reviews/SALES-TAX-T5.md` holds, with `tax_plan_with_proofs` added in both places. T4A: `billProofs` stands after `#byTaxRules`, and the two CHECK lists of actions join. T7A: `t5-credit-follows-its-invoice` moves with `tax_compute_credit`.
- **T8:** what a proof left untaxed is `document_tax_line_components.exemption_scope = 'party'`; the base stands in `exempt_base`.
- Locks: 0296's confirm, the company's proof lock, the customer FOR SHARE. An issue holds that lock shared from its assessment, before codes and numbers.

## The two rounds of the review (REVISE, then ACCEPT), what changed
B1 signs the paper lacks; B2 credits that name no invoice; B3 a control for the call in the post (`t5-the-post-asks`: a reason altered between the assessment and the books is refused). Smaller points 1 to 6 as above: the reason is part of the yes; the search says when there are more customers and finds archived ones; the merge from the day after; the proof lock before the customer; the form; "taken back from its first day" in the history. Of point 7 the bill a person may not read is tested. A proof brought by the caller is no longer refused at the assessment, because 0081 and its older test allow it; the post refuses it where the type posts. The second look said ACCEPT, with one more: a credit that names no invoice is told of an ended proof too.

## Decisions, one line each
- One text, not a kind and a number: a kind would be a list in the program. The printed reason is what the company typed.
- Overlapping proofs are refused, not "the newest wins": the paper would name a reason nobody chose.
- An empty date on a draft shows no notice; the review says it once there is a date.
- The merge asks a small function of its own; `require_record_archivable` is not restated.

## Limits
- A proof counts for everything sold to the customer on its days; the form says so.
- A type without posting has no post and compares only the total: a reason swapped at the same total is not caught there.
- A proof entered while a merge is confirmed has no test; by reading, the customer's row makes the two wait.
- One proof for several companies is entered once for each. The page shows 100 proofs at most, the others by the customer's name. Nobody is warned before a proof ends.
- A proof for a supplier's bill does nothing: no such bill reads one.

## Changed tests and lists
- `document-tax-issue.test.ts` has one more case; `sales-tax-page.test.ts` gives the page the two readers it now needs; no older test is weaker.
- 22 older controls follow their functions to 0322, for GitHub, not run again here: 1 of G12-DOCUMENT-POST, 4 of G12-S2, 2 of G12-S3, 1 of MONEY-TO-BANK-1, 6 of SALES-TAX-T1, 1 of TAX-2, 7 of TAX-EVIDENCE-1-s1.
- One table more in the tenant list (346) and in the merge list, asked by `tax_proof_stands`. Shards 488 and 489. The schema snapshot also takes in what 0298 to 0303 had left out. `company-rule-pins.json` and the shipped release did not move.

## Controls (`test/evidence/SALES-TAX-T5.expected-red.json`)
28: `one-day-too-long`, `before-its-first-day`, `another-company`, `another-customer`, `taxes-on-this-bill`, `review-without-the-proof`, `issue-without-the-proof`, `books-ask-again`, `changed-while-issued`, `credit-follows-its-invoice`, `words-of-an-ended-proof`, `type-without-posting`, `one-proof-a-day`, `never-longer`, `table-keeps-it`, `read-one-company`, `end-one-company`, `changed-since-review`, `merged-with-a-proof`, `draft-says-it`, `last-day-typed`, `the-post-asks`, `credit-keeps-its-codes`, `credit-is-told`, `sign-the-paper-lacks`, `other-reason-asked-again`, `draft-only-for-its-readers`, `credit-told-of-an-ended-proof`, each with `t5-` before it. All ran red on the final product code, in a script that puts the control's text in, compares the failing cases and their reasons with what is declared, and puts the text back; the same files ran green on the same code. The gate's own runner did not run them.

## Gates (sandbox PostgreSQL 16, Node 22.24.0, not the pinned 22.22.2)
- Red first: on the unchanged code only "without a proof" passes; then `tax.unavailable`.
- PostgreSQL, green on the final product code: `sales-tax-proofs` 18 cases, `sales-tax-proofs-clicks` 11 (Chromium), `document-tax-issue` 13, `document-tax` 13, `tax-settings` 21, `sales-tax-amounts` 13, `-credit-parts` 5, `-races` 3, `-live` 6, `-form` 4, `-returned` 5, `-clicks` 13, `open-item-taxed-posting` 9, `open-item-payable-posting` 7, `billing-supply-tax` 5, `prepaid-costs` 15, `merge-records` 15, `batch-270-joined` 6.
- `tax-catalog` 42 of 43: its starter test is red on sort order with `en_US.utf8`, as T2's record says.
- 53 unit and integration files that import what was changed, and all 45 architecture files. Red, and not from here: `learn-tour` (buttons of earlier packets are not on its list; this packet's two are), one case of `surface-data-binding` (recorded pages; the same difference on the base), one of `merge-points-at` (`changeHistories`, on the base too), and the six architecture tests that need Docker or a user that is not root.
- Typecheck, eslint and prettier on touched files, `check-schema` (304 migrations, no drift), `regen-shared --check`, `pack-postgres-shards --check`, `check:boundaries`, `check:app-release`, `expected-red validate`.

## Not verified
- Full CI; `check:reachability` and `check:language-coverage`, which need a full suite run.
- The join with T4A and T7A: no line whose code a rule answered was issued with a proof. That joint test is worth having: 110.00 in the review and on the bill.
- Speed of the page with 100 proofs, which reads each name by itself.

## Test it yourself
Local demo, Manager, the circle at the top right, "Sales tax", with a tax code, a number and accounts entered (T2): "Customers without a tax", "Add a proof", find a customer, choose a tax, type a number and a day, yes. Then make an invoice to that customer on a type with sales tax: its page names the proof, Issue says which tax is not charged, the paper prints your text. Or run `node --import tsx --test test/postgres/sales-tax-proofs.test.ts` (4 minutes).
