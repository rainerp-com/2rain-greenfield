Verdict: REVISE
8ed13c8850d861903dfa3838bc3ac8807523c35c

SALES-TAX-T8, full review against base 50bda0f31. Reading only: no test, control or page was run. The core is right: the amounts come from the ledger, each bill is compared with its own entry and account, nothing is netted, and a fault is named above the figures, on paper and in the file. Four things block. All are small repairs. `M` is `db/migrations/0304_tax_report.sql`, `G` is `packages/postgres-provider/src/tax-report.ts`, `W` is `apps/web/src/tax-report.ts`, `C` is `apps/web/src/component-registry.ts`.

## Blocking

**B1. More people can read it than can read the ledger reports** (M:27, M:196-202, G:334 and G:480, G:488).
The page asks only for the engine right `journal_read`. That right also comes with three other permissions: "close the books", "set up companies that trade with each other" and "post between companies" (`packages/canonical-model/src/capability-engine-grants.ts:62, 70, 72`; SQL twin 0192:29-37). The trial balance asks one thing more: the permission "Read posted books" (`bookkeeping_report_read`), at the query gateway. The owner's yes of 24 December is "the report with `ledger_report_read`".
- Example: a role holds "close the books" and not "Read posted books". The trial balance refuses this person. The Tax report opens and shows 99.99 of sales, A 10.00, B 4.00, and each bill's amount. The record says "Exactly who may read the ledger reports".
- The lane's own test shows it: the buyer gets only `journal_read` (`test/helpers/tax-report-world.ts:29`) and reads the report.
- Repair: ask as well for the permission of the release's own journal inquiry read, in this company, in the page function, in the menu function and in the last check. The page function already loads the query catalog. Where the release has no such read: refuse.
- Test: a role with "close the books" only: no menu entry, 404 for page, print and file, NULL from the database. With "Read posted books": it opens. One control that takes the new question out.

**B2. Sales without a stored tax answer are missing, and the page does not say so** (M:100-105; C:10386, C:10522).
Sales are only documents with stored tax lines. A bill issued before tax was turned on, or of a type without tax, has an entry in the books and no tax evidence. It appears nowhere. So does a credit of such a bill. The design asks for the opposite (2.4: "Bills without tax evidence or without an entry are counted and listed"); `readPostingCoverage` covers only the second half.
- Example: 500.00 invoiced on 15 January, tax turned on 1 February, 99.99 invoiced on 10 February. January to March says: all sales 99.99, sales without tax A 0.00, "agrees", "Every document issued in this period is in the books". The books hold 599.99 of sales. For January alone the page says "No bill with tax in this period" and nothing about the 500.00.
- Repair: one line per currency, on page, print and file: "1 document without a tax answer, 500.00, is not in these sales", opening its rows. Count the issue and void entries of sales documents that have no assessment, or one without lines. Receipts are not sales. Do not add them to "Sales without this tax": that would be a choice.
- Test: these amounts, the void of the old bill as a minus, a credit of it. One control.

**B3. The spreadsheet leaves out a figure of the page** (W:237-277).
The page and the print show "All sales on these bills" for each currency. The file does not hold it. The record says the file "holds what the page shows".
- Example: one invoice of 500.00 with a code that holds no tax. The page shows 500.00. The file shows two empty tables, "Agrees with the books, Yes", and no 500.00.
- Also missing in the file: the names of the documents not in the books (page: yes; file: counts only), and the sentence on which day counts.
- Repair: write the sales rows, the names and that sentence. Test: every figure and sentence of the page is in the file, for this example. One control.

**B4. Questions that belong to the accountant read as settled, and two headings say more than is true** (C:10527, W:20-30, W:148).
- "By the date of each bill; a voided bill counts again, as a minus, on the day it was voided" states a method. When tax counts (bill date or money received) is question 4 on the sheet; a void, a credit or a late bill after filing is question 17. The design says the page refuses to guess. Repair: add "This is how the program counts. Ask your accountant which day counts for your return, and what to do about a void, a credit or a late bill after a return was sent."
- "Paid and claimed back 5.00" stands there for a supplier bill that nobody has paid and that is in no return. It sounds as if a claim was made. "Collected 10.00" stands there before the customer paid. Repair, for example: "Tax on sales", "Tax on purchases, to claim back", "Tax on purchases, not claimed". Also in the sentences that name a fault, in print and file.
- "Sales with this tax" also holds sales at a rate of 0, and an exempt line stands under "without". Example: 100.00 at 10 % and 100.00 at 0 % show 200.00 with 10.00 of tax. Whether a return keeps these apart is the accountant's answer. Repair: say it under the table; do not choose. A row for each stored rate would show it better (`document_tax_line_components.rate_percent`, as the printed bill already does), but may come later.
- Test: the page, the print and the file hold the sentence.

