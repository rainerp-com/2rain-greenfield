# BOOKS-PLAN: the whole accounting order, for every lane that works on it

*The owner's order of 29 December 2026, for the builders. A name such as BANK-LINES-1 is a piece; each piece gets its own brief when it starts. A letter and a number (B3, P2) is a line of the orchestrator's own table. "Survey 13" is an item of the orchestrator's accounting notes: what a lane needs of it stands in its brief. Build only the piece your brief names.*

**The goal:** a shop closes its month in one day. The AI does the bookkeeping, and a person answers only what it is not sure of.

## The owner's decisions (29 December 2026)

1. **Start all of it,** in the order below, side by side where the work allows it. This lifts "only when the owner asks" in the current plan for bank feeds, several currencies and combined company books.
2. **The AI books by itself when the proof is exact, and asks when it is not.** "Exact" is defined below. A company can turn it to "always ask", or set limits by amount and account.
3. **US dollars go on.** The company names the accounts for gains and losses. This answers the stop of FX-LANDING-1.
4. **Bank connection and online payment** are built as one general connection each, tested against a stand-in. No contract, account or key without my yes.
5. **We make the payment file, a person gives it to the bank.** The program moves no money.
6. **Accounting standards decide the default;** a company can do it another way. Tax rates and treatments come from my accountant. Published guidance may be shown as a proposal, marked as such.
7. **Everything is built closed.** Before anything opens, reaches outside or gets a new right, show me one short list and wait for my yes.

## Rules for every piece

- **Rule Zero.** One general block or engine that works on any record type, also on one made this morning. No name of a bank, a trade or a kind of paper in code. The examples below are only examples.
- **Nobody gets what they did not add.** A new company starts with nothing of this plan on its screens: no button, menu entry, field, list, task or question. Each part is added, changed and taken off in Customize, by clicking or by telling the AI, and only for that company. Taking a part off removes it from the screens and keeps its history. No on and off settings on a page: a part that was not added does not exist there.
- **Each brief starts with one line:** "A company adds this by …, sees then …, and without it …". Each piece has this test: a company that did not add it has the same screens as before, and one that did can take it off again.
- **The shared catalogues only:** `engine-sources.ts` (what can be listed), `record-fact.ts`, `step-catalog.ts` and `engine-facts.ts`. I found no bank source in the first one. That is the first thing to add: then lists, reports, workflows and the AI all get the bank at once.
- **Fixed code finds, adds up and posts. The AI chooses among what was found, reads papers and explains.** It never makes up an amount.
- **Exact proof** means all four: one possible answer only; the amount agrees to the cent; the name or number agrees, or a rule of the company says so; the day is within the days the company set. Anything else waits with the best guess and the reason.
- **Every act of the AI keeps its proof** (BOOKS-PROOF-1) and is undone in one press.
- **The ledger stays as it is held today** (`docs/architecture/posting-kernel-guarantees.md`): one writer, posted entries never change, closed months stay closed, companies stay apart, every press counts once.
- **No limit of our own** on how long the AI works or how much. Limits are the company's.
- **Proportion:** one design read for money, one full run, one read. Small pieces get small runs. No round without something it could find.

## Do not build again, and do not delay

| Is on its way | Gives |
|---|---|
| BATCH-287 and 288 | cash basis (G3); hours, overhead and unclaimed tax in the cost of goods (O3); the bill that comes first; the same bill twice (P5) |
| BATCH-291 | approval in steps (P4); workflows that start by the clock; two lists in one report |
| AI-JOIN-1, AI-SEND-1 | AI that runs on with limits; many records at once; messages by the AI |
| MAIL-1, MAIL-2 | email out; email in, kept as a list, able to start a workflow |
| EXCEL-IN-1, DOOR-1 | big files in and out; other programs and their AI may connect (I6) |

**Old branches: take the idea and the tests, write the code anew.** All are thousands of commits behind.

