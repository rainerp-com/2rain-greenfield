# TOGETHER-1: several companies as one

Status: BUILT (slices 1 and 2, with the read of slice 1 and the five corrections of slice 2; gates green in the lane; the full run rides the orchestrator's batch)
CI tier: pull request
Branch `packet/TOGETHER-1` from b4d5630f7b. Critical: money and company separation. Slice 1 is the brief's 1 to 4, slice 2 its 5. Invented names and amounts only.

## For the owner's list: rights, functions, tables
**Slice 1: nothing new.** It asks what is there: `platform.ledger_companies_together` (0380), `intercompany_bill_between` and `_pairs` (0385), `ledger_source_lines` (0387).
**Slice 2: one function that only reads,** provisional 0408 (the brief's 0434: numbers must follow each other on this base; the join renumbers). No table, role, permission or posting rule; everything stays closed. A second migration, 0409, only **closes**: a billing button with a customer on each line is told by a name of its own (`eachCustomer`) and waits for a ruling in the real sign-in, in the program (`staff-review-kinds.ts`) and in the database.
| Function | Login | What it asks inside | In one sentence |
|---|---|---|---|
| `platform.ledger_together_goods` | `north_star_runtime`, as 0380 | the statements of EVERY company named (0380's gate), then both papers of each pair (`intercompany_pair_may`), then in each company the right to what goods cost (`stock_cost_right`) | It gives the program the papers two own companies made for each other and how the goods in them moved, so that what one earned from the other is not counted; a person who lacks one of these rights gets nothing of it |

## Where this stands
The reads are `reviews/TOGETHER-1-design.md` and `reviews/TOGETHER-1-code-1.md` (branches `claude/review-TOGETHER-1-design`, `-code-1`).
- **The read of slice 1, cured:** M1 a bill made again is one bill, and the whole difference has a row where the papers do not add up to it; M2 both amounts are said, in each month; M3 a line of 0.00 stops only itself. Shoulds 1, 3 to 10, 12 to 14 done. 2: tested with a new bill; no lock was added, the key of a line in the database holds it. 11: the two periods of a comparison are two moments, and so are the papers, which leave the figures only where they equal the books.
- **Should 15:** another tenant, only own records and a hidden field are tested, with controls; "two currencies" has the control `ir1-one-currency`. **Still without a test:** the set-up through the assistant, a comparison period, credits and part payments and an earlier year in the source, a share in a split, a void that frees its lines.
- **Green on PostgreSQL:** `together-goods` 10 cases through the app's own actions on an order type made up in Customize (ordered, received, taken out, billed, added to stock, half sold on, half sold back); `-papers` 6, `-reports` 9, `-split` 9; `companies-together` and `-rights`, `own-company-bills` 4 files, `source-rights-everywhere`, `docgen-bill`, `builder-line-billing`, `pairs-fix`, `staff-open-kinds`, `stage-bills-sections`, `many-makers`, five that read open accounts. `check:schema` passes.
- **Unit:** `goods-between` 35: the plan's figures, must 5, the five corrections. Types, lint, the unit files that name a changed module; architecture but for what needs Docker or a user that is not root. The whole unit suite was green on slice 1.
- **Controls, red and restored on the last code:** ten `t1-`, eight `t2-`; `ir1-fee-taken-out` and the other older ones before the cures.
- **Controls of others:** 22 that open a closed part now name 0409, where that function stands; not run again, their text and their tests are the same.
- **Not run:** the whole unit suite after slice 1, a browser, the full run. A third own company, moved on at cost, made into something else, sent back and earlier times are proved on the arithmetic, not through the app.
- **For the joiner:** the read's list holds: `DOCGEN_LINE_CUSTOMER_SURFACE_READER` above the highest number, `seenInEach` and `limited`, `askIn` in every `SourceRun`, `taken.stocked` inside `pressed.one`, 0409 stated again with every lane's rows.

**A company adds this by** making a list of its own (account number, shared line) and a report in Customize that reads "Several companies as one" and names that list; **sees then** one income statement and one balance sheet of its companies, what was taken out and what could not be; **and without it** no screen, list or question says anything of it.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The report block over a source of `engine-sources.ts`, an own record type for the shared lines, and the button that makes a bill of a record's lines. Yes, all in Customize, on record types no code names. No page, no new block, no new kind of change.

## 1. The sources (`companies: 'several'`, provider `northstar.together`)
| Source | One row | Time |
|---|---|---|
| Several companies as one | what one account of one company holds, or a difference between two | period; the balance sheet stands at its last day |
| Posted lines of several companies | one posted line, with company, shared line, day and entry number | period |
| What does not match between the companies | two companies, what each says, the difference, why, the two papers | period, at its last day |

- **Columns of the first:** statement, group (in the order of a statement), shared line, company, account number, account, what it is, currency, and three amounts that add up: **In the companies**, **Taken out between them**, **Together**. Income and assets stand above zero, costs, debts and equity below: the income statement ends at the result, the balance sheet at 0.00. That 0.00 is the proof that it balances. **What it is:** own books / differs between two companies. A third answer, "difference from other currencies", is kept for CURRENCY-1 in ONE place, `currencyDifference()`; it gives no row today.
- **Way down:** the second source, a report beside the first: the same shared line and company, then each entry by its number. The compared period is the block's own. **Ready-made reports** (data, as in `ready-source-reports.ts`): income statement together, balance sheet together, entries behind them, what does not match. A company opens and changes them. **Widened for every source:** `companies: 'several'` was declared and read by nobody. The block now asks every right of the source in EACH company and gives the engine only the companies that passed. A column a person may not see in one of them is kept in all.

## 2. The shared lines
- A list of the company's own: any own record type, one per company, no stages, with a **required** text field for the account number and a **required** text or choice field for the line. Forms, rows from a file and the assistant fill it as any list. The report says once which list it uses, by the choice CASH-BASIS-1 made (`chooses`): "Accounts stand on the lines of: Account lines (Account, Line)". No default; a report without it says so in words. Two reports may use two lists: two ways to group.
- **An account without a line is named:** "No shared line: 6100 Rent of the shop", a line of its own under its group, with its amount. One that stands on two lines counts as without a line and both are said. One shared line keeps income and costs apart: the group follows the kind of the account, never the name of the line.

## 3. Who is in it, and who sees it
- **A company is in it when its list holds a row.** That list is read only where this person passed every right: the statements, the entries, and the whole list with both its fields. Of any other company nothing is looked up, not even whether it has rows. **"Not everything is shown to you" goes by the rights alone:** it stands whenever the tenant has a live company in which this person lacks one of them, in the list or not, or sees only a part of its list. The page is the same to the letter whether that company has rows or none. No name, number or amount.
- A company this person may read, with books and without a row, is named: "Not in it, because none of its accounts stands on a shared line: X." Fewer than two left: refused in words. **A company of somebody else can never be put in:** companies come from the rows of this tenant, never from a request, and the database refuses any other.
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
| income and cost that do not go out | the paper, both amounts, and why (section 6) |
| an issued invoice from which no bill stands | its number and amount |

## 5. One bill over several companies
Blocks make it for one other company per bill today (`declareDocumentGeneration`, target `bill`, customer from a link of the bill). For B **and** C it cannot. Widened, for every record with lines: **the customer may come from a link on the billed LINE.** One press reads the lines, leaves out those without a customer, and makes one DRAFT invoice for each customer. All of them or none, in one transaction.
- Then the ways that are there: a person issues each invoice (its own yes), "Make the bill at the other company" (0385) makes the draft there, a person issues that. Nothing is posted by the split. **Once:** the supply key per line and its consume-once stand as they are; a line billed to B is not billed again when its link is changed to C. A voided invoice frees its lines, as today.
- **A share of a line:** the percentage typed at the press, as today; the rest of that line stays with the same customer. A line for B and C is entered as two lines. Said on the form. **Tax:** untouched. A taxed invoice, or a registration in either company, is refused by 0383 and 0385, in their words.
- The paying company keeps the whole cost and has the invoices as income; slice 2 takes both out. Whether such income should lower the cost instead is the accountant's question.

## 6. Slice 2: income, costs and goods between the companies
`goods-between.ts` works it out in whole cents; 0408 only gives the facts, in the same snapshot as the statements.
**What ties goods to papers.** Selling side: a bill of what was taken names the slip line of each of its lines. Buying side: a bill made by 0385 **cannot clear an arrival** (it may only copy links that all companies share), so the one stored tie is "Add cost to stock" from that bill: goods arrive at 0.00, the bill is their cost. Without such a tie: named, never guessed.
1. **Income and cost of linked papers** go out together, whole or not at all. Is a half outside the time shown, both stay and it is said.
2. **The gain** is what the bill put into the buyer's stock less what the goods cost the seller. It stands in the stock of that item and moves by the moving average of the books; the last piece takes the last cents.
3. **It travels.** A movement whose other side is a cost lowers that cost. A sale to an own company, or a move at cost, takes its part along: goods from a third own company, or sold back, count at what the first one paid. Each company's book runs in its own order; a circle that no order explains is named.
4. **What cannot follow the goods** (made into something else, onto an account that is no cost), and a bill booked there to something that is neither a cost nor goods in stock, is a line in the result, "Gain between own companies that could not be taken out". Sales are out all the same.
5. **Sent back** on both sides alike: out as well, on its own days: the credit, and the cost that came home; the goods leave the buyer with the gain of their own arrival. What the buyer was credited is tied to no paper (0385 links no credits) and stays as booked: said. On one side only, or a credit without goods: the sale is out, what came back is not, and it is named.
6. **Earlier times:** stock is lowered by the gain still in it on the last day; a time's cost changes only by what left in it; equity has the line "Gain between own companies still in the goods", also when invoice and bill lie in two times, so the balance sheet ends at 0.00. A cost added after a part was sold is split as the books split it.
7. **An own company this person may not read** is neither taken out nor told. **Too much to be read in time:** the statement stays, and says that nothing between them is out.
**Left out, and named where it can be known:** goods sent and not billed yet (a slip names no own company); an invoice typed by hand or billed by the whole line (no slip line); a cost added to the seller's goods after they were sold; equipment sold between them.

## 7. Once-only, two at once, undo, a changed design
- The reports write nothing. The books and the goods are read in one snapshot; the papers are read right after, and are taken out only where they agree with the books (0380's rule), so a posting in between is said, not counted. The split locks each supply key as one bill does; two presses at once: the second reads that it is billed. The list or one of its fields is taken out of the design: the report says that its list is gone and shows nothing. Removing the report leaves list and rows.

## 8. Costs and limits
2 to 50 companies, 500 lines a statement, the block's own time: above it a refusal in words, never a part. INTERCO-REPORT-1 measured 3 companies with 50,000 entries each as refused through the 2-second limit; no limit is raised here. Three with 10,000 each and a comparison: 1.5 s; 2,000 pairs of papers with 15,000 movements of their goods: 1.7 s more. The rights are asked once for each company of the tenant.
**Left out:** minority shares, ownership in percent, converting currencies, entries made only for the combined statement.

## 9. Test it yourself
In Customize: a list of your own with a required account number and a required line; the ready reports "together" that name it. Buy goods for 600.00 in one company, take them out for an order of the other at 1,000.00, bill what was taken, make the bill there, receive the goods there at 0.00, issue the bill and press "Add cost to stock". The combined income statement shows sales of 0.00, the balance sheet stock of 600.00 and 0.00 at its end. Sell half for 650.00: sales 650.00, cost 300.00, stock 300.00.
