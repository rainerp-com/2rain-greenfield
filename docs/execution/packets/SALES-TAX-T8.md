# SALES-TAX-T8 — the tax report, and its tie to the books, by bill date

Status: DESIGN (being built)
CI tier: pending full
Branch `packet/SALES-TAX-T8` from `packet/BATCH-270` `50bda0f31`. Critical: money and rights. Rates in every example are invented (tax A 10 %, tax B 4 %).

## Design
**What exists.** The tax of each bill is frozen at Issue, per line and tax (0081, 0085, 0297); a void stores a withdrawal. The entry books each tax with its ID in `ledger_lines.qualifier` under `tax_payable` or `tax_recoverable` (0093, 0094). Statements read through one gate, `ledger_report_access` (0106:46), and hide a source the person may not open with `ledger_visible_source` (0106:59). `readPostingCoverage` (`ledger-posting-coverage.ts`) counts issued bills without an entry and is called by nothing. "Who owes us" (`open-accounts.ts`) is the pattern for a page with a print view. No tax report exists, on no branch.
**Smallest version.** One migration with one read-only function; one reader beside `ledger-posting-coverage.ts`; one page, "Tax report".
1. *Choice:* company, from, through (this business year to today when empty). By the accounting date of the entry, which is the bill's date; a void counts on the day it was made.
2. *Per currency and tax:* sales with the tax, sales without it, collected, paid and claimed back, difference; paid and not claimed stands beside it for information. Collected and claimed are the ledger's lines; the sales are the bills' stored evidence.
3. *Tie, per tax account and currency:* tax stored with the bills + entered by hand + brought over = movement of the account. Each bill is put on the account its OWN entry used, never on today's choice.
4. *What does not tie is named:* a bill whose stored tax differs from its own lines, a tax line of a document without stored tax, a bill with tax or a void without its entry. The page says by how much, above the figures. Issued bills without an entry are counted and listed.
5. *Each figure opens* the bills behind it, with a total that equals it; a bill opens its own page. By hand opens the entries.
6. *Print* as "Who owes us" prints; *spreadsheet* as lists export (CSV, a cell never starts a formula).
**Who.** Exactly who may read the ledger reports in that company (owner's yes of 24 December). No new right, role or account. A bill the person may not open keeps its amount and loses its name. The menu names the page only for that person and only where a tax has been entered. Closed in the real sign-in (`pilot-composition-root.ts` does not compose it).
**Amounts.** January to March: invoice 99.99 + A 10.00 + B 4.00 = 113.99; supplier bill 50.00 + A 5.00 claimed + B 2.00 not = 57.00. A: collected 10.00, paid 5.00, difference 5.00. B: collected 4.00, claimed 0.00, not claimed 2.00. By hand 2.00 on A's account: bills 10.00 + by hand 2.00 = 12.00, ties. One account for both: 14.00. CAD and USD are two tables.
**Undo.** It reads only; nothing to undo. Taking it out is one commit.
**Stays out.** Filing, boxes, money received, a tax report for several companies, the tax named on a hand line (T7A).