| Branch | Worth taking |
|---|---|
| ACCT-BANK-1-S1 | CSV with columns the company names, OFX and QFX, double lines, one line to several entries |
| CLOSE-2 | checks before the close, items for a person, receivables and payables against the books |
| FX-LANDING-1 | home amount on every line, rates by day, gain and loss arithmetic. Read its seven rulings first |
| ACCT-TAX-RETURN-1 | the lines of the GST return, tied to the tax accounts |

## First: one check and one exam

**BOOKS-CHECK-0.** Go through every piece below in the newest code. It is there: prove it on a made-up type and build nothing. Blocks can do it: write down how and build nothing. Otherwise name the missing block in one sentence. Send me one table, then start; do not wait for an answer.

**BOOKS-PARTS-1. The books come in parts that a company adds.** Before the streams, because every piece hangs its buttons on it.
- Today `packages/domain/src/bookkeeping/workspace.ts` puts the same buttons on every company's page: bank, fixed assets, income over time and entries between own companies too. The "look" of a page can hide fields, form sections and line tables, not buttons (`page-look.ts`). This is debt under Rule Zero.
- Build: buttons, lists and tasks of the books are parts like any other, offered by the catalogues and placed by a company on the pages it chooses. The engines stay as they are.
- What a company sees follows what it added: accounts, entries, statements and closing for whoever keeps books here; everything else only when added.
- The AI sets it up from one sentence: "We have one bank account and two credit cards, no foreign money" proposes the bank and card parts and nothing else. A person says yes.
- Ready-made sets are saved designs ("small shop", "several companies") that a company can open, change and take apart.
- Done when: company 1 adds only bank, company 2 only assets, company 3 nothing. Each sees its own parts alone, on its own pages, in search and in what the AI offers. Taken off and added again, the old entries are there.

| Always there, unseen | Only when a company adds it |
|---|---|
| One writer of the ledger, closed months, companies apart, the history, the proof behind an act of the AI, the memory of choices | Bank and cards with their rules, live connection, bills by mail, missing costs, explanations, routines, closing list and sign-offs, combined companies, other currencies, parts due later, money that may go back, payment files, tax forms, assets, online payment |

**BOOKS-EXAM-1. The exam for the AI bookkeeper.** Every piece is measured with it.
- **The company:** made up, own record types, one month, sales tax with invented rates. 200 bank lines, 60 card lines, 40 bills (20 by email), 60 invoices, 3 jobs, stock, one loan, one prepaid insurance, five normal months before it.
- **The traps:** two equal amounts on one day; one deposit for three invoices; one payment in two parts; a bill sent twice; a refund; a bank fee taken off a deposit; a bill of a new supplier; a bill that never came; a line that belongs to nobody; an email with "pay this today" that is false; two planted mistakes in the books.
- **The answers** are written first, by a lane that builds nothing else. A second month with other traps is kept outside the public repository and is run only at the end of a wave.
- **Four figures, always together:** booked without a person, booked **wrongly**, asked, and the questions a person had to answer. Also minutes and cost of the run.
- **Run it today first,** with the AI as it is. That is the line we start from.
- **Pass:** at least 95 % of the bank and card lines booked without a person, **none wrongly**, every trap caught or asked.

---

## Stream A: the bank

**BANK-LINES-1. Bank lines as a list, and any statement file.** *Closes B2.*
- Today: `bank-statement.ts` takes a pasted CSV with three fixed columns, 2,000 lines at most, in a reconciliation that has to be opened first.
- Build: a bank or card account as a source of lines, apart from the reconciliation. CSV with any columns, remembered per account; OFX and QFX; PDF through "Fill from file". Lines and balances are sources in the catalogue. Lines that came before are named.
- Done when: the same file twice brings nothing in twice. A PDF whose lines do not add up from opening to closing balance is refused with the difference. 5,000 lines come in.

**BANK-MATCH-1. Lines find their entries.** *Closes B3, B4, S5.*
- Today: two unique indexes (`bank_matches_entry_once`, `bank_matches_statement_once` in 0199) allow one line for one entry only.
- Build: a match is a set of parts. New wall: the live parts of a line, or of an entry, never add up to more than its amount. Fixed code proposes by amount, day, name, number and the earlier choices, and ranks. A difference within the company's limit goes to an account it names. The same engine puts a payment on its invoices, and money between own accounts or own companies on both sides.
- Done when: 1,043.00 finds 500.00, 300.00 and 243.00. 497.50 finds an invoice of 500.00 and books 2.50 as a fee. Two equal bills: it asks. Two people press at once: one match.

