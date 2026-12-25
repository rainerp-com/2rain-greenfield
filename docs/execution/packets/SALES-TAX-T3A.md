# SALES-TAX-T3A — sales tax on an owner's own invoices and on their credits

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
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
- Reader 220 here (219 is PREPAID-SPREAD-1's), 224 at the join: an older server refuses a release whose credits bear tax.
- Order of locks: the customer, the invoice, its tax row, its months, the books. A void against a credit, both orders, and two credits, on a taxed invoice over time: one waits, no deadlock (`sales-tax-races`).

## Question for the orchestrator (nothing waits for it)
The brief says that a charge or button without a code takes the code of its kind of line. Which code that is, is T4a's table. Here a person names it for each charge or button; without one the line is drafted blank and stops at Issue. T4a can fill the one place that is read, `taxCode` of the charge or button.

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
- Cause, read from the hidden error on main: at Issue the draft is reckoned again. That reads the record's charges (`reviewChargeBinding`, `billing-generate.ts:1006`) while another step of the same joined press is still open, and `join` (`record-writer-transaction.ts:233`) refuses: "Record writer children must run in order". Issue by itself joins nothing, so it goes through.
- The way round: issue the credit, then use it on the invoice, as two operations. Both work; the tests do it so.

## Controls (`test/evidence/SALES-TAX-T3A.expected-red.json`)
20, all run red for their named reason and restored here on 05256431e, the last code and tests: `t3a-credit-rounded-alone`, `t3a-credit-below-zero`, `t3a-credit-at-todays-rate`, `t3a-credit-of-an-exempt-line`, `t3a-credit-counts-a-voided-one`, `t3a-own-tax-not-counted`, `t3a-given-tax-not-counted`, `t3a-tax-read-by-a-stranger`, `t3a-credit-after-a-rollback`, `t3a-typed-code-drafted-away`, `t3a-named-code-changed`, `t3a-lines-in-order-of-ids`, `t3a-blank-code-issued`, `t3a-old-bill-not-voided`, `t3a-printed-by-the-release`, `t3a-room-without-tax`, `t3a-room-forgets-given-tax`, `t3a-credit-currency`, `t3a-taxed-less-untaxed`, `t3a-corrected-tax-not-seen`.
Older controls, red and restored after both merges: every one this packet or T1 re-pointed (7 `ledger-put-*`, 6 of CREDIT-PART-1, 4 of G12-S2-TAXED-POST, 2 of G12-S3-PAYABLES, `g12-balanced`, `invoice-words-sentence-on-the-page`, `mtb-reviewed-account-swapped`, `return-credit-over-the-invoice`), all 38 of SALES-TAX-T1, 12 of TAX-2 and 36 of TAX-EVIDENCE-1-s1, and `prepaid-credit-takes-rows-first`. The product code under them did not change after 09c93dd83.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, 25 December, on 05256431e)
- PostgreSQL, all green: `sales-tax-live`, `-form`, `-amounts`, `-credit-parts`, `-returned`, `-corrected` (each as the restored run of its controls), `-ahead` 1, `-races` 4.
- 46 PostgreSQL files beside it, all green, among them `tax-settings` 22, `tax-catalog` 44, `document-tax` 14, `document-tax-issue` 14, `ledger-recognition` 26, `prepaid-costs` 16, the `credit-invoice-*`, `return-credit*`, `credit-ahead-*`, `open-item-*` and `billing-*` files that name what changed, `migrations` 10, `tenant-isolation` 2, `engine-grants-explicit` 6. `tax-catalog` and `migrations` need the database in bytes order, as GitHub has it.
- 30 more unit files, `customization-upgrade` 120 and all six shares of `part-pairs`, green; `check:schema` (296), boundaries, `check:app-release`, green.
- Unit, compiler and architecture files the packet touches (15 files): 333 passed, 1 red only here: "matrix lock and legacy-process waits" needs a real `docker ps`.
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` 6878.

## Not verified
The full suites, a real browser, a real model, and the joined tree with BATCH-269. After the merges only the architecture files the packet touches ran; before them all did, and only those that need Docker or a user that is not root were red.

## Test it yourself
In a checkout with PostgreSQL: `node --import tsx --test test/postgres/sales-tax-form.test.ts` (4 minutes). It goes through Customize over HTTP. By hand only once the tax page (T2) is joined, because tax codes, the tax number and the tax accounts are entered there:
1. Customize, "Sales tax on ..." your invoice type; type a code beside each charge; read both sentences; approve.
2. Make an invoice with three lines of 33.33 and leave one code blank: Issue names that line. Type the code: 113.99.
3. Print it: Tax A 10.00, Tax B 4.00. Credit one line: 37.99.
