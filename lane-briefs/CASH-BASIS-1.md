RULE ZERO COMES FIRST: GENERAL BLOCKS ONLY, NEVER A HAND-MADE PAGE. `git show origin/claude/lane-briefs:lane-briefs/RULE-ZERO.md`. It wins over this brief.
YOUR ID: CASH-BASIS-1
INCOME AND COSTS WHEN PAID (cash basis), AS A SOURCE OF THE REPORT BLOCK.
THE OWNER'S ORDER, 28 December 2026: "please get a lane working on cash accounting as well". Critical: money is read. Nothing posts, nothing is written, the books stay as they are: this is a second way to READ them.

BASE: branch packet/CASH-BASIS-1 from origin/packet/BATCH-286 at 83bd083259 (it holds the report block, the sources of the books and BOOKS-GAPS-1). Merge packet/BATCH-286 again when its record says BUILT, later origin/main. Never push to it. If the branch already has a commit by 'Claude', another session is at work: end with one sentence.
READ FIRST: in lane-briefs: RULE-ZERO.md, OWNER-RULES-1225.md, CI-RULES-1227.md, BATCH-283-NOTES.md (point 32: a release stores what was chosen and nothing else), "INSTALLS" and "POSTGRES IN THE SANDBOX" of FIELD-MEANING-1.md. In the tree: AGENTS.md; docs/architecture/posting-kernel-guarantees.md; docs/execution/packets/BOOKS-REPORT-1.md and BOOKS-GAPS-1.md; packages/canonical-model/src/engine-sources.ts, books-sources.ts, open-item*.ts; packages/postgres-provider/src/books-source-read.ts, ledger-statement-read.ts, ledger-groups.ts; packages/customization/src/ready-source-reports.ts; db/migrations/0387_report_sources.sql (ledger_source_lines is the pattern), 0375, 0238, 0310, 0323.

WHAT EXISTS: a company makes its own reports over any source, with named lines, conditions, two periods, print and CSV. The books already know which payment settled which paper, how much and when, also if it was undone. Each posted paper has its ledger lines with accounts. MISSING: money followed back to the lines of the paper it paid.

BUILD
1. A source "Income and costs when paid" beside "Posted lines of the books". One row = one part of money that came or went (or of a settlement), for one line of one paper: day, account with number, kind and group, currency, amount, what it is (below), the payment, the paper, customer or supplier, job. Reuse the columns of BOOKS_COLUMNS and their readers wherever they mean the same.
2. A source "From the profit in the books to the profit when paid": one row per reason and paper, so that a company's report starts at one, ends at the other and shows every step.
3. Two ready reports as DATA in ready-source-reports.ts, which a company saves, renames, changes, copies and takes off: "Income and costs when paid" and "Why it differs from the books". No page, no address, no heading in code. The assistant drafts the same member.