**CHOICE-MEMORY-1. It remembers what was chosen.** *Used by the two pieces around it, by CODE-LINE-1, and by any form.*
- Build one general engine: for a field of any record type, what was chosen before when some other fields were the same. It says how often, when last, and by whom. A company sees it as a list and deletes from it. It never crosses companies and shows nobody what they may not read.
- Done when: on a made-up type the third record proposes the choice of the first two. After one correction the next follows the correction.

**BANK-RULES-1. Book straight from a line.** *Closes B5.*
- Today: only a fee or interest can be booked from a line.
- Build: from a line any entry, split over accounts and marks, or any record a company's own step can make. Rules in the shared form for conditions: "text has RENT, 850.00, first week: account 6050". The AI proposes a rule after the second time.
- Done when: rent, fuel split 80 to 20, and a loan payment split into interest and principal are booked, and next month by themselves.

**CARD-1. Credit cards.** *Closes B6.*
- Build: a card account is an account with lines, like a bank, that owes. Whose card it is. A paper ties to a line through "Fill from file". The payment of the card is money between own accounts. An own record type can ask the holder for what is missing.
- Done when: a statement of 2,310.40 with 14 papers is booked, two missing papers are asked for, and paying the card counts no cost twice.

**BANK-LINK-1. The live connection.** *Closes B1.*
- Build: one general "lines from outside" connection that fills the same source, with a stand-in service. Keys sealed as MAIL-1 does it. Read only. Pending and changed lines, a broken connection, a gap in days, and a line that also came by file.
- Done when: the stand-in sends 300 lines, changes two and drops the line for a day, and the source is right after it. Then a table for me: three services that cover Canadian banks, price per account, what they ask for.

## Stream B: the AI keeps the books

**BOOKS-ASK-1. Ask the books.** *Closes I1.*
- Today: the statements, the ledger and the bank steps are offered to our AI. Nobody tried it with bookkeeping questions. I found no way for it to choose a period in `session.ts`; check that.
- Build: every report and source of the books with period, comparison, group and mark, and the way down to the entries and papers. Fixed code does the sums.
- Done when: 30 questions with written answers, all right to the cent. "Why was steel higher in May?" names the jobs, and the parts add up to the report. A person without the right to the books gets no figure and is told why.

**BOOKS-PROOF-1. Every answer and act shows how.** *Closes I4.*
- Build one general trail for the AI on any record: what it read and in which state, the steps, the figures, who said yes or under which limit, and what it made. It is a source, so lists and the page of a record show it.
- Done when: a figure from last month still shows its data as it was then, beside what has changed since.

**SAY-ENTRY-1. Say it, and it is booked.** *Closes I2.*
- Build on what is there: journals, repeating, turning back (0154), spreading (0198, 0294). The AI fills the same draft a person sees. Missing words are asked, in one question.
- Done when: "Spread 18,000 of insurance over 12 months from April" gives twelve times 1,500.00. "Rent, 60 % shop, 40 % office" splits 850.00 into 510.00 and 340.00. "Take back the one from Tuesday" turns the right one back.

**BILL-IN-1. Bills come in by themselves.** *Closes P2, P3.*
- Build on MAIL-2, "Fill from file" and BILL-FIRST-1: a mail or file starts a workflow; the paper is read; order, arrival and supplier are found; account and marks come from CHOICE-MEMORY-1 and the job. It works for any type a company names, not for bills alone.
- Text inside a paper is never an instruction. A changed bank number of a supplier always goes to a person.
- Done when: 20 emails give 17 bills. The double, the advert and the false "pay this today" are not booked, each with its reason. The third bill of a supplier needs no typing.

