# SALES-TAX-T5 — customers without a tax: the proof a company holds, and what it does to a bill

Status: BUILDING (design)
CI tier: pending full
Branch `packet/SALES-TAX-T5` from `packet/BATCH-270` `b07ff7aaa` (T1, T2, T3A are in it). Critical: money. Every rate, name and number is invented (tax A 10 %, tax B 4 %). No new role, permission, ledger role or account.

## Design
**What exists.** The engine takes "this tax is not charged to this customer, because ..." and keeps it: `tax_compute_document` accepts an exemption of scope `party` (0296:482-545), the evidence stores scope and reason (0081:59), a credit of invoice lines copies both from its invoice (0297:82), and the paper prints "not charged on ... reason" (`document-tax-print.ts:133`). Nothing supplies one: the preview (0297:327) and Issue (`open-item-capability-executor.ts:1776`) only read exemptions typed on a line, and the post refuses every other one (0297:432). Numbers are entered with a review and a yes on the page "Sales tax" (0296, `tax-settings.ts`).

**The smallest version.**
1. **A proof** (migration 0304, `platform.tax_customer_proofs`): one company, one customer, one tax, the number or paper as the company writes it, a first day, and a last day or none. The program has no list of kinds and no reason of its own: the typed text is the reason that is printed.
2. **Two proofs of one customer for one tax and company never share a day.** So one reason counts, and it is clear which.
3. **One reader in the database** answers "which taxes on this bill has this customer a proof for, on its tax date": the customer from the stored bill, the taxes from the codes of its lines. The review, the assessment and the post all ask it; the caller's word is never taken. Only proofs for taxes on this bill are passed.
4. **The review of Issue says it:** "Tax B is not charged: <proof>." or "Tax B is charged: the proof <proof> ended on 2026-01-14."
5. **The page:** one more part of "Sales tax", "Customers without a tax": find the customer by name, choose the tax, type number or paper and days; the same review, yes, history and "somebody else changed this" as a tax number.

**Who.** Entering, ending and reading the list: whoever may enter this company's tax numbers today. The page shows only names of customers the person may open. The reason on a bill: whoever may read the bill, or may issue it.

**Every door to a taxed bill of a customer.** Issue on its page, Issue from a list, issue and use: one executor and one post. A bill of a type without posting: the same reader. Credit of invoice lines: the invoice's stored reason, no proof is read. A credit with codes typed on it names no invoice: the proof on the tax date typed on it, and the review says so. Supplier bills: no proof is read.

**Worked amounts.** 100.00 with A and B, proof for B: A 10.00, B 0.00, total 110.00, reason printed. The proof ended the day before: 114.00. The proof of company 1, a bill of company 2: 114.00. Proof for B, a bill with A only: 110.00, no word of B. Proofs for A and B: 100.00. That 110.00 invoice credited after the proof was taken back: 110.00, A 10.00, B 0.00. A 114.00 invoice credited after a proof came: 114.00.

**Undo.** A proof gets a last day, or is taken back from its first day as never valid; it stays in the history. Issued bills keep what they were issued with. To correct one: void it and issue again.

**Two at once.** Issue holds the company's proofs still from its reckoning to its end; a new or ended proof waits. A proof changed between review and yes changes the total, and the yes is refused.

**Merged customers.** A customer with a proof that counts or is still to count is not merged away: the merge says to end the proof first. Else its next bill would be taxed without a word.

**Closed.** The page is not composed in the real sign-in and tax is never opened there. A company without proofs reviews, issues and posts byte for byte as before. No release changes, so no reader rung.

**Stays out.** Kinds of customer, a check of the number with an authority, the file itself (it hangs on the customer as any attachment), a warning before a proof ends, one entry for several companies, proofs for supplier bills.
