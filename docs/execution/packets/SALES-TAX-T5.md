# SALES-TAX-T5 — customers without a tax: the proof a company holds, and what it does to a bill

Status: BUILDING (code final; controls and gates running)
CI tier: pending full
Branch `packet/SALES-TAX-T5` from `packet/BATCH-270` `b07ff7aaa` (T1, T2, T3A are in it). Critical: money. Every rate, name and number is invented (tax A 10 %, tax B 4 %). No new role, permission, ledger role or account; no release and no reader rung changes; closed in the real sign-in. No question is open.

## What is there now
1. **A proof** (`platform.tax_customer_proofs`): one company, one customer, one tax, the number or paper in the company's own words, a first day, and a last day or none. The program knows no kind of customer and no reason: the typed text is the reason, and the field says that it is printed on the customer's paper.
2. **Entered on the page "Sales tax",** part "Customers without a tax": find the customer by name, look, say yes, with the review, history and "somebody else changed this" of a tax number. A proof gets a last day or an earlier one, or is taken back from its first day; it never gets longer or other words, also not in the table. Two proofs of one customer for one tax never share a day.
3. **A bill** asks one function in the database, `tax_item_proofs`: the customer from the stored bill, the taxes from the codes of its lines, on its tax date. The review, the assessment and the post all ask it. Only proofs for taxes on this bill are passed on.
4. **Said beside the tax code** (design read). The review: "Tax B is not charged: “Paper 4471”. The lines keep their tax code BOTH: a proof takes its tax away by itself." or "Tax B is charged: the proof “Paper 12” ended on 2026-01-14." The page of a draft says it too, before anybody types a code without tax.
5. **The paper** prints "Tax B: not charged on 100.00. Paper 4471" (T3A's print, unchanged). The stored evidence has scope `party`.
6. **A customer with a proof that counts is not merged away;** the merge says to end the proof first. Otherwise its next bill would bear the tax without a word.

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
| a proof taken back between the review and the yes | nothing is issued; reviewed again: 114.00 |
| a proof taken back while a bill is being issued | it waits; the bill is 110.00, no deadlock |
| a type without posting (5 % and 7 % of 20.20, proof for the 7 %) | 21.21; a reason typed on a line stays for that line |

## Migration 0304 (provisional), and the join with T4A and T7A
One table, 15 new functions. Six are restated whole from their last text, each with a call or a few words more: 0296 `tax_subject_state` (two WHEN), `tax_review` (two actions, two IDs, the company check), `tax_confirm` (two WHEN, two refusals); 0297 `open_item_post_preview` (`tax_with_proofs(...)` around `exemptions`), `open_item_assess_tax` (`tax_issue_exemptions(...)` around `exemptions`), `open_item_post` (`exemption_scope='line'` in the line check, and one `PERFORM tax_require_proofs(...)`). At the join put these calls into the text of T4A and T7A; never take one side whole.
- **T4A:** the codes come from `facts->'lines'` and from what the executor sends, so a code that a rule answered counts as typed. Two CHECK lists of actions join.
- **T8:** what a proof left untaxed is `document_tax_line_components.exemption_scope = 'party'`; the base stands in `exempt_base`.
- Locks: 0296's confirm, the customer FOR SHARE, the company's proof lock. An issue holds that lock shared from its assessment, before codes and numbers.

## Decisions, one line each
- One text, not a kind and a number: a kind would be a list in the program. The printed reason is what the company typed.
- Overlapping proofs are refused, not "the newest wins": the paper would name a reason nobody chose.
- An empty date on a draft shows no notice; the review says it once there is a date.
- The merge asks a small function of its own; `require_record_archivable` is not restated.

## Limits
- A credit with codes typed on it names no invoice, so nothing can be followed: it takes the proof of the tax date typed on it, and the review says so.
- One proof for several companies is entered once for each. The page shows 100 proofs at most, the others by the customer's name. Nobody is warned before a proof ends.
- A proof for a supplier's bill does nothing: no such bill reads one.

## Changed tests and lists
@@LISTS@@

## Controls (`test/evidence/SALES-TAX-T5.expected-red.json`)
@@CONTROLS@@

## Gates (sandbox PostgreSQL 16, Node @@NODE@@)
@@GATES@@

## Not verified
@@NOT@@

## Test it yourself
Local demo, Manager, the circle at the top right, "Sales tax", with a tax code, a number and accounts entered (T2): "Customers without a tax", "Add a proof", find a customer, choose a tax, type a number and a day, yes. Then make an invoice to that customer on a type with sales tax: its page names the proof, Issue says which tax is not charged, the paper prints your text. Or run `node --import tsx --test test/postgres/sales-tax-proofs.test.ts` (4 minutes).