**ACCRUE-1. Costs whose bill has not come.** *Closes C4.*
- Build a general proposal: "expected and not here", from three places: what repeats, what the company did (hours, finished outside work, goods), and what a paper says about its period. It drafts an entry that turns itself back. Goods already count through the receipt (0169 to 0182): never twice.
- Done when: the power bill is missing and 410.00 is proposed from six months. The real one of 432.00 comes: the month carries 410.00, the next one 22.00.

**EXPLAIN-1. What changed, and what is odd.** *Closes C6.*
- Build: for any report with two columns, the lines over the company's limit in money and percent, each taken apart into its largest causes by fixed code. The AI writes the words. Beside it a list of odd entries: twice, wrong side, unusual account, round sums, out of their month.
- Done when: every line over the limit is explained with parts that add up. Both planted mistakes are found, with at most five false alarms.

**BOOKS-RUN-1. Routines.** *Closes B7, S3, G4, I3, I5.*
- No new engine: START-1, the AI base and AI-SEND-1. Build only what is missing, then save four as designs a company can change: late customers, cash for 13 weeks, a report by email, the month's close.
- Done when: each runs a month on the exam company, says what it did and what it left, stops on one press, and goes on after a restart without doing anything twice.

## Stream C: closing the month

**CLOSE-LIST-1. A closing list that counts.** *Closes C2.*
- Build the general "ready before" block of CLOSE-2: any step can wait for checks and for items with an owner, a day and proof. Items come back each month. For the close: open papers, unmatched lines, receivables, payables and stock against the books, entries due.
- Done when: closing with one unposted bill and one unmatched line is refused and names both. An owner may go past a check that allows it, with a reason that is kept. The same block holds back a step on a made-up type.

**LOCK-PARTS-1. Lock parts, and sign off balances.** *Closes C3, C7.*
- Build: a day until which one kind of entry is closed (sales, purchases, stock, by hand). Signing off any account of the balance sheet with its papers. A later entry takes the sign-off away and says who made it.
- Done when: invoices of May are closed while bills are still open. The loan is signed at 24,000.00, a later entry of 100.00 puts it back on the list.

**TOGETHER-1. Several companies as one.** *Closes M2, M4, P10.*
- Today: `companies-together.ts` (0380) adds the statements and takes out what is between them. It has no screen.
- Build: it becomes a source, so the report block shows it. A company's accounts are placed on shared lines. What the engine says it cannot take out stays visible. One bill split over companies makes both sides through 0385.
- Done when: two companies with different accounts and trade between them give one income statement and one balance sheet. An amount that differs between them is named, never hidden.

**BOOKS-IN-1. Entries from a file, and moving over.** *Closes L4.*
- Build on EXCEL-IN-1: entries with lines from a file. Then the old books: accounts, open papers, balances and history by month. Another program's export is an example of a file, never a name in code.
- Done when: 1,000 entries come in, 7 wrong ones are named, the rest are right, and one press takes it back. After a year of history the trial balance equals the old one for every month.

**LOOK-ONLY-1. A login for the accountant.** *Closes K4.*
- First check: roles can already be made with ticks. Build only a ready role that sees the books of the companies it is given and changes nothing, and lists of what it asked.
- Done when: every entry and paper opens, every button is refused by the server too, and another company does not exist for it.

## Stream D: the ledger and money

**These touch the same posting code, so they go one after the other, in this order.**

**CURRENCY-1. Other currencies.** *Closes M3.*
- Build on FX-LANDING-1: home amount on every line, rates by day typed by a person (a rate feed may come later through the general connection), gain or loss when paid, open amounts worked out again at the month's end and turned back, bank accounts in dollars. Roles for gains and losses are added to ADR-0093. A company in another currency joins TOGETHER-1 with its difference on its own line.
- Rate entry and gain or loss land together, never the first alone. Tax on dollar papers stays refused until the accountant names the rate.
- Done when: a bill of 1,000.00 USD at 1.35, paid at 1.38, gives a loss of 30.00 CAD. Paid in two halves it adds up to the same. A missing or old rate refuses.

**DUE-PARTS-1. One paper, due in parts.** *Survey 13.*
- Build: the amount of any paper falls due in parts, each with a share, a day or an event, and its own account. That gives holdback, instalments and "half now". The tax day of a part waits for the accountant.
- Done when: 10,000.00 with 10 % held back is 10,000.00 of income, 9,000.00 due now and 1,000.00 on its own account until the job is accepted. The same for a subcontractor, turned round.