## Smaller points

1. M:140-141. "Sales without this tax" searches all stored tax rows once per bill: 3,000 bills and two taxes are 18 million comparisons, perhaps twice, within a limit of 2 seconds. By reading, the figure will often answer "too many bills" at sizes where the report itself opens. Use a join. Time every figure at 3,000 bills, not only "Collected".
2. The 0.2 s was measured on planted rows without documents, so the count of bills not in the books scanned nothing. Say so, or measure it with real rows.
3. The limit is 10,000 tax lines: with two taxes about 5,000 bills. The page opens on the whole business year, so a company with 20 bills a day gets a refusal first and a busy quarter must be added up by hand. It is refused in words, never cut. Name it under Limits.
4. M:36, M:69-76. The page starts at the first day of the business year, also when the books started later. A taxed bill from before that day then says "Do not use these figures before this is cleared up", and nobody can clear it, all year. Start at the later of the two days, and name such bills without the alarm. A bill carried in at the start is named the same way, and its later void shows as "holds -10.00, but the books hold 0.00". For T10.
5. "Difference" leaves out entries by hand. The page should say so beside it: 3.00 of tax A on a cash purchase, booked by hand, is not in the 5.00.
6. A bill dated 30 March and issued on 5 April changes the March report. The print does not say when it was made. Print the day and time (`readInstant` is there).
7. A bill with a tax day of its own is counted by its bill date. That is the ruling; say it in the record.
8. Tests that are missing: a tax claimed in part (50 %: 5.00 gives 2.50 and 2.50), a rate of 0, an exempt line, a credit that names its invoice (T3A's kind) after the tax account changed, a voided credit. By reading they come out right.
9. The record still holds `@@GATES@@` while line 3 says BUILT. Correct "Exactly who may read the ledger reports" after B1.
10. A print or file with 500 documents reads each name one after the other. Not measured; the record says so.

## Read and found right

- The tie: stored tax of each bill, credit and void against its own lines, on the account its own entry used. An account changed between bill and credit ties on both. A tax account of the ledger keeps its kind, so no line slips out.
- Only documents, entries by hand and opening entries can reach a tax account. Posting rules may not post tax roles, so no tax payment can lower "Collected".
- Months: a bill and a credit on their own date; a void on the day it was made, or the bill's date when that is later; the old month stays as it was. A closed day is refused by the ledger.
- A tax renamed (only while no live bill carries it) or a code retired: the stored tax stays, under its ID. Tax on tax does not exist in the program; the base is the stored one.
- A company without a tax number: no tax on sales is possible; on purchases all stands under "not claimed". A period with nothing says so. Books not started: refused in words.
- Rounding: whole cents of one currency, one rounding per tax and bill as stored. Two currencies have tables of their own and are never added.
- A document the reader may not open keeps day, entry number and amount and loses its name, in the database and again in the page, as in the ledger reports. A right in one company opens no other.
- Nothing is filed, marked or posted. Both functions only read.
- Real sign-in: closed. The page is composed for the local demo only.
- Company B: no new entry, no new database read without tax on a type; only the name of the stylesheet moved.
- Controls: all 21 texts stand once in their file and the messages fit. Missing: B1 to B4.

## What this report assumes of T7A and T4A (both in round 2)

- T7A: `document_tax_component_totals.tax` and `.recoverable` are the final figures, the printed one included; the claimed part is booked on `tax_recoverable` with the tax's ID as `qualifier`, under `openItem.issue` and `openItem.void`; a supplier's credit has direction `input` and effect `credit`. T7A's record says the same.
- T7A's B1: a credit booked on today's account instead of the bill's still "ties" here, on both accounts. This report cannot find that fault. T7A must.
- T7A gives hand lines a tax and a use ("claimed back" or "payment"). This page ignores both. A tax claimed back by hand must get its own column before a company uses the report. Name an owner for it at the join.
- T4A: nothing. An issued bill keeps its code and tax. Its answer "NONE" counts as a sale without tax, with evidence.
- T5: a customer's proof is stored as an exempt base, so it falls under "without this tax".
- Migration 0304 is used by T4A, T7A and T8. All three also move `db/schema.snapshot.json`, `package.json`, `component-registry.ts` or `surface-runtime.ts`, and the menu part of `composed-application-runtime.ts`.
