# BOOKS-CHECK-0: what of the accounting order is there already

Status: BUILDING
CI tier: pull request

Read at 450f1bc32e (packet/BATCH-288). No program file changed. **Proven** = a named test shows it on a type a test made. **Judged** = read in the code only.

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