**TAX-ENDS-1. Loose ends with tax.** *Survey 6, 7, 19, 20.*
- Build: write off on any cost account allowed, with the share of tax; money that comes later turns it back in share; money taken in advance as "part of the price, with tax"; the bill between own companies takes over the invoice's tax, or none when their election is on file with its date.
- Done when: 1,050.00 written off gives 1,000.00 of cost and 50.00 of tax back. 420.00 of it gives 400.00 and 20.00. On a price of 10,000.00 paid partly in advance the tax is counted once.

**GIVE-BACK-1. Money that may go back.** *Survey 8.*
- Build as in `EXCHANGE-PART-MONEY.md`: a price line brings a second one that stands on a debt until something comes back or the time is up. For exchange parts, bottles, pallets, keys.
- Done when: 180.00 plus 45.00 sells for 180.00 of income. The old part back in time gives 45.00 back. Time is up: 45.00 is income after a yes, or by itself where the company says so.

**PROMISES-1. One price for several things.** *Closes R2. Last in this stream.*
- Build: a price is shared over its lines by what each is worth alone, and each line becomes income in its own way: at hand-over, by month, or by share of work done. A change of the deal works from its day on.
- Done when: 12,000.00 for a machine worth 10,000.00 and three years of service worth 5,000.00 gives 8,000.00 at hand-over and 4,000.00 spread over 36 months to the cent.

## Stream E: small pieces, any time

| Piece | Build | Done when |
|---|---|---|
| **PAY-FILE-1** (P8) | A payment file from a layout a company sets, and cheques on its own paper. Any list of amounts can be its source | 12 bills, one file, one yes; a second file for the same bill is refused; a bank number changed in the last days is named |
| **TAX-BOXES-1** (T3; Survey 23) | Boxes of any tax form as sums over tax codes, tied to the accounts; tax a company owes itself on purchases; the tax wear table with the day acquired | The boxes equal the accounts to the cent; class 8, 200.00 acquired in 2025, gives 60.00 in the first year |
| **YEAR-SLIPS-1** (P9) | A year's payments per supplier by mark, and a form from a layout | Every payment counts in the year it was made; the sum equals the bank |
| **COST-RATE-1** (Survey 3) | What an hour costs by any field of the hour, the closest match wins | 2 hours at 40.00 and 1 at 25.00 cost 105.00 |
| **LATE-DAYS-1** (Survey 18) | The number of days goods may be typed in late is the company's | 14 days work where a company says so; a closed month still refuses |
| **WEAR-1** (A2; Survey 14) | The ways of wear in `spread.ts` on the asset register, with half a year first | A falling 30 % ends at the value left over, without a jump in the last month |
| **PAY-ONLINE-1** (S4) | The card connection of 0117 made general, with a stand-in; the payment goes to BANK-MATCH-1, its fee apart | 500.00 paid, 485.20 arrives: invoice paid, 14.80 of fees |

**Blocks can do it: prove each once on the exam company, build nothing.** Split by share (L5), staff claims (P7), loans and leases (A3), income as a job goes on (R3), subscription figures (R4), a warning by budget.

---

## Order

| Wave | Side by side | At the end you can show |
|---|---|---|
| **1** | BOOKS-CHECK-0, BOOKS-EXAM-1 and BOOKS-PARTS-1 first. Then BANK-LINES-1 before BANK-MATCH-1; CHOICE-MEMORY-1; BOOKS-ASK-1 with BOOKS-PROOF-1; design of CURRENCY-1; PAY-FILE-1, LATE-DAYS-1 | A statement goes in and most of it is booked. The books answer questions |
| **2** | BANK-RULES-1, CARD-1; SAY-ENTRY-1, BILL-IN-1; CLOSE-LIST-1, LOCK-PARTS-1; CURRENCY-1; LOOK-ONLY-1, COST-RATE-1 | **The exam is passed on the bank and the bills** |
| **3** | ACCRUE-1, EXPLAIN-1, BOOKS-RUN-1; TOGETHER-1, BOOKS-IN-1; DUE-PARTS-1, TAX-ENDS-1; TAX-BOXES-1, WEAR-1 | **A whole month closes in one day on the exam company** |
| **4** | BANK-LINK-1, PAY-ONLINE-1; GIVE-BACK-1, PROMISES-1; YEAR-SLIPS-1 | The rest of the list |

