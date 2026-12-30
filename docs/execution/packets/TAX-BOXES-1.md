# TAX-BOXES-1 — The boxes of a tax form, tied to the books

Status: DESIGN
CI tier: pull request
Branch `packet/TAX-BOXES-1` from main b4d5630f7b. Critical: money, tax, company separation. Migration 0436 (provisional). No rate, treatment, box number, form name or province is decided or written in code.

## New functions and rights (none taken as given; the owner says yes before anything lands)
No new right, role, permission, account kind, ledger role or change kind. New functions, all SECURITY DEFINER with `REVOKE ALL FROM PUBLIC`:
| Function | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|
| `north_star_internal.tax_source_rows` | module runtime | reads | `tax_report_access` of this company | the lines the boxes add up |
| `north_star_internal.tax_source_returns`, `tax_source_return_boxes` | module runtime | reads | the same | the returns that were filed, and their boxes as filed |
| `platform.tax_return_review` | runtime | reads | the same and "Post journals" of the ledger in this company | what filing would keep and book |
| `platform.tax_return_file` | runtime | writes one return, one entry | the same, again under its locks | files the return |
| `platform.tax_return_undo` | runtime | writes one turned back entry | the same | takes the filing back |
| `platform.tax_return_did` | runtime | reads | own press only | a lost answer is told, not done twice |
Tables `tax_returns`, `tax_return_entries`: forced row security, no table grant to anybody.
Restated, same grants: `tax_put_code`, `tax_read_codes`, `tax_read_code`, `tax_compute_document`, `tax_compute_credit`, `tax_printed_figures`, `tax_keep_evidence`, `tax_assess_document`, `tax_assessment_json`, `open_item_assessed_tax`, `open_item_post`, `open_item_post_account_plan`, `open_item_post_claim_plan`, `open_item_post_credit_plan`, `open_item_post_base_plan`, `document_tax_printed`, `tax_report_page`.

## RULE ZERO: which blocks make this, and can a company build it without us?
The report block (named lines), the list block and the button block, over one more engine's entries in the shared catalogues. A company makes all of it in Customize or by the assistant, names its own boxes, changes and takes them off. No page is made. The hand-made "Tax report" stays as it is: debt from before the rule.
A company adds it by saving a report over "Tax in the books" and placing the button "File a tax return" on a page it chooses. It sees its form for a period, each box opening its entries, and "Filed". Without it, nothing of this is on any screen. Two ready designs (a report "Tax form", a list "Tax returns filed" with its two buttons) are ordinary saved design.

## 1. Boxes
Source `northstar.tax:source.tax_rows`, "Tax in the books", of a period. One row: one entry, one tax, one tax code, one kind of figure, with day, entry, paper, customer or supplier, tax office (the place), account, rate and amount. Kinds: sales with and without this tax; purchases with and without it; tax on sales; claimed back; not claimed; tax the company owes itself, and its claimed part; claimed by hand; paid or moved by hand; brought over; moved when a return was filed.
- Tax amounts ARE ledger lines, split over the codes of the paper by whole cents (largest rest), so any box equals its accounts to the cent. A void and a credit are minus rows of their own entry. What is claimed stands below zero, so "what is owed" is a plain sum line; a line may be turned to be shown above zero.
- The report block is widened for every source: a named line opens the rows behind it (first line that fits takes the row, as the report counts). Not for a report sorted by what stands against it.

## 2. A code with two sides
A tax in a code gets one more mark: "the company owes this tax itself". On a purchase it is not on the bill: the supplier is owed the price alone. One entry holds the price, the tax owed (tax payable of that tax), the claimed share (tax to get back of that tax) and the rest in the cost of the line. The share is the code's own "claimed" percent, and nothing is claimed without the company's number in that place, as today.
- The evidence keeps it with the same rounding and split as any tax. A credit and a void turn both sides back in the shares of the bill. Goods that arrived: the unclaimed part goes the road of TAX-IN-COST-1.
- Refused in words: such a code on a sale; the same tax charged by the seller and owed by the company on one paper; a printed figure for it; the owed side without a chosen account.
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
- **Refused in words:** the box differs from the tax accounts; the form leaves out tax of this office, or holds tax of another; a paper whose stored tax differs from its entry; two currencies; days not after the last return or in the future; a later return is filed; closed books; anything changed since the review.
- **Two people at once:** the company row is taken FOR UPDATE, as Close does, so every writer of the ledger is before it or after it. A form's key files once.

## Does the lock need the function of closing? No.
`ledger_write_entry`, `ledger_apply_books_close` and `closed_through` are not touched. A late paper must still be accepted, so the lock is on what a return holds, not on what may be posted. Nothing waits for CLOSE-LIST-1 or LOCK-PARTS-1.

## When the design changes, cost, limits
A form changed or taken off changes no return. A column of ours that goes makes that report alone idle, as every report. 10,000 papers of two taxes in one period: measured, target under the report's own deadline.
Left out: whole-dollar rounding, a quick method, sending to an office, tax in other currencies, one form for two offices, wear worked out per asset, bills older than the books (named, never counted).

## Questions for the accountant (nothing waits)
The day a paper counts (its entry's day here); whether a late paper belongs in the next return; class 8 at 1.5; the claimed share of tax a company owes itself.

## Paused on 2026-12-30: where it stands

- Tested, green: the wear table (`test/unit/cca-pool.test.ts`, 24); boxes and "Filed" on PostgreSQL: `tax-boxes` (8 cases, last run before two small edits to the step's refusal), `tax-boxes-cases` (7), `tax-boxes-part` (6), `tax-boxes-size` (2). Types were clean then.
- Both musts of `reviews/TAX-BOXES-1-code-1.md` are cured and tested: the step reads a form for the one office only (`within`), and filed days are read for late or held entries alone. In ms: 10,000 papers: form 574, review 1805, filing 2443; three weeks after twelve filed quarters of 500: 156, 645, 739.
- Its shoulds, done: "brought over" is named on the review, the fingerprint orders by amount too, the ready form speaks of two taxes, the wear list says whose law; tests of a closed month, a credit, a hidden paper, two codes, "when paid", off and on again.
- Written, NOT tested, types not checked: the mark "the company owes it itself" on the sales tax page (`tax-settings.ts`, `component-registry.ts`), its words, two refusals. The SQL of the two-sided code in 0408 has no test at all.
- Red: nothing known in this packet's own files. Not run on the last migration: `tax-report*`, `supplier-tax*`, `sales-tax*`, `tax-settings`, the wide unit tests, lint of all touched files.
- 0408 is now edited by hand in `db/migrations/0408_tax_boxes.sql`; the scripts it was put together with are gone.
- Next, two-sided code: the old tax report still says "Tax on sales" for the owed side (`collected` in `tax_report_page`, `apps/web/src/tax-report.ts`): give it a figure of its own. The preview in `open-item-capability-executor.ts` shows no mark. Tests: 100.00/5.00/40 % gives 103.00, 2.00, 5.00, 100.00; credit of half; void after filing; goods that came first; no tax number; another printed tax.
- Next, shared: `db/schema.snapshot.json`, `tenant-completeness.manifest.json` (`tax_returns`, `tax_return_entries`), `scripts/regen-shared.mjs`, step and source unit tests, controls with their red run.
- Next, record: new functions, owner's list as the review gives it, limits (kept boxes count, not the live form, once a new tax is taken up), what the real sign-in keeps closed. Then CODE FINAL TAX-BOXES-1.
