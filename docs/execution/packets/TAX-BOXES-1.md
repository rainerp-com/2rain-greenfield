# TAX-BOXES-1 — The boxes of a tax form, tied to the books

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/TAX-BOXES-1` from main b4d5630f7b. Critical: money, tax, company separation. Migration 0408 (provisional; CLOSE-LIST-1 and WEAR-1 took that number too). No rate, treatment, box number, form name or province is decided or written in code.

## For the owner: new functions and rights (a yes is needed before anything lands)
No new right, role, permission, account kind, ledger role or change kind. **But whoever may read the posted books and post journals in a company can from now on file a tax return there and take the last one back.** That holds for every role that has both today. A rule that somebody else approves a journal first is not asked for here. All functions are SECURITY DEFINER, taken from everybody first, and ask that right inside, again under their locks.
| Function | Login | Does | In plain words |
|---|---|---|---|
| `platform.tax_return_review`, `tax_return_undo_review` | runtime | read | what filing, or taking back, would do |
| `platform.tax_return_apply` | runtime | writes one return and one entry | files it or takes it back, with the single-use yes of the press |
| `platform.tax_return_did` | runtime | reads | what my own press did; nobody else's |
| `platform.tax_return_companies` | runtime | reads | where I may file |
| `north_star_internal.tax_source_rows`, `tax_source_returns` | module runtime | read | the tax of the books line by line; the returns with their boxes |
- Two tables no login reaches: `tax_returns`, `tax_return_entries` (forced row security, never changed or deleted). One check on the ledger: the entry of a return is turned back only by taking the return back.
- Written again with the same grants, 19: `tax_put_code`, `tax_read_codes`, `tax_read_code`, `tax_settings_read`, `tax_compute_document`, `tax_compute_credit`, `tax_printed_figures`, `tax_keep_evidence`, `tax_assess_document`, `tax_assessment_json`, `open_item_assessed_tax`, `open_item_post`, `open_item_post_account_plan`, `_claim_plan`, `_credit_plan`, `_base_plan`, `stock_bills_taxed`, `document_tax_printed`, `tax_report_page`.
- **Whoever may enter tax codes can say "the company owes this tax itself"**, which books tax to pay on every bill with that code. The tick stands on the code form of the sales tax page for everybody who has that page.
- One more file may ask for the single-use yes of a press: `tax-return-step.ts`, only after the review was read, bound to the digest of what stood there (`link-set-later.test.ts` lists every such door).
- "File a tax return" sends nothing to a tax office. It keeps the figures and makes one entry. A return is in one currency: sales in another without tax are named beside it and are in no box. **A company that charges or pays tax in a second currency has to void those papers before it can file; for one that sells at home in two currencies that is no way to work, and it needs a rate in the books first.**
- New in this round, inside only, no login may call them: `tax_money_types` (which types of paper only move money) and `tax_return_currencies` (the currency a return follows, or those to choose from). They read; no new right.
- **Closed in the real sign-in:** a report over an engine's rows (`addReportRevision: sourceId`), a list over them and a button of an engine (`READY_LIST_PARTS`, `kind=engineAction`) are parts that wait for a review of their own; the sales tax page and the old tax report are composed in the local demo alone. Tests: `test/unit/tax-boxes.test.ts`, `tax-report-page.test.ts`.

## RULE ZERO: which blocks make this, and can a company build it without us?
The report block (named lines), the list block and the button block, over one more engine's entries in the shared catalogues. A company makes all of it in Customize or by the assistant, names its own boxes, changes and takes them off. No page is made. The hand-made "Tax report" is debt from before the rule; it gets one right figure and nothing else.
A company adds it by saving a report over "Tax in the books" and placing the button "File a tax return" on a page it chooses. It sees its form for a period, each box opening its entries, and "Filed". Without it, nothing of this is on any screen. Two ready designs (a report "Tax form", a list "Tax returns filed" with its two buttons) are ordinary saved design.

## 1. Boxes
Source `northstar.taxbooks:source.tax_rows`, "Tax in the books", of a period. One row: one entry, one tax, one tax code, one kind of figure, with day, entry, paper, customer or supplier, tax office (the place), account, rate and amount. Kinds: sales with and without this tax; purchases with and without it (a supplier's paper without tax settings counts as without, by what the supplier is owed; a payment to a supplier, money paid ahead and money that comes back are no purchase); tax on sales; claimed back; not claimed; tax the company owes itself, and its claimed part; claimed by hand; paid or moved by hand; brought over; moved when a return was filed.
- Tax amounts ARE ledger lines, split over the codes of the paper by whole cents (largest rest), so any box equals its accounts to the cent. A void and a credit are minus rows of their own entry. What is claimed stands below zero, so "what is owed" is a plain sum line; a line may be turned to be shown above zero.
- The report block is widened for every source: a named line opens the rows behind it (first line that fits takes the row, as the report counts). Not for a report sorted by what stands against it.

## 2. A code with two sides
A tax in a code gets one more mark: "the company owes it itself". On a purchase it is not on the bill: the supplier is owed the price alone. 100.00 at 5 %, claimed by 40 %: cost 103.00, to get back 2.00, to pay 5.00, supplier 100.00. The share is the code's own "claimed" percent; without the company's number in that place nothing is claimed: owed 5.00, cost 105.00.
- The review before the yes names it ("... is not on this paper: the company owes it itself"). The old tax report has a figure of its own for it, never "Tax on sales"; that column stands only where there is some.
- The evidence keeps it with the same rounding and split as any tax. A credit and a void turn both sides back in the shares of the bill. Goods that arrived: the unclaimed part goes the road of TAX-IN-COST-1.
- Refused in words: such a code on a sale; one tax both charged and owed on one paper; a printed figure for it; no account chosen for it.
- A code of today has no such mark, and every digest and entry of it keeps its bytes. The mark is set on the sales tax page there is, by a person.

## 3. The wear table for tax
A first-year row gets a second key, the day acquired, beside the day of first use. Version 2 is appended: acquired from 2025-01-01 and used before 2030 counts 1.5; used 2030 to 2033 counts 1; everything acquired earlier reads as in version 1. `ccaPoolYear` is told the version, and a class-year worked out under 1 stays 40.00; the arithmetic is untouched. 200.00 of class 8 acquired in 2025 gives 60.00.
- Each row of version 2 says PROPOSAL, "confirm with your accountant", its address (laws-lois.justice.gc.ca, Annual Statutes 2026 c. 3, s. 103) and the day it was looked up. That address is closed to this machine: the row rests on a search that quotes it, and says so.
- Source "Wear for tax: classes and first year" lists every row, so any list or report shows it. Nothing claims or books by it.

## 4. Filed
Button `fileTaxReturn` ("on any page"): company, form (a saved report of theirs with named lines over the source), tax office, first and last day, the box that says what is owed, the account for it, the day of the entry. The review shows every box, the entries that come late by name, and the entry. One yes does all of it or nothing.
- **Kept:** boxes with their names and amounts, the form's own choices, who, when. Never changed; a list shows them after the form is gone.
- **Booked:** one entry empties each tax account by what the return holds, against the chosen account ("other current liability" or "other current asset"). Nothing to book: no entry. Zero boxes may be filed.
- **Locked for tax:** each entry with tax of that office is in one live return at most (unique index), days of one office never overlap (exclusion), and a return starts the day after the last one. A month may stay open.
- **Late:** an entry with a day in filed days that is in no return counts on the first day after the last filed one, with the days it belongs to in a column. So the live report of a filed period always equals what was filed, and the next one holds the late bill by name.
- **Undo** (`undoTaxReturn`, beside its row): who may file may take back the last live return of the office; the entry is turned back on a day the person names, its entries are free again, the row stays and says so.
- **Refused in words:** the box differs from the tax accounts; the form leaves out tax of this office, or holds tax of another; a paper whose stored tax differs from its entry (the entry is named, and where to look: "Trial balance" on the company's page); days not after the last return or in the future; a later return is filed; closed books; anything changed since the review.
- **What a payment is, the design says**, not the account: a supplier's paper of one amount without lines that takes off what is owed, or that is issued with a payment used on it. So a card, a passing account or money not yet banked change nothing. A bill of one amount is a purchase, a supplier's credit lowers the box. A type the design of today does not know is read from the design its last paper was issued under. A purchase paid at once, without a debt, is an entry by hand here and is in no box.
- **Another currency:** the return is in the currency of the last one that booked something. Before that, where the tax of the office stands in more than one, the form asks which, and puts the one of most papers first; with one it asks nothing and says it. The books hold no rate for an entry, so nothing is converted. An entry in another currency without tax is held, named on the review and in no box. One with tax is refused by its entry number, day and currency; an invoice and its credit are named together. The refusal says the way out: void them, or take the returns filed so far back and choose the other currency. Once voided or turned back, on any day, such a paper stops no return, and both halves are named.
- **Two people at once:** the company row is taken FOR UPDATE, as Close does, so every writer of the ledger is before it or after it. A form's key files once.

## Does the lock need the function of closing? No.
`ledger_write_entry`, `ledger_apply_books_close` and `closed_through` are not touched: the lock is on what a return holds, not on what may be posted.

## Limits, cost, and what the join must do
- 10,000 papers of two taxes in one period: form 574 ms, review 1,805, filing 2,443. Three weeks after twelve filed quarters of 500: 156, 645, 739.
- The kept boxes count. The live form of a filed quarter gains rows "without this tax" when the company later takes up a new tax at that office. A form changed or taken off changes no return.
- A sale with two taxes stands in "Sales with this tax" once for each; the ready form says to take a box of sales for one tax.
- Left out: whole-dollar rounding, a quick method, sending to an office, a rate for tax in another currency, one return for two offices, bills older than the books (named, never counted).
- **At the join:** renumber 0408. With CLOSE-LIST-1 list filing and taking back among its doors as "not offered". CURRENCY-1 writes `open_item_post_account_plan` again: whoever is second starts from the text on main that day.
- Two small points of the last read are left: taking back a return that booked nothing is refused for a day in closed books; two lines by hand of one entry on one account, tax and use share a row name.
- Questions for the accountant (nothing waits): how to enter a paper with tax in another currency; the day a paper counts (its entry's day here); a late paper in the next return; class 8 at 1.5; the claimed share of a tax the company owes itself.

## Tests and controls
- The part, PostgreSQL: `tax-boxes`, `tax-boxes-cases`, `tax-boxes-part`, `tax-boxes-size`; two sides: `tax-boxes-sides` (mark set on the page, entry, boxes, tax report, no number, refusals, void after filing), `tax-boxes-goods` (goods that came first, credit of half twice, void, beside a printed tax). Units: `tax-boxes`, `cca-pool`, `tax-report-page`.
- On the last migration: every other PostgreSQL file with tax in its name (41), and 36 of bills, credits, goods sent back, stock clearing, recognition and carry-in, for the functions written again; then 10 of the books, reports and buttons. All green but `tax-catalog`, which is red on main b4d5630f7b here too (this machine sorts text in another order). **Not run:** 63 further PostgreSQL files that issue a bill in passing; the join's full run holds them.
- All 646 unit files and 55 architecture files, once; each red was cured and that file run again. Red here: the four "matrix" tests, which need a real Docker (red on main here too), and two of `test-lock-observability`, for this machine runs as root (not compared with main). No browser test was written for the new tick; it is pressed over HTTP.
- Both buttons pass what every button is asked (`step-buttons`), and the returns and the wear table are read without one list, each in turn (`one-list-away`).
- `when-paid-ways` now says a filing holds no income and no cost. The wear table is brought by the module that owns it (`wear-for-tax.ts`), so no shared code names a country.
- **Last round** (read at 1d526fdb99, accepted; shoulds 1 to 4). `tax-boxes-cases`: a sale abroad, tax abroad refused and then voided, a purchase without tax settings, a paper that is not tied, the same key again, two taking back at once, another door. `tax-boxes-goods`: own tax claimed by 100; by 0 beside a charged one; no number; each with its credit or void. Run on these lines: types; all six `tax-boxes` files; `tax-report`, `tax-report-rights`, `supplier-tax-credits`, `supplier-tax-goods`; the 17 unit and architecture files that name them (one red, `repository-hygiene`: a matrix test that needs a real Docker); the schema picture. Both new controls and the four older ones whose test files changed were run red; the other four were not run again. Speed for 10,000 papers, before and after on one machine: form 716 and 768 ms, review 2,412 and 2,903, filing 3,454 and 3,655. Not run: a browser, and the 63 bill files named above.
- **Ten controls**, run red: an untaxed sale not held, a late paper lost, a payment by hand unsaid, something posted since the review, another tax office, rows without the right, owed tax called sales tax, a credit that gives it back, tax in another currency lost, a purchase without tax settings lost. 91 older controls point at the text that is live now; the five whose words changed were run red, the other 86 have the same words and were not run again.

## Test it yourself
1. Sales tax, "Add a tax code": tick "the company owes it itself", 5 %, claimed 40. Choose its two accounts. Issue a supplier's bill of 100.00 with it: the review shows 103.00, 2.00, 5.00 and 100.00.
2. Customize: a report over "Tax in the books", ready form "Tax form"; the list "Tax returns filed" with its two buttons. Open the form for last quarter and press a box: its entries.
3. "File a tax return", read, yes. Enter a bill dated in that quarter: the form stays as filed, and the next one shows the bill with the days it is late for. Take the return back from the list.