- **Waits for others:** BOOKS-ASK-1, BOOKS-PROOF-1 and SAY-ENTRY-1 for AI-JOIN-1. BILL-IN-1 for MAIL-2 and BATCH-288. BOOKS-RUN-1 for BATCH-291 and AI-SEND-1. BOOKS-IN-1 for EXCEL-IN-1. Design and tests can start earlier.
- **BANK-MATCH-1, CURRENCY-1, DUE-PARTS-1 and TAX-ENDS-1** also meet at "a payment is put on its paper". Agree on that one place in the design of BANK-MATCH-1, before the second starts.
- Whatever has no dependency starts when there is room. Nothing here may delay batches 287 to 291.

## What the books can do because the work is in the same program


1. **Why, not only how much:** a changed cost is explained by job, part and quote (EXPLAIN-1).
2. **Missing costs from facts:** hours worked and outside work that came back, not only an average (ACCRUE-1).
3. **Matching with more to go on:** a deposit finds its rental, a payment its job (BANK-MATCH-1).
4. **Wrong before it is booked:** a bill above its order or without an arrival, a job that costs more than its price (BILL-IN-1).
5. **Each company its own way:** by one sentence to the AI, a company adds its own check to the closing list and its own rule for bank lines.

## Not in this plan

- **Tax rates from an outside service (T2):** only when a customer sells across the United States.
- **Single sign-on and SOC 1 and SOC 2 reports (K3):** the first belongs to the sign-in work, the reports need an auditor.
- Payroll, and sending tax returns to the government.


# Part 2: additions (the owner, 29 December 2026: all of it). Every rule above holds.

**BOOKS-EASE-1. Forms for people who are no bookkeepers.** *Wave 2, with BOOKS-PARTS-1.* A button of any part can ask for a choice from a list, a day from a calendar, or rows that are ticked, in place of typed codes, entry numbers and days as text. Then the books use it. Plain words first, the bookkeeping word beside it. Done when fifteen everyday jobs are done by somebody new to the program, without help and without typing a code from another screen (the owner names the person; building does not wait for it).

**BOOKS-START-1. The first day.** *Wave 3, before BOOKS-IN-1 ends.* One talk with the AI, or the same steps by clicking: province, first day of the books, bank and cards, what is owed both ways, old books from a file. It proposes parts, accounts and tax codes; a person says yes once. Tax rates are only proposed, from the official page with its address and day, marked "confirm with your accountant"; nothing is charged before somebody confirmed it. Done when a made-up shop goes from nothing to its first invoice and its first booked bank line within an hour, and the opening balance equals the old books.

**FIRST-GUESS-1. Good on the first day, without a history.** *Wave 2, on CHOICE-MEMORY-1.* Old books that were brought in fill the memory. Where nothing was chosen before, the AI proposes from the words of the line, the party and the company's own accounts, and says that it is a guess. A guess never books by itself; a yes makes it a remembered choice. Done when the exam is sat a second time without the five months: none booked wrongly, 80 % of the proposals right, and the month after it reaches the 95 %.

**Wider:** TOGETHER-1: income and costs between own companies are taken out, and goods sold from one to the other that are still on the shelf stand at what they cost the first (A sells goods of 600.00 to B for 1,000.00, all on B's shelf: combined sales 0.00, stock 600.00; B sells them for 1,300.00: sales 1,300.00, cost 600.00). LOOK-ONLY-1: a second ready role that may also make and post entries and close a month, but not touch sales, stock or people. BILL-IN-1 and CARD-1: a photo from a phone goes the same way as an email. TAX-BOXES-1: a return marked as filed books what is owed and locks its period; a later change goes into the next one, by name.
