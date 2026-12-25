# SALES-TAX-T3A — sales tax on an owner's own invoices and on their credits

Status: BUILDING (code final and accepted; controls and gates running on the last tree)
CI tier: pending full
Branch `packet/SALES-TAX-T3A` from `packet/SALES-TAX-T1`, with `packet/PREPAID-SPREAD-1` efab57ea4 merged for the race test. Critical: money. Accepted at e7852ad3b (`claude/review-SALES-TAX-T3A`); what came after it (a7186aba8 to 05256431e) is the review's own points, tests and controls. Every rate, name and number is invented (tax A 10 %, tax B 4 %). Closed in the real sign-in.

## What an owner gets
1. **Turned on in one change.** "Sales tax on ..." in Customize, or the assistant's draft, turns tax on for an invoice type and for the credits that take back its lines, together. A credit note that names no line is on only when ticked; else it gives back no tax, and the page says so. The program holds no rate, no place and no "taxed or not": every code is one a person typed.
2. **A line without a code stops at Issue,** named as a person counts the lines ("“Cleaning”, line 2 have no tax code"). A charge or button may name a code and then drafts its lines with it. A code typed where the charge names none is kept by the next Generate; one the charge named is not changed without a word.
3. **A type already in use.** The issued and the voided bill read, print and add up as before; both kinds of draft ask for a code. A bill from before tax is credited without tax, and voided with its own two lines.
4. **The credit of a taxed invoice** gives back, per tax, max(0, rounded tax on everything live and credited including this one, less tax live credits gave back), at the rates stored with the invoice.
5. **The paper** names each tax with its rate, base and amount, and the company's tax number; also after a release without tax was put back.
6. **The credit for returned goods** reckons what is left with tax and drafts the most that fits.

## Amounts, all on PostgreSQL
| Case | Result |
|---|---|
| 3 x 33.33 | 99.99 + 10.00 + 4.00 = 113.99; receivable 113.99, revenue 99.99, A 10.00, B 4.00; a void mirrors all four |
| credited in three parts | 37.99, 38.01, 37.99; nothing left. A part voided in between and given again: still exactly 14.00 |
| A becomes 12 % from 1 February | the January bill still prints and gives back 10.00 |
| 100.00 billed, goodwill 40.00 used, all returned | drafts 64.91 + 6.49 + 2.60 = 74.00 |
| 0.14 left | drafts 0.12 (0.13 with tax), and says one cent more would not fit |
| 28 days billed ahead 1,120.00 + 156.80, back after 10 | drafts 336.00, issued with 47.04 of tax: 383.04 |
| USD 99.99 | USD 113.99; a credit in another currency is refused |

## Migration, reader, locks
- `0296_document_tax_credits.sql`; the join gives it its number. New columns on the tax evidence; `document_tax_printed` rides on the right to read the document. No role, permission, ledger role or account kind.
- Reader 219 here, 224 at the join: an older server refuses a release whose credits bear tax.
- Order of locks: the customer, the invoice, its tax row, its months, the books. A void against a credit, both orders, and two credits, on a taxed invoice over time: one waits, no deadlock (`sales-tax-races`).

## Limits
- **The digest of a price rule changes when its charge gets a tax code.** Presses made before are then not recognised as presses of this rule. In one narrow case (a daily price removed later beside a fee billed in advance, no time line yet) Generate charges refuses where it went on before. It can refuse, never bill twice.
- Negative and discount lines on a taxed bill stay refused.
- The paper of a voided bill can change when a tax's name or number is corrected later. A line whose code holds no tax prints nothing about it. `tax.assessmentInvalid` (for example above 500 lines) has no sentence of its own.
- Not here: a code chosen by place or rule (T4a), supplier bills (T7), the report (T8), customers without tax (T5).

## Follow-ups
**"Issue and use" fails for a credit of time billed ahead. It is not a tax fault: it happens without tax too, and on main.** Seen, not only read, on 25 December in three worlds: this branch with tax, this branch without, and `main` e0a729090 without. Nothing cured here.
- Steps: a hire at 1,000.00 for 28 days with a 12 % waiver, billed ahead; issue the invoice (1,120.00; with tax 1,276.80) once the days have passed; correct the return to day 10; "Draft a credit for time not used" drafts 300.00 and 36.00; open that credit, press Issue.
- The review is right: "Total CAD 336.00 ... It lowers what HI-000001 owes by CAD 336.00, from CAD 1120.00" (with tax 383.04, from 1276.80).
- Confirm Issue answers 422: "Operation refused. The provider refused this operation for a reason this application cannot yet present in plain language", `OPERATION_REFUSED`, `MODULE_PROVIDER_FAILURE`.
- Nothing is booked: the credit stays a draft without a number, the invoice still owes 1,120.00 (1,276.80). Announced, not silent.
- The way round: issue the credit, then use it on the invoice, as two operations. Both work; the tests do it so.
