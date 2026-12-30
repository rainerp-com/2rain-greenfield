# TOGETHER-1: several companies as one

Status: BUILDING (paused by a note on 30 December 2026; slice 1 is built, its last gates are not run; slice 2 is not begun)
CI tier: pull request
Branch `packet/TOGETHER-1` from b4d5630f7b. Critical: money and company separation. Slice 1 is the brief's 1 to 4, slice 2 its 5. Invented names and amounts only.

## Paused: for whoever takes over
The design review is `reviews/TOGETHER-1-design.md` on `claude/review-TOGETHER-1-design`. Where it differs from the text below, it wins: sections 3, 4 and 6 are **not rewritten** yet.
- **Built, musts 1 to 4:** `together-sources.ts`, `together-source-read.ts`, `whole-list-rows.ts`, `seenInEach` in `source-report-run.ts`, four ready-made reports; the split in `docgen-bill.ts` (`pressForEach`) with `own-company-stop.ts` and surface reader 293. No migration, grant or right.
- **Green on PostgreSQL:** `together-reports` 7 cases, `-papers` 4, `-split` 6, and 18 older files (billing, shares, reports on sources, own bills, moves, `companies-together`, `when-paid-real`). Unit: `together-sources` 5. The split ran before its last small edit to `everyRow` and once after it.
- **Speed:** 3 companies with 10,000 entries each, with a comparison: 1.5 s; the entries behind it 0.5 s. No limit raised.
- **Controls:** red and restored: `b282-unread-is-not-nothing`, `b282-linked-papers-taken-out`, `ir1-owed-taken-out`. **Stopped before a result:** `ir1-fee-taken-out` and all six `t1-`. In `t1-each-customer-its-own-lines` and `t1-tax-refused-before-a-draft` the expected text is still a placeholder (`x`): put the real message in.
- **Not run:** types and lint after the last commits (green before them); the whole unit, compiler, integration and architecture suites; `many-makers`, `ready-lines`, `stage-bills-*` but `-sections`; a browser. `scripts/check-records.sh` fails here on a commit this clone lacks. `matrix lock and legacy-process waits` was red here; nothing of this lane touches it.
- **Red once, changed since, not run again:** `record-names` (`grouped-report.ts` is admitted now) and `source-report-choice` (one answer is a choice now).
- **Known limits:** the assistant can name a list only once it stands in the design (the choice's ID is made of its fields). Changing the set-up and taking it off through the assistant has no test of its own.
- **Next:** (1) rewrite sections 3, 4 and 6 by the review; (2) the controls and gates above, then `CODE FINAL TOGETHER-1 SLICE 1`; (3) slice 2 with must 5, one reading function, provisional 0434, on the owner's list first. What ties goods to papers: `open_item_supplied_lines.quantity_line_id` to the movement in the selling company, `bill_clearing_settlements` in the buying one.

**A company adds this by** making a list of its own (account number, shared line) and a report in Customize that reads "Several companies as one" and names that list; **sees then** one income statement and one balance sheet of its companies, what was taken out and what could not be; **and without it** no screen, list or question says anything of it.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The report block over a source of `engine-sources.ts`, an own record type for the shared lines, and the button that makes a bill of a record's lines. Yes, all in Customize, on record types no code names. No page, no new block, no new kind of change.

## For the owner's list: rights, functions, tables
**None new in slice 1**: no table, SQL function, grant, login, role, permission or migration (0434 is not used). The engine asks what is there: `platform.ledger_companies_together` (0380), `intercompany_bill_between` and `_pairs` (0385), `ledger_source_lines` (0387). Slice 2 needs one function that only reads; its row stands under slice 2.

## 1. The sources (`companies: 'several'`, provider `northstar.together`)
| Source | One row | Time |
|---|---|---|
| Several companies as one | what one account of one company holds, or a difference between two | period; the balance sheet stands at its last day |
| Posted lines of several companies | one posted line, with company, shared line, day and entry number | period |
| What does not match between the companies | two companies, what each says, the difference, why, the two papers | period, at its last day |

- **Columns of the first:** statement, group (in the order of a statement), shared line, company, account number, account, what it is, currency, and three amounts that add up: **In the companies**, **Taken out between them**, **Together**. Income and assets stand above zero, costs, debts and equity below: the income statement ends at the result, the balance sheet at 0.00. That 0.00 is the proof that it balances.
- **What it is:** own books / differs between two companies. A third answer, "difference from other currencies", is kept for CURRENCY-1 in ONE place, `currencyDifference()`; it gives no row today.
- **Way down:** the second source, a report beside the first: the same shared line and company, then each entry by its number. The compared period is the block's own.
- **Ready-made reports** (data, as in `ready-source-reports.ts`): income statement together, balance sheet together, entries behind them, what does not match. A company opens and changes them.
- **Widened for every source:** `companies: 'several'` was declared and read by nobody. The block now asks every right of the source in EACH company and gives the engine only the companies that passed. A column a person may not see in one of them is kept in all.

## 2. The shared lines
- A list of the company's own: any own record type, one per company, no stages, with a **required** text field for the account number and a **required** text or choice field for the line. Forms, rows from a file and the assistant fill it as any list.
- The report says once which list it uses, by the choice CASH-BASIS-1 made (`chooses`): "Accounts stand on the lines of: Account lines (Account, Line)". No default; a report without it says so in words. Two reports may use two lists: two ways to group.
- **An account without a line is named:** "No shared line: 6100 Rent of the shop", a line of its own under its group, with its amount. One that stands on two lines counts as without a line and both are said. A line that names no account of the books is said too.
- One shared line keeps income and costs apart: the group follows the kind of the account, never the name of the line.

## 3. Who is in it, and who sees it
- **A company is in it when its list holds a row.** That list is read only where this person passed every right: the statements, the entries, and the whole list with both its fields. Of any other company nothing is looked up, not even whether it has rows.
- **"Not everything is shown to you" goes by the rights alone:** it stands whenever the tenant has a live company in which this person lacks one of them, in the list or not, or sees only a part of its list. The page is the same to the letter whether that company has rows or none. No name, number or amount.
- A company this person may read, with books and without a row, is named: "Not in it, because none of its accounts stands on a shared line: X."
- Fewer than two left: refused in words. **A company of somebody else can never be put in:** companies come from the rows of this tenant, never from a request, and the database refuses any other.
- **Two currencies: refused before any figure,** with each readable company and its currencies. Nothing is converted.

## 4. What cannot be taken out
Each stays in the figures and is a row of the third source. **The engine says it as a sentence with every read**, whatever the report filters, sorts or shows: an account without a line, a company not in it, and through when each company's books are closed too.
| Case | What is said |
|---|---|
| the pair's accounts differ | North says South owes it 512.50, South says 500.00: 12.50 differs; a line of its own in the balance sheet |
| an invoice and its linked bill are not open for the same | both numbers, both amounts, the difference; the smaller one is taken out |
| a linked bill that is a draft | the invoice number, its amount, "no linked bill that is booked" |
| papers and books disagree, or stand on several accounts | the amounts, and why nothing was taken out |
| papers this person may not read whole | "could not be read", never 0.00 |
| two companies that set no accounts for each other | said once for the pair |
| what one billed the other in the time shown | slice 1: "North billed South 1,000.00 …. This income, its cost and any gain still in the goods are not taken out" |
| an invoice from which no bill was made | slice 1: one standing sentence that these are not known here |

## 5. One bill over several companies
Blocks make it for one other company per bill today (`declareDocumentGeneration`, target `bill`, customer from a link of the bill). For B **and** C it cannot. Widened, for every record with lines: **the customer may come from a link on the billed LINE.** One press reads the lines, leaves out those without a customer, and makes one DRAFT invoice for each customer. All of them or none, in one transaction.
- Then the ways that are there: a person issues each invoice (its own yes), "Make the bill at the other company" (0385) makes the draft there, a person issues that. Nothing is posted by the split.
- **Once:** the supply key per line and its consume-once stand as they are; a line billed to B is not billed again when its link is changed to C. A voided invoice frees its lines, as today.
- **A share of a line:** the percentage typed at the press, as today; the rest of that line stays with the same customer. A line for B and C is entered as two lines. Said on the form.
- **Tax:** untouched. A taxed invoice, or a registration in either company, is refused by 0383 and 0385, in their words.
- The paying company keeps the whole cost and has the invoices as income; slice 2 takes both out. Whether such income should lower the cost instead is the accountant's question.

## 6. Slice 2: income, costs and goods between the companies (design, by must 5)
**What is there to tie goods to papers.** Selling side: a bill of what was taken holds the slip line of each of its lines. Buying side: a bill made by 0385 cannot clear an arrival (its lines may only copy links shared by all companies), so the one stored tie is **"Add cost to stock" from that bill**. No such tie on one of the sides: named, not guessed.
1. **Income and cost of linked papers** go out together, by the day of each, when both are booked by the last day. Is one of the two outside the time shown, both stay and it is said.
2. **Goods.** The gain is what the bill put into the buyer's stock less what the goods cost the seller. It stands in that item's stock and moves by the moving average the books use; the last piece takes the last cents.
3. **It travels.** A movement whose other side is a cost lowers that cost. One that is itself a sale to an own company takes its part along, so goods had from a third own company or sold back count at what the first one paid.
4. **What cannot follow the goods** (made into something else, moved to an account that is no cost) has a line of its own in the result: "Gain between own companies that could not be taken out". Sales are taken out all the same, the stock is too high by that amount and is said to be.
5. **Returns.** Returned on both sides for the same quantity: that part of the sale is not taken out on either side, because its halves cancel, and it is named. On one side only: nothing of that line is taken out, and it is named.
6. **Earlier periods.** Stock is lowered by the gain still in it on the last day; a period's cost changes only by what left in it; the rest is a line in equity, "Gain between own companies still in the goods".
7. **An own company this person may not read** gets neither taken out nor told: only the sentence of section 3.
One function that only reads, provisional 0434; its row stands above for the owner.

## 7. Once-only, two at once, undo, a changed design
- The reports write nothing. One report is one statement of the database for the books; the papers are read right after, and are taken out only where they agree with the books (0380's rule), so a posting in between is said, not counted.
- The split locks each supply key as one bill does; two presses at once: the second reads that it is billed.
- The list or one of its fields is taken out of the design: the report says that its list is gone and shows nothing. Removing the report leaves list and rows.

## 8. Costs and limits
2 to 50 companies, 500 lines a statement, the block's own time: above it a refusal in words, never a part. INTERCO-REPORT-1 measured 3 companies with 50,000 entries each as refused through the 2-second limit; no limit is raised here. The rights are asked once for each company of the tenant.
**Left out:** minority shares, ownership in percent, converting currencies, entries made only for the combined statement.

## 9. Tests, on made-up types (Berth, Harbour), and controls
Different accounts and trade between two companies: one income statement and one balance sheet that ends at 0.00; 12.50 named; an account without a line named; two of three read, the third neither named nor counted; a company of another tenant refused; two currencies refused; a company that did not add it sees nothing; changed and taken off again, by hand and through the assistant; the split over B and C, pressed twice, and at once by two.
Controls (money, separation, once-only): right asked in every company · third company not told · difference not hidden · account without a line not dropped · two currencies refused · line billed once · one draft per customer.
