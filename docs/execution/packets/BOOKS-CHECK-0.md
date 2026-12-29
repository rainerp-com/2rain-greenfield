# BOOKS-CHECK-0: what of the accounting order is there already

Status: CODE FINAL
CI tier: pull request

Read at 450f1bc32e (packet/BATCH-288). No program file changed; one test added. **Proven** = a named test shows it on a type a test made. **Judged** = read in the code only.

## For the owner

| Piece | Answer | Proven or judged | In one sentence |
|---|---|---|---|
| BANK-LINES-1 | missing (a first bank list is there) | list proven, rest judged | Unmatched bank lines are a list already; statement lines still live inside an open reconciliation, and only one form of CSV comes in. |
| BANK-MATCH-1 | missing | judged | One line fits one entry of the same amount; nothing proposes, splits or allows a difference. |
| CHOICE-MEMORY-1 | missing | judged | A field can start from a linked record, but nothing remembers what people chose before. |
| BOOKS-ASK-1 | missing for the AI, there for people | reports proven, AI judged | People make any report on the books with two periods; the AI can open the four statements, but cannot name a period or read a report. |
| BOOKS-PROOF-1 | missing (a record's changes are there) | changes proven, rest judged | Each change keeps who, when, from and to; what the AI read, and under which limit it acted, is kept nowhere as a list. |
| CURRENCY-1 | missing (a table of rates is there) | table proven, rest judged | Rates by day can be stored and refuse when old; nothing uses them, and no amount in home money or gain or loss exists. |
| PAY-FILE-1 | mostly there; three things missing | there: proven; missing: judged | Many bills, one yes, one file with the company's own columns works; missing are fixed bank layouts, the warning about a changed bank number, and cheques. |
| LATE-DAYS-1 | **there, build nothing** | proven | A company sets the days itself, for all goods or one type, 0 to 3,650; a closed month still refuses. |
| BOOKS-PARTS-1 | missing | judged | A company can place single buttons of the books already; the big set on its own page comes to everybody and cannot be taken off. Its lane has started. |
| BANK-RULES-1 | missing | judged | From a line only a fee or interest is booked; no rule reads a line. |
| CARD-1 | missing | judged | No account that owes has statement lines; the bank engine takes cash accounts only. |
| SAY-ENTRY-1 | missing for the AI, there for people | people proven, AI judged | Repeat, turn back and spread are there as presses; the AI does not reach them all, and undoes only its last small change. |
| BILL-IN-1 | on its way in part (MAIL-2), rest missing | judged | Mail comes in and starts a workflow there; reading the paper by itself and the warning about a bank number are missing. |
| CLOSE-LIST-1 | missing, four of its lists are there | lists proven, rest judged | What stands open is a list already; nothing holds the close back by it, except missing entries. |
| LOCK-PARTS-1 | missing | judged | One closed day for the books and one for stock; no day per kind of entry, no sign-off of an account. |
| LOOK-ONLY-1 | blocks can do most; a ready role is missing | judged | The right to read the books can be ticked alone; nobody has walked every page with such a login. |
| COST-RATE-1 | missing | judged | An hour costs by person and day only. |
| ACCRUE-1 | missing | judged | Entries that repeat or turn back on a day are there; nothing says "expected and not here". |
| EXPLAIN-1 | missing; two periods beside each other are there | report proven, rest judged | No limit in money and percent, no largest causes, no list of odd entries. |
| BOOKS-RUN-1 | on its way (BATCH-291, AI-JOIN-1) | judged | Workflows by the clock and an AI that runs on are there on those branches; a mail by the AI is only designed. |
| TOGETHER-1 | missing: a source and shared lines | sums proven, rest judged | Two companies are added up and what is between them taken out; no block can show it. |
| BOOKS-IN-1 | missing | judged | Files bring in records, on EXCEL-IN-1 with lines, but never a type that posts to the books. |
| DUE-PARTS-1 | missing | judged | A paper has one due day and one account of what is owed. |
| TAX-ENDS-1 | missing | judged | A write-off on another cost account exists, but any paper with tax is refused. |
| TAX-BOXES-1 | missing; tax tied to the accounts is there | tie proven, rest judged | No boxes, no tax a company owes itself; the wear table is arithmetic nobody can open, and it gives 40.00, not 60.00. |
| WEAR-1 | missing: only the wiring | arithmetic proven, wiring judged | The falling way without a jump is worked out and tested; the register offers the straight way only. |
| BANK-LINK-1 | missing; the general connection is there | judged | Sealed keys, inbox and runs of outside connections exist; none brings bank lines. |
| PAY-ONLINE-1 | missing: make it general | judged | A card link for one whole invoice in Canadian dollars works against a stand-in; no part payment and no fee. |
| GIVE-BACK-1 | missing | judged | By hand it goes today with two lines, a slip and a credit; nothing ties them. |
| PROMISES-1 | missing | judged | A line becomes income over time by its days; no price is shared over lines, and nothing by share of work. |
| YEAR-SLIPS-1 | blocks can do the figures; the form is missing | judged | A report of what was paid, by supplier and year, is a report block today. |
| L5 split by share | **blocks can do it** | proven | 850.00 at 60 %: 510.00 and 340.00, by an own type. Between two accounts of one kind only by lines. |
| A3 loans and leases | **blocks can do the payment** | loan payment proven, lease judged | 500.00 paid on 10,000.00 at 7 %: 58.33 interest, 441.67 off the loan. |
| R3 income as a job goes on | **blocks can do it** | proven | 12,000.00 agreed, from 25 % to 60 %: 4,200.00 of income. |
| P7 staff claims | **blocks can do it** | parts proven, the whole judged | An own type owed to the person, approved by amount, paid in a payment run. |
| R4 subscription figures | **blocks can do it** | report proven, the figures judged | A report on the company's own agreements, by month, beside the month before. |
| Warning by budget | half: the figure is there, a warning by itself is not | figure proven, warning judged | The statement shows what is over; nothing tells anybody by itself. |
| BOOKS-EXAM-1 | not a piece of the program | - | Its lane has started. The wear figure and the claims above matter to its answers. |

## The claims of the order

| Claim | Is it so? |
|---|---|
| `engine-sources.ts` has no bank source | **Out of date.** `northstar.bank:source.not_matched` stands since BOOKS-GAPS-1 (`standing-open-sources.ts`, 0402). It lists only what is unmatched. All lines, balances, matches and deposits have no source. |
| `bank-statement.ts`: three fixed columns, 2,000 lines, in an open reconciliation | **True.** Date, Amount, Description by name; other columns are ignored. 2,000 stands twice: `MAX_LINES` and `bank_apply_statement` (0199). Uploading the statement is what opens the reconciliation. |
| Two indexes hold one line to one entry | **True** (0199). The amount must also be equal: `bank.amountMismatch` in `bank_apply_match`. |
| Only a fee or interest is booked from a line | **True** (`bank_apply_line_post`). |
| `companies-together.ts` has no screen | **True.** Only `composed-application-runtime.ts` and tests name it. |
| The AI cannot choose a period of a report | **True, judged.** `session.ts`, `#query`: a `get` hands on `recordId` and `availability` only, so `inquiry` (`from`, `asOf`) is dropped without a word. |
| Every company has the same buttons | **True.** `workspace.ts` spreads close, intercompany, recognition, bank and fixed assets into every company page. |

## Wave 1, for the builders

### BANK-LINES-1
- **Missing block:** a bank or card account as a source of lines that exists without a reconciliation.
- **Widen:** `bank-statement.ts` (reader), `ledger-bank.ts`, `standing-open-sources.ts` (its bank provider gets "all lines" and "balances"), `books-source-read.ts` and its neighbours for the reading half. For columns per account and big files, EXCEL-IN-1 is on its way: use its reader, make no second one.
- **Tables:** `bank_statement_lines` has the key (reconciliation, line number) and is append-only. It needs an owner of its own (account, currency, import) and a reconciliation that points at lines. Readers of it: `bank_apply_statement`, `bank_apply_match`, `bank_figures`, `bank_source_not_matched`, 0204, 0378.
- **Blocks today:** a company can import a file into a record type it made (`declareFileImport`; 100 rows a file on the base). Such rows never meet the reconciliation, so this is no way round.
- **The design settles:** what "the same line" is without a bank's number (two equal lines on one day are both real); a file that overlaps an old one; a line that changes later (BANK-LINK-1 needs it); what a completed reconciliation freezes; PDF. "Fill from file" does no form with lines and never calls numbers of a PDF certain, so opening plus lines equals closing is the check.
- **Others in these files:** BANK-MATCH-1, BANK-RULES-1, CARD-1, BANK-LINK-1, BOOKS-PARTS-1.
- **Needs:** a migration; new functions with EXECUTE for `north_star_module_runtime` (reading) and `north_star_runtime` (import): list them for the owner. No new login. The right `bank_reconcile` can carry it.

### BANK-MATCH-1
- **Missing block:** a match made of parts, with a wall on the sum, and an engine that proposes and ranks.
- **Widen:** `bank_reconciliation_matches` (an amount per part), `bank_apply_match`, `bank_apply_line_post`, `bank_open_lines`, `bank_figures`, `bank_source_not_matched`; `bank-completion-review.ts`; `ledger-bank.ts` (`pairs` is typed text today). The newest body of `bank_apply_match` stands in 0378, of `bank_open_lines` in 0204. BANK-RECONCILIATION-1 rules "one line matches one ledger line, not grouped": the owner's order replaces that ruling, say so in the record.
- **The wall:** both unique indexes go. "Live parts never add up to more than the amount" is a sum over rows, so two people at once are stopped by a lock on the line and on the entry line, or by a kept total with a CHECK; a trigger that only adds up is not enough.
- **Kept rules:** same account and currency, not after the period, no voided deposit, no reversed entry; undoing a posted line writes its opposite.
- **The design settles:** where the difference is booked (one entry with the match, one undo); ranking when CHOICE-MEMORY-1 is not there yet; own companies on both sides (their accounts are left out of the bank source on purpose); the place below.
- **Needs:** a migration, changed definer functions, perhaps one new read function. No new right or login.

**Every place where a payment is put on its paper today.** The record is the application row (source, target, amount) of `openItem.apply/v1`.
1. *Use a payment on papers:* `open_item_apply` in `open-item-capability-executor.ts`. The one place to agree on.
2. *Issue and use in one:* the issue of a payment with `application` (0153), and of a paper that uses a credit or deposit (0183, `open_item_target_sources`).
3. *Ticked rows:* `settle-rows.ts` (act `settle`), one payment per party and currency; it runs 1 through `commitConfirmedSteps`.
4. *Write off what is left:* `write-off-step.ts`, makes a credit and uses it through 1.
5. *Online card:* `card_apply_capture` (0117). **It writes the row and both balances in its own SQL, a second writer.** PAY-ONLINE-1 should bring it to 1.
6. *Taken back:* `open_item_unapply`, `open_item_void` and undoing a void (0323).
7. *Beside it, no application row:* money set aside or paid back (`held-money-role.ts`), and the deposit of several payments (`bank_deposit_items`).
8. *Readers that follow a change:* `ledger_cash_*` (0404, income when paid), `bills-paid-fact.ts`, `own-company-bills.ts`, `held-worth.ts`, `billed-shares-read.ts`.

BANK-MATCH-1, CURRENCY-1, DUE-PARTS-1 and TAX-ENDS-1 meet at 1. A row there has one amount in one currency: a home amount, a part of a paper and a share of tax each want a column on that row, so decide its shape once. Using a payment writes no journal entry today, and the writer allows one entry per transaction: a fee, or a gain or loss, made at that moment needs that guarantee changed on purpose (`posting-kernel-guarantees.md`).

### CHOICE-MEMORY-1
- **Missing block:** what was chosen before in a field when other fields were the same: how often, when last, by whom.
- **Nearest blocks:** `declareStartingValue` (starts from a linked record) and `said-account.ts` (the usual account of a party). Widen the first: "starts from: what was chosen before when … is the same". It then works in forms, actions and the AI's drafts.
- **Lean on:** the records themselves. They hold every choice, so a count over stored records needs no new store and follows a correction; only "forget this" needs a small table.
- **The design settles:** who counts (only records this person may read, by `authorizeWholeTypes`, or the memory tells what is hidden); whether drafts count; the newest or the most frequent; a retired choice; a field changed after saving; cost on 10,000 records.
- **Others in these files:** `declare-starting-value.ts`, `starting-value-offers.ts`; used by BANK-MATCH-1, BANK-RULES-1, BILL-IN-1.
- **Needs:** a source in the catalogue; one table and migration for "forget". A new function only if it reads past the person's own lists.

### BOOKS-ASK-1
- **There for people:** the report block over "Posted lines of the books" and "Balances of the accounts": days, two periods, groups, job, party, customer's own lines (`source-report-books.test.ts`, `source-report-clicks.test.ts`, on a type the test made).
- **Missing block:** the assistant's query tool cannot run a report or read a source with a day or period. `#list` even refuses a view whose rows an engine works out.
- **Widen:** `erp_query` in `operations-agent/src/tools.ts`, `#query` in `session.ts`, `queryContract` in `catalog.ts`; answer from `source-report-read.ts`. One general way for every source, not one for the books.
- **Rights:** `authorizeWholeTypes` and `rests` are asked by the report already. Keep them the only gate; a figure kept back must be said, not left out.
- **The design settles:** how the AI names a report without typing a design; the way down to entries (posted lines narrowed by account and period); how much text comes back; who works out "changed by" (code, never the model).
- **Others in these files:** AI-JOIN-1 and AI-SEND-1 change `session.ts` much: build on them. BOOKS-PROOF-1 stores what this reads.
- **Needs:** no migration, right or function. The first call of the Customize assistant is not touched; the business map grows.

### BOOKS-PROOF-1
- **There:** every change of a record with person, time, old and new value (HISTORY-1, `northstar.history:source.changes`); what a call of the assistant cost (`assistant_spending_calls`).
- **Missing block:** a trail of an act of the AI: what it read and in which state, its steps, who said yes or under which limit, what it made.
- **Widen:** a source of its own beside `change-history-source.ts`; written where `session.ts` reads, plans and runs.
- **State then:** posted lines are never changed and carry the time they were recorded, so a figure of the books can be worked out again as of a moment. A record's fields cannot in all cases: values some engines write have no change document (HISTORY-1 says so). So keep the figures shown, and compare with now.
- **The design settles:** how much of a read is kept, for how long, and who may read a trail holding figures they may not see now; that the trail is written in the act's own transaction.
- **Others in these files:** AI-JOIN-1 (acts by itself, limits), BOOKS-ASK-1.
- **Needs:** a migration with append-only tables, one writing and one reading function, both on the list for the owner.

### CURRENCY-1 (design)
- **There:** `dated_factors` (0142): rates by day, corrected by a new revision, missing or older than 5 days refuses (`dated-factors.test.ts`, 12). No login may call its functions and nothing uses it.
- **Missing block:** the home amount of a posted line, and the role for gain and loss.
- **Widen:** `ledger_lines` and `ledger_balances`, `ledger_write_entry`, the posting of `open_item_apply`, and the readers of statements. ADR-0093 says today one currency per entry, "no rate, no gain or loss": the ADR changes first.
- **The design settles:** a company's home currency (none is stored today); an entry with lines in two currencies; rounding when a bill is paid in halves; who may type a rate, and a form for it; month end worked out and turned back; reports that keep currencies apart today; `moveMoney`, `bank_apply_deposit` and the matches, which all refuse a second currency.
- **Others in these files:** the whole of stream D, BANK-MATCH-1, TOGETHER-1 (refuses other currencies: `currencies`).
- **Needs:** migrations, a role of the ledger, EXECUTE on the rate functions, a right to type rates. All for the owner's list. The quarry is at the end of this record.

### PAY-FILE-1
- **There, proven on types a test made:** tick bills, one review with a total per supplier, one yes, one payment each (`payment-run.test.ts`: two people at once, closed month, changed bill, another company); a file of exactly that press, in the company's columns, order and way of writing days (`bank-file.test.ts`). A paid bill is not open any more, so it cannot be paid again by a second run. The file itself can be downloaded again.
- **How a company does it:** Customize, bill list, "Add a button", "Settle ticked rows"; a field "Bank account" on suppliers and one on the payment that starts from it; a saved view of payments, "a file for another program".
- **Missing 1:** a layout beyond CSV: fixed widths, a first and last line with count and sum, a running number. Widen the saved view's `file` (`list-view.ts`, today only `dates`).
- **Missing 2:** a fact "this field was changed in the last … days" in `record-fact.ts`, from the change documents. General; the payment's review then warns.
- **Missing 3:** cheques: a printed paper from the document templates is there; an amount in words is not. It would be one more calculated text for templates.
- **The design settles:** whether a payment that was in a file may stand in a second one, and how a file is called back; what is said to a payer who may not read bank numbers.
- **Needs:** a migration only if "was in a file" is stored. No new right.

### LATE-DAYS-1
- **There.** Customize, "Dates": how many days back goods may be dated, for the company or for one record type (`declareFarDates` with `of: stockBack`).
- **Proof:** `bill-first-days-back.test.ts`, on the types "Reed" and "Loose" of the test: 30 days for the company, 3 for one type, the 31st and 4th day refused in words, 14 days back works with the month closed through the 15th, a day in the closed month refuses.
- The kind stands on the list that waits for its own review, so it is closed in the real sign-in.

## Wave 2, for the builders

### BOOKS-PARTS-1
- **Near blocks:** single buttons from `step-catalog.ts` on any page (`addPopupActionRevision`; `ledgerFile`, `moveMoney`, `turnBack` are books buttons done that way), and "What the system knows" on a page (`addLayoutRevision`, RECORD-PARTS-1).
- **Missing block:** the presses of `workspace.ts` (start, accounts, chart, close, intercompany, recognition, bank, assets) as entries of the step catalogue, each with its part, so that a company places them.
- **Widen:** `workspace.ts` with `bank.ts`, `close.ts`, `intercompany.ts`, `recognition.ts`, `fixed-assets.ts`; `step-catalog.ts`; the pages that read those Tasks. **Others:** every piece of the order.

### BANK-RULES-1
- **Missing block:** "a line fits this condition, so make this": conditions of `condition.ts` over a line, and an act on the row of a source.
- **Widen:** `bank_apply_line_post` (0199; one fee or interest account) to an entry of many lines, or any step of the catalogue on a line; the bank provider in `standing-open-sources.ts`. Marks: `ledger_dimension_sets` and the job of a line are there.
- **Lean on:** BANK-LINES-1 (the line as a row), CHOICE-MEMORY-1 (what is proposed), the posting rule for a record a step makes.
- **The design settles:** two rules that fit one line; a rule changed later; which part of the kernel binds the entry to its line (`bank_line_posts`, one live post per line, undone together).
- **Needs:** migration, changed definer functions, one list of rules in the design of a company. Booking without a person is the owner's decision 2, with a limit by amount and account (`agent_limits` of AI-JOIN-1).

### CARD-1
- **Missing block:** an account with lines that owes. `bank_account` (0199) and the bank source both ask for the kind `cash`.
- **Widen:** the same functions as BANK-LINES-1; one more kind of account in ADR-0093, or "has statement lines" as a property of any balance account (more general; then no name of a card stands in code).
- **There:** money between own accounts (`moveMoney`) only takes cash and bank accounts: widen it, or paying the card has no press.
- **The design settles:** signs of a statement that owes; whose card (a link of the company's own record type); the fee and interest of a card. Income when paid (0404) treats a card as "another debt": the cost counts when written.
- **Needs:** migration, ADR-0093 amended. Do it with BANK-LINES-1's design, not after.

### SAY-ENTRY-1
- **There, proven:** repeat (`repeating-journals.test.ts`), turn back any journal (`books-gaps-journals.test.ts`), a cost over months (`prepaid-costs.test.ts`), split by share on an own type (`books-own-entries.test.ts`, new here).
- **Missing block:** steps that ask a person a value cannot be planned by the assistant as a draft a person sees; "from April, 12 months" of a journal that is no bill (the spread hangs on a supplier bill's line).
- **Widen:** `erp_plan` in `session.ts` for acts of the step catalogue that carry `onlyByYes`, answering in the same form (BUTTON-FORMS-1 inside AI-JOIN-1).
- **The design settles:** one question for all missing words; which "one from Tuesday" when there are two. No migration expected.

### BILL-IN-1
- **On its way:** MAIL-2 (`mail_received`, trigger `mail`, the same mail once, sender checked). In the base: BILL-FIRST-1, "Fill from file" (a person's press, only forms without lines), `noOther` for the same bill twice.
- **Missing blocks:** a step of a workflow that reads a file into a draft with lines; the file put on the record; the fact "changed in the last … days", the same one PAY-FILE-1 needs. Build that once.
- **Widen:** `form-fill.ts` and its services for lines; `workflow-flow.ts` for the step. **Others:** AI-JOIN-1, MAIL-2.
- **The design settles:** the proof when a PDF never counts as certain today (FILL-FROM-FILE-2 claim 3); text in a paper stays data (its claim 5). Migration: perhaps one for the step.

### CLOSE-LIST-1
- **There, proven** (`books-gaps-month.test.ts`): sources for papers not in the books, unmatched bank lines, what is owed and stock beside the books; journals to turn back. Close refuses missing entries unless a person repeats their exact digest, and refuses due reversals (0152), due months (0198) and unfinished wear (0206).
- **Missing block:** "ready before": any move or press waits until chosen sources are empty and items are done, with owner, day and proof. Widen `record-fact.ts` with "this list has no rows"; the items are a company's own record type.
- **Lean on:** the clock of BATCH-291 for items that come back each month. CLOSE-2 for the registry of checks.
- **The design settles:** Close is a press of the ledger, not a move of a record: it must ask the same facts in its own transaction; going past a check with a reason; a source too large to count must refuse, never pass.
- **Needs:** migration (the reason kept, the asking inside `ledger_apply_books_close`). **Others:** LOCK-PARTS-1 changes the same function.

### LOCK-PARTS-1
- **Missing block:** a closed day per kind of entry, and the sign-off of an account at a day.
- **Widen:** `ledger_companies.closed_through` and its audited setter (0152); the writer `ledger_write_entry` (latest body 0326) must ask the kind of source. Stock already has its own day (`inventory_period_lock`).
- **The design settles:** what "kind" is without naming a paper (the record type that posts, or `source_type`); reversals of a closed kind; that a later entry takes the sign-off away inside its own transaction, or that the sign-off is judged when read (cheaper, writes nothing).
- **Needs:** migration, a table of sign-offs, one right to sign. Critical: the one writer. Not beside CURRENCY-1.

### LOOK-ONLY-1
- **How a company does it:** Customize, roles, a new role: "Read posted books" and the lists it may see, no action; given in the companies chosen. "Read posted books" brings the ledger's reading right with it (`capability-engine-grants.ts`).
- **Proven today:** without it no figure, another company nothing (`ledger-report-reads`, `ledger-statements`, `source-rights-everywhere`). **Judged:** the whole role on every page.
- **Missing:** the ready role as a saved design, and the walk "every button refused by the server". The bank lists ask the right to match, so a reader never sees them: give that source a reading right of its own.
- "What it asked" is a record type of the company. DOOR-1 lets programs read, not people. **Needs:** perhaps one reading right for the bank.

### COST-RATE-1
- **There:** rate per person from a day, by name only (`labour_rate_lines`, `labour_rate_in_force`, 0220).
- **Missing block:** a rate by any field of the hour, the closest match wins. Widen `declareLabourCost` and `labour_rate_in_force`; look at the price list first, which chooses by several fields already (PRICE-LIST-ANY-1).
- **Others:** made goods take hours into their cost (0406): the same function must answer both. The design settles: ties, hours without a match (counted as missing today, never zero), hours costed already.
- **Needs:** migration; the rights "by name only" stay.

## Wave 3, for the builders

### ACCRUE-1
- **There:** a journal that turns itself back on a day (0154), one that repeats (0310), goods received and not billed (0169 to 0182: leave goods out).
- **Missing block:** a source "expected and not here" with the reason and an amount, and a press that drafts the entry. Three providers, one shape: what repeats (posted lines by party and account), what happened (hours, outside work without a bill), what a paper says of its period.
- **Widen:** `engine-sources.ts` by a new provider; `step-catalog.ts` by one act on a row. **The design settles:** the average (how many months, what counts as regular); the real bill coming in the closed month.
- **Needs:** one reading function. Uses the ordinary journal, so no new writer.

### EXPLAIN-1
- **There, proven:** two periods, groups, sums by any column (`source-report-books.test.ts`, `source-report-clicks.test.ts`). BATCH-291 adds two lists in one report with difference and percent.
- **Missing block:** "lines over a limit, each taken apart into its largest causes" as an option of the report block; and a source of odd entries.
- **Widen:** `source-report-run.ts`, `source-report-read.ts` (`comparedPeriod`). The causes are the same read, grouped by another column. Start after BATCH-291 is joined: same files.
- **The design settles:** what "unusual" is, in fixed rules a company sets; that causes a person may not see are said to be left out. No migration for the first half.

### BOOKS-RUN-1
- **On its way:** the clock, its owner, start and hold (BATCH-291); chats that run on, limits, many records, undo of many (AI-JOIN-1); telling a colleague (AI-SEND-1).
- **Missing:** a mail by the AI (designed in AI-SEND-1, not built); a saved report sent by a workflow; the four designs themselves. Cash for 13 weeks also needs a source of what is due by day over papers, repeats and pay runs.
- **Needs:** the owner's yes for sending. No new engine.

### TOGETHER-1
- **There, proven** (`companies-together.test.ts`, `-rights`): both statements added up, what is between them out, what cannot be taken out named, other currencies refused.
- **Missing block:** a source with `companies: 'several'`, and accounts placed on shared lines. `engine-sources.ts` has the word for several companies, but no source uses it.
- **Widen:** `companies-together.ts` as a provider; `source-report-run.ts` for several companies; named lines of a report already put accounts on lines, so the shared lines may need no table.
- **One bill split over companies:** `own-company-bills.ts` (0385) makes one bill for one invoice and refuses tax; the split is missing. **Needs:** no new right; every company asked apart.

### BOOKS-IN-1
- **There:** open papers of the old system (`declareOpenItemCarryIn`, pasted opening bills), an opening entry by the ledger.
- **Missing block:** a file of entries with lines. `refusalIn` in `file-import.ts` refuses every type that posts. A file of journal **drafts** needs no new writer; a second press posts them (each its own entry, 1,000 in a row).
- **Widen:** EXCEL-IN-1's import for the journal type with its lines, its job for the posting press, and its "take back": archive for drafts, `turnBack` for posted ones.
- **The design settles:** history before the start of the books (the start day refuses it today): move the start, or balances by month as opening entries. **Needs:** perhaps a migration for the second.

### DUE-PARTS-1
- **Missing block:** the amount of a paper falls due in parts, each with share, day or event, and account.
- **Widen:** `due-terms.ts` (one day today), `open-item.ts` and its schema (one balance, one control account), `open_item_post_*`, the open accounts, reminders, `ledger_cash_*`. Of the quarry nothing helps.
- **The design settles:** a payment is put on a part or on the paper (place 1 of BANK-MATCH-1); the event that makes a part due; a credit over parts; the tax day (accountant). A company's own contract can bill by stage today (STAGE-BILLS-1), which is another thing: it bills later, it does not hold back.
- **Needs:** migration, two accounts by kind (held back by us, from us: ADR-0093). The largest change of stream D.

### TAX-ENDS-1
- **There, proven:** writing off without tax, on Other expense, taken back by hand (`books-gaps-write-off.test.ts`). Tax on any paper refuses (`WRITE_OFF_REFUSALS.taxed`), and so does a taxed bill between own companies (`own-company-bills.ts`).
- **Missing blocks:** a share of the paper's kept tax on the write-off; the same turned back when money comes; money in advance with tax in it; the election of own companies with its date.
- **Widen:** `write-off.ts`, `write-off-step.ts`, `open_item_write_off_refusal` (0402), `held-money-role.ts`, `own-company-bill-step.ts`, and the tax report 0318, which must show each.
- **Needs:** migration; the accountant's answers first (BOOKS-GAPS-1 and INTERCO-BILL-1 list the same questions). Meets the others at place 1.

### TAX-BOXES-1
- **There, proven** (`tax-report*.test.ts`): per tax, sales, collected, claimed, not claimed, and a tie to every tax account; not in the real sign-in.
- **Missing blocks:** the tax report as a source, so a report's named lines are the boxes; tax a company owes itself on a purchase (a code with two sides); a page for the wear table (`cca.ts` is used by its test alone).
- **A figure to settle:** class 8, 200.00 acquired in 2025, one full tax year: `ccaPoolYear` gives **40.00** (run for this check). The catalogue has factor 1 from 2024 to 2027 and is marked "accountant to confirm"; the order's 60.00 needs 1.5. Ask the accountant, then change the row, not the arithmetic.
- **Widen:** `tax-report.ts`, `cca-catalog.ts`, the tax codes (`tax_catalog_codes`). **Needs:** a migration for the two-sided code.

### WEAR-1
- **There:** `spreadDecliningBalance` in `spread.ts`, with the change to equal months where that is larger, so no jump at the end (`schedule-spread.test.ts`).
- **Missing:** the register knows `straightLine` only (`FIXED_ASSET_METHODS`, 0191, 0206), and SQL works out the amounts itself: the falling way has to be stated there too, equal to the cent. Half a year first is in neither.
- **Widen:** `fixed-asset-depreciation.ts`, the schedule function of 0191 and 0206, `fixed-assets.ts`, `becomeEquipment`. **Needs:** migration (rate and way on an asset). An asset in use keeps its way.

## Wave 4 and what blocks should do

### BANK-LINK-1
- **There:** `connections`, `connection_inbox`, `connection_runs`, sealed keys in `connection_secret_slots` (0150, `connector-secrets.ts`); MAIL-1 adds "which login opens which kind of key", MAIL-2 shows one more in one line. Live calls are refused outside the demo.
- **Missing block:** a kind of connection that brings rows for a source: lines, balances, pending ones, changed ones.
- **Widen:** the connection definitions and BANK-LINES-1's import, which must accept a line that changes and one that goes.
- **Needs:** a login or the connector's own, a migration; the owner's yes before anything reaches outside.

### PAY-ONLINE-1
- **There:** `platform.card_*` (0117), a link for a whole invoice in CAD, a stand-in, reviews of what does not fit.
- **Missing:** parts, other currencies, the fee apart, a payout that covers several payments. The fee and the payout are BANK-MATCH-1's parts; leave them there.
- **Widen:** 0117 and `hosted-card.ts`. `card_apply_capture` writes the payment on its paper in its own SQL: bring it to the one place first.

### GIVE-BACK-1
- `docs/design-notes/EXCHANGE-PART-MONEY.md` names the four widenings: a price line brings a second one, another article answers for a line, the credit reads what came back, a list of what never came. Custody (`custody_*`) counts such things already and holds no money.
- **Widen:** price list, the return of a slip, the credit button; the account of the second line (`said-account.ts`). The owner's order answers its question 1 (a debt, not income); tax and stock value still wait for the accountant.

### PROMISES-1
- **There:** a line becomes income by days or periods, with reversal, void and credits (0198). **Missing:** the price shared by what each line is worth alone; "at hand-over"; "by share of work"; a change from its day on.
- **Widen:** `recognition.ts`, 0198's schedule, `billing` for the share. `spreadReleases` in `spread.ts` has the arithmetic of a share of work.
- **For one simple job today** the own type below does it. **Needs:** migration, ADR-0093 section 4.

### YEAR-SLIPS-1
- **How a company does it:** Customize, new report over "Income and costs when paid", rows by customer or supplier, days of the year, only the marks it names. Each payment stands on its day (`when-paid-real.test.ts`, `when-paid-cases.test.ts`). Judged: nobody made this very report.
- **Missing block:** a paper made for each row of a report (one form per supplier). It would also serve statements and pay slips. The sum "equals the bank" is told by the tie of that source.

### Blocks can do it
- **Split by share, loan payment, income by progress.** Steps: Customize, "New record type" with name, currency, day and amounts; "Computed value" for the part (such as left × rate ÷ 1200); "Stages" Open, Booked, Undone with "Book" and "Undo"; "When it posts to the books": the accounts by kind, the last line takes what is left. **Proof:** `books-own-entries.test.ts` (new): three made-up types, each booked and undone to the cent; a second company without accounts is refused and nothing is posted.
- **Their limits:** a rule names a kind of account, not one account. Two rents of one kind go by lines of a journal or bill that say the account. What is left of the loan is typed, not carried on. A lease that must stand on the balance sheet needs the accountant; an asset and a loan of the own type make it.
- **Staff claims:** an own type with lines, a link to the person's contact as supplier, "What it owes", approval above an amount, "Settle ticked rows". Proven on made-up bills: `payment-run`, `bill-approval`. Judged: the claim as a whole; a person who sees only their own.
- **Subscription figures:** an own type "Agreement" with start, end and a computed amount for a month; a report with the month before. Proven on another own type: `source-report-clicks`. New and lost ones are two more views; judged.
- **Warning by budget:** the statement beside the budget (`company-budget.test.ts`). A budget of one record (a job) can be compared with the total of its lines in a view. **Missing:** the budget beside the books as a source, so that a view, a card or a workflow can go by it. Widen `ledger-budget.ts` with a provider.

## What this order should know before it starts
1. **Two pieces share a missing fact:** "changed in the last … days" (PAY-FILE-1, BILL-IN-1). Build it once.
2. **One place, four pieces:** using a payment. It writes no entry today.
3. **CARD-1 belongs into the design of BANK-LINES-1**, or the tables change twice.
4. **The one writer** `ledger_write_entry` is changed by CURRENCY-1 and LOCK-PARTS-1: not side by side, though both stand in wave 2.
5. **Branches that lean on each other:** AI-JOIN-1 and BATCH-291 change what BOOKS-ASK-1, EXPLAIN-1 and BOOKS-RUN-1 widen. Migration numbers of nearly all waiting branches collide with 0403 to 0407.
6. **State of those branches by their own records:** BATCH-290 "BUILDING", BATCH-291 "IN PROGRESS"; AI-SEND-1 holds its first slice only.

## Questions for the accountant (nothing waits here)
Class 8 bought in 2025: 40.00 or 60.00? The tax day of a paper against the day of its entry. Tax on what is never paid, on money in advance, between own companies, and on papers in another currency.

## What ran and what did not
- Added: one test file, `test/postgres/books-own-entries.test.ts`: 3 of 3 cases green on PostgreSQL 16 (Node 22.24.0). Types (`tsconfig.types-postgres.json`), `regen-shared --check`, eslint and prettier: clean. One calculation run by hand: the 40.00 above.
- Every other "proven" names an older test that was **read, not run again**. "On its way" was read on the branch.
- `check-records.sh` fails here because the clone lacks an old commit (7444d0c4); not looked into further. No full run, no GitHub run, no pull request.

## The four old branches (quarries only)

**ACCT-BANK-1-S1.** Take from `bank-statement-file.ts`: `parseBankCsv` with `BankCsvMapping` (one signed column, or money out and in; four forms of dates) and `parseBankOfx` (OFX and QFX, closing balance, refuses a cut-off file). From `bank-statement-match.ts`: `suggestMatches`, exact sums of up to 4 entries. Tests: `bank-statement-file.test.ts`, `bank-statements.test.ts` (sum, one live match, repeated line, 5,000 lines). Its match takes whole entries only and allows no difference: BANK-MATCH-1 needs parts. Leave its seven tables; 0199 has its own.

**CLOSE-2.** Take from `0142_close_readiness.sql` the list of checks (a check is required, may be passed with a reason, or is only shown; an unknown answer refuses) and the versions of items. New checks there: held postings, receivables and payables against the books. Tests: `close-readiness.test.ts`, `close-subledger.test.ts`, `close-prepare.test.ts`. Its items have **no owner and no day**, against what the order expects. Leave its copy of Close: 0152 and later are newer.

**FX-LANDING-1.** Take `fx-settlement.ts` with `fx-settlement.test.ts` (signs, parts that end at zero, taking back; 5,000 drawn series) and `ledger-home-amounts.test.ts` with its oracle. Columns: home amount and kind on a line, rate with source and day on an entry, home totals on balances. Leave its `ledger_write_entry`: cut from an old writer. It stopped with three database tests red.

**ACCT-TAX-RETURN-1.** Take `gstReturnLines` (lines 101 to 109) and `taxReturnTies` in `ledger-tax-return-read.ts`, and `ledger-tax-return.test.ts` (a later void leaves the month, timing never hides a difference). Its boxes come from the tax kept on papers and are then compared with the accounts. Leave its report and gate: 0318 and `tax-report.ts` are newer. It counts by the tax day, the program by the day of the entry: a question for the accountant.

**The seven rulings of FX-LANDING-1** (its recommendations; the owner had not answered them):
1. The accountant names the accounts for gain and loss; the difference is then an entry of its own when a payment is used. *The owner's decision 3 now says the company names them.*
2. Typing a rate comes together with gain and loss, never before.
3. Only rates a person types; no feed.
4. One formula for the fingerprint of every entry; the rate stands in fields of its own.
5. Tax on papers in another currency is refused until the accountant names the rate.
6. Halves round to the even cent, a part payment releases its share of what is still carried, a person picks the account, a payment worth nothing is refused, a rate is at most 5 days old.
7. Who may set the start of the books sees the home currency; it cannot change once books hold entries.