THE RULES OF MONEY (binding; where the code proves one impossible, stop that part and write it at the top of the record)
a. A settlement counts BOTH its papers, each by its own lines without the line that is owed. Money against an invoice: the invoice's lines. A credit note used on an invoice: the invoice's lines and, with the other sign, the credit note's lines; together 0.00. "Written off" is such a credit note: income and other expense, together 0.00.
b. The day is the day the money moved for what was settled that day. Money that is matched later stands from its own day under "Not matched to a paper yet", and on the day of matching it leaves there and goes to the lines. So a month that is over never changes afterwards. An undone or returned payment turns its rows on the day it was undone, never on the old day.
c. Splitting: what a paper's lines have counted follows from the total settled so far, by one rule that always adds up to the cent; a settlement's rows are the difference between after and before. Paid in full = exactly the lines of the paper, in whatever order parts came or were undone. Exact numbers only, in the database. Lines below zero (a discount) too.
d. Sales tax lines are rows of their own kind and never income or cost. The tax report is not touched, and no text here says what is owed to a tax office.
e. Money without a paper (a journal, bank fees, interest): the other lines of that entry, on its day. Between two own accounts: nothing. If the lines stand on both sides and nobody can say what was for what: "Not sorted", as in the cash flow.
f. What is no cost when paid (fixed assets, loans, owner) has its own kind and stands apart from the profit.
g. Entries without money (depreciation, a correction by hand): rows marked "Written without money"; the ready report shows them on a line of their own, which a company can take off.
h. Income or costs spread over months: counted when paid, on the account the plan names; the monthly entries are then left out, so nothing counts twice. The same question for goods received and not billed yet, price differences and a journal with its reversal: a table in the record gives EVERY way an entry is posted one answer, and a test fails when a new way appears without one.
i. GOODS: a report says which it wants, and the form offers no silent default: "when paid for" (the bill's goods lines count when paid, the cost of what is sold does not) or "when sold or used" (the cost as in the books, the purchase of stock is no cost). Both at once is refused. It is a choice of that report, saved with it; no switch for the company. The text beside it: "Ask your accountant which one your business uses."
j. Deposits of customers and money paid ahead to suppliers stand under their own name until a paper takes them. Whether that already is income is the accountant's: a company sorts that line where it wants.
k. A paper carried in from another system with no lines: its money stands under "Papers from before these books". Never guessed, never left out.
l. Each currency apart, one company in a run. No exchange rule is invented.
m. THE PROOF: profit in the books, less what is not paid yet, plus what was paid for before, and so on = profit when paid. Every step is worked out from its own papers. What is left is never a step: if it is not 0.00 it stands there as "Not explained", with its amount.

FIGURES by hand, as red tests first
- Goods bought 40,000.00 in December, paid in January. A sale of 60,000.00 in December, half paid in December, half in January. When paid for: December 30,000.00 income; January 30,000.00 income and 40,000.00 goods. The proof of both months ends at 0.00 left.
- A bill of 1,050.00 (1,000.00 and 50.00 tax), 525.00 paid: 500.00 and 25.00. Then the rest: 1,000.00 and 50.00 in all.
- Three lines of 33.33, 33.33 and 33.34, paid in three parts of 33.33, 33.33, 33.34, one undone and paid again: each step and the end to the cent.
- One payment for three bills; an invoice of 100.00 with a credit of 20.00 and 80.00 paid: 80.00; an invoice of 100.00, 40.00 paid, 60.00 written off: 40.00 of profit.
- A deposit of 200.00 in March, used in April on an invoice of 500.00, the rest paid in May; a machine for 12,000.00; a loan; a fee; an own transfer; depreciation; a prepaid year; a voided bill; a refund.
- 300 drawn cases against a plain row by row model in the test: every period adds up, and the sum of money rows is the movement of the money accounts.

RIGHTS: exactly those of "Posted lines of the books" and of the papers, customers and jobs that a column names; the general test source-rights-everywhere.test.ts covers both sources. A missing right is said, never a smaller figure. No new role, permission, account or tax rule. A new database function is probably needed, as for 0387: EXECUTE for north_star_module_runtime only, PUBLIC nothing, asking the gate of the statements again inside. LIST each one at the top of the record in one plain sentence: the owner is asked before the batch goes in. A new table is not expected: stop and say why if you need one. Closed in the real sign-in like the other new reports. A company that adds nothing keeps every page, figure and digest.
SPEED: 10,000 payments in a year on 12,000 paper lines: measured, no limit raised.
PROOF OF RULE ZERO: a clicks test builds a report over the source on record types a test invented, with own names and lines.
CONTROLS (one each, no more): another company's money, the split to the cent, goods counted twice, an undone payment on the wrong day, "Not explained" hidden.
Public repository: invented names and numbers only, and no customer or trade is named in code.

NOT YOURS: the tax return, year-end changes, moving today's income statement onto the block, posting anything. An older test is never weakened.
NUMBERS: next free migration and reader on your base, provisional. New PostgreSQL files: scripts/pack-postgres-shards.mjs, then regen-shared.
ORDER: 1. The record docs/execution/packets/CASH-BASIS-1.md (line 3 `Status: BUILDING`, line 4 `CI tier: pull request`), at most 60 lines: the answer to RULE ZERO, what is reused with file and line, how a settlement is found and its day, the table of h, the functions, the questions. Push as 'design(CASH-BASIS-1)' within 45 minutes and go on with what no review can change; an independent read answers in commits 'FOR THE LANE': fetch after every piece. 2. Red tests with the figures. 3. The code in small commits, each pushed. 4. Gates of FIELD-MEANING-1.md and `bash scripts/check-expected-red.sh` before every push of code. 5. 'CODE FINAL' in the commit's first line; the code review; its cures; then 'BUILT CASH-BASIS-1' with "Blocks near this one" and "Test it yourself" in the record.
A question never stops the work: take the careful answer, write it down, go on. Never end your turn while something still runs or an answer is still to come: look again every fifteen minutes.
No PR, no workflow dispatch, never main, never rebase, never force. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

THE DESIGN REVIEW: REVISE at 7c293e97e (28 Dec; git show origin/claude/review-CASH-BASIS-1-design). The base is right (one application = one settlement, the split by running sums, undone by its own day, reports as data): go on with it. ORDERED, all seven points B1 to B7 with their cures; the two functions may be written now. Rulings:
- Rule g is corrected by B3: what is owed or spread by hand without money is outside the profit when paid, with a step in the proof; depreciation and other corrections stay on the line "Written without money". What a paid bill line on an account of costs owed is: its own kind inside the profit, "Costs booked earlier, paid now", never dropped.
- Rule b stays (a finished month never changes): money not matched yet is income or cost of nobody until it is matched, and the ready report shows its line right under the profit and says in words when it is not 0.00: "Match these payments first; money that came in counts when it is matched." A company may sort that line into its income.
- B5: the latest of the days, for undone ones too. Settlements are taken in the order they were recorded.
- B4: both proofs, the second way and the two ties to the balances of the accounts, are tests AND part of the source: a difference is said on the report.
- The goods choice missing in a saved report: the report is idle and says which choice is missing.
- Filed points: do them where they are a few lines, else one line each in the record. Speed is measured: 10,000 payments a year, three years behind them.
Functions for the owner's yes, as reviewed: north_star_internal.ledger_cash_lines and ledger_cash_steps, SECURITY DEFINER, the gate asked inside, EXECUTE to north_star_module_runtime only. No other. The same reader reads the code at CODE FINAL.

NUMBERS (28 Dec, 19:58Z): batch 284 lands before 285 and keeps migration 0394. After the join your migration will be 0403 and your readers one higher. Do not renumber now: whoever joins you into the batch does it by the scripts.
