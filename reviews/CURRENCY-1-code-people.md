Verdict: REVISE
728e7490abf9881dcb4664f8f19df96a78e66d3d

This half: what people see and may do. The arithmetic of the books, the migrations and the settling have a reader of their own. Read by git only: the packet's own commits 8533dff33..728e7490ab and what its merges changed by hand. **Nothing was run.** Not read line by line: the body of `open_item_post_account_plan` and of the acts that change money (0415), and the screens in a browser.

**What holds.** Rule Zero: seven acts and two lists stand in a registered part, no page, country, bank or document type is known by name, no rate and no tax rule stands in the code (5 days and 10 % are limits). Posted papers keep their rate. A paper says "USD 1,000.00 at 1.35 of 2026-05-03: CAD 1,350.00" before the yes, and a rate typed in between is refused. All three musts below are about words and one report; no booked amount is wrong through them.

## Musts

**1. Paying ticked bills books a loss that nobody was told of.**
- *Place:* `packages/postgres-provider/src/settle-rows.ts`, `run`: the result of each party carries the review of the payment and `said: []`. The uses (`apply`) say nothing. `reviewUse` is asked in two places only, both in `apps/web/src/surface-runtime.ts` (one payment put on one paper, and taken off).
- *Harm:* a bill of USD 1,000.00 at 1.35, ticked and paid at 1.38. The person reads the payment, "at 1.38: CAD 1,380.00", presses, and 30.00 stands in the costs. The record says of every use "with its gain or loss, told before the yes". Ticking is the everyday way to pay. The figure is not in the digest of the yes either.
- *Cure:* the press is rehearsed already: ask `open_item_settle_preview` for the uses of each party after its payment is issued in the rehearsal, and put the sentence into `said`, so it is shown and the digest covers it. Nothing in home money.
- *Test:* the existing "ticked bills in two currencies are paid in one press" books a loss of 5.00 and looks only at the entries. Let it also read "Loss CAD 5.00, on 7200" on the review, none for the CAD bill, and a refusal when somebody pays a part of a bill in between.

**2. A USD bill paid from a CAD account stands under "Not sorted" in money in and out.** Must 3 of the design read, second half, is not kept.
- *Place:* `source-report-sql.ts`, `against` and `shape`, with `booked_with` of 0416. The pair is one bundle now, but its two lines on the account in between are both counted as a place: one side came, one went, sum 0.00.
- *Harm, by hand:* bundle: 1010 credit 1,392.40; 2000 debit 1,392.40; 1950 credit 1,392.40 and debit 1,392.40. `places` = 2 (2000 and 1950), `both_sides` = true, so `clear` is false and the whole 1,392.40 goes to "Not sorted" instead of "Suppliers and costs owed". So does every such payment, and a customer's USD payment that arrives on a CAD account. The totals stay right. The record (section 8) promises "money to suppliers, not to the account in between".
- *Why no test saw it:* `currency-readers` only buys dollars. There both money accounts cancel, nothing moved, and the bundle is not shown.
- *Cure:* a place whose lines in a bundle add up to 0.00 is no place: leave it out before `shape` counts (in the bundles of several entries, if the answers of today must stay to the byte). The engine then still knows no kind of account.
- *Test:* the bill of 1,392.40 in the report: "Suppliers and costs owed 0.00 1,392.40 -1,392.40", no "Not sorted"; the same after its void; the same for a customer. A control that takes the cure out.

**3. A journal by hand in USD does not say what it books.**
- *Place:* `ledger_manual_plan` (0414) and `manualJournalSummary` (`ledger-capability-executor.ts`). The rows say "Debit USD, Credit USD", the sentence "Post manual journal dated ...". Neither the rate nor the amount in the currency of the books is said. The comment there, "the yes covers the rate it was shown", is not true: none is shown. And the ID of the rate is in the digest only where the journal carries a job or a mark (`jsonb_array_length(bound) > 0`); a plain journal takes whatever rate counts at the press.
- *Harm:* a loan of USD 10,000.00 by journal. Somebody typed 1.25 for 1.35 (7 % away, so no second question). The books take CAD 12,500.00 instead of 13,500.00, and the person who said yes saw only USD. Section 5 of the design: "The yes covers the figure."
- *Cure:* the plan hands out rate, day and home total; the review adds the same sentence as a paper does. For a journal without a review of its own: refuse another currency unless the review named it, as `ledger.reverseOnNeedsReview` does for the day of turning back.
- *Test:* the sentence on the review; a rate corrected between page and press refuses; a journal in home money keeps its bytes.

## 1. The design read, for this half

| Point | Kept |
|---|---|
| Must 3, books without a home currency stay apart | yes: `ledger_told_*` answer by currency, tested with CAD, USD, EUR |
| Must 3, tax report apart and says so | yes, and only where two currencies are held |
| Must 3, money in and out | buying dollars and the line for rates: yes. The bill paid from a CAD account: **no**, must 2 |
| Must 1 and 2, month's end | what is shown is bound by a digest read under the lock; account in between left out; two at once count once (read, not run) |
| Must 4, all slices together | yes |
| Must 6, the owner's list | complete against 0414 to 0418: functions, logins, the right, tables, the two triggers |
| "The yes covers the figure" | papers, change of money, month's end, set-up: yes. Ticked uses and journals: **no**, musts 1 and 3 |

## 2. The readers

| Reader | Currency | Adds |
|---|---|---|
| Trial balance, income, balance, lines of an account | named on each row; a line also says "USD 100.00 at 1.35" | home, or one currency alone |
| File for the accountant | named; own amount and rate in the words | home |
| Results by mark and job, profit of a record, own results | named | home |
| Combined trial balance, companies together | named; companies with other home currencies are refused by name | home |
| Money in and out (ready report) | one table for each home currency | home, see must 2 |
| Income when paid, tax report, owed lists, bank lists, own types' totals | named | each currency by itself |
| Owed beside the books | named | each by itself, and once more at home |
| Open amounts in other currencies; carried, rate, gain or loss | both currencies in columns | the open amount by its own, the carried by home |
| Assistant, automations, printed papers | read the same sources; I found no sum of their own over the books | |

I found no place that shows USD as if it were CAD.

**By hand** (the figures of `currency-readers`): CAD 1,000.00 put in; sale USD 100.00 and cost USD 40.00 at 1.35; sale EUR 10.00 at 1.5; USD 100.00 bought for CAD 139.24.
- *Trial balance:* debit 1010 860.76, 1020 220.24, 1030 15.00, 6000 54.00 = 1,150.00. Credit 3000 1,000.00, 4000 150.00 = 1,150.00. Agrees.
- *Profit:* 150.00 - 54.00 = 96.00. After the month's end at 1.4 and 1.45: 1020 is 224.00 (+3.76), 1030 is 14.50 (-0.50), profit 99.26. Agrees.
- *Money:* 1,000.00 + 150.00 - 54.00 = 1,096.00, then the line for rates 3.26, together 1,099.26. Agrees.
- *Owed by customers:* invoices of CAD 500.00 and of USD 1,000.00 at 1.35. The list keeps CAD 500.00 and USD 1,000.00 as two totals; the USD one carries 1,350.00; the account at home is 1,850.00 and the comparison ties (500.00 + 1,350.00). As the code reads; there is no test with just these.

**What gets past the wall of readers:** SQL that stands in TypeScript; a reader that goes through another function (`ledger_source_lines`, a statement); two functions of one name (the last text counts); a view or a name put together at run time; and a function on the list that is changed, because any word such as `home_amount` anywhere in it is enough. It catches a new function that names the tables, which is the common case.

## 3. to 7.
- **Between page and press.** Another rate: refused for papers, change of money and month's end. Somebody pays a part: the use is refused by what is left, or its shares are worked out again under the locks; then only the gain or loss can differ from what was read, by the part's share. Not bound; say so in the record.
- **Rights.** Rates: only the new right, in no role's "all". Accounts and set-up: who configures the books. Month's end and change of money: who posts journals. Carried, rate and gain need the right to read the books, and the list also the right to the whole lists of its papers, so I found no sum, count or refusal that tells a part-reader the rest. Rates, accounts and uses ask the company inside. **Closed in the real sign-in** by the kind `declareEnginePart` (on the list "after its own full review", which the installer's command refuses) and by the closed parts `kind=engineAction` and `kind=tickedRows` of a button.
- **Taken off:** buttons and lists go, papers, rates and gains stay, open USD papers can still be used. Said before the yes.
- **Changed on purpose.** The pins of `company-rule` and `rows-pages-replay` move with six operations more: right. The shorter sentence to the assistant loses nothing it needs. Equipment, goods and tax in USD are refusals now, by ruling, and the tests assert that nothing is booked; `company-moves-refused` still proves its old refusal on books without a home currency. No test was made weaker without a reason. **"Seven report tests keep their old expectations": right**, but they now prove books *without* a home currency, a state only the migration makes; see should 1.
- **A company with one currency** sees nothing new and is asked nothing. New for it: an entry in a second currency is refused until the part is set up, as ruled.

## Shoulds
1. **No test at home for results by mark, profit of a record, profit by job and the combined trial balance with a USD paper in it.** The design promises a test that runs all readers over three currencies; `currency-readers` runs the statements, the file, money in and out and income when paid. The functions read right. Add one paper with a job and a mark in USD and compare all four.
2. A posting rule that meets a missing rate, or a currency not set up, answers "The posting rule refused this step (ledger.rateMissing)". The good sentences exist in `currency-words.ts`; `postingRuleRefusalMessage` does not ask them. A posting rule also books without saying rate or home amount.
3. Ticked USD bills with a CAD account chosen: "The account you picked is in CAD ..." or "Say how much CAD the bank shows", and there is no field for it. Say "pay these one at a time".
4. A use whose day falls in a closed month is booked on the first open day; the design says "and the review says so". It does not.
5. Setting up again without USD while USD is open: month's end and Close refuse afterwards until it is named again. Warn before the yes.
6. A money report that a company saved before keeps its old columns, so it stays apart by currency and shows a pair on the account in between. Say it in the record, with the way out (choose the home columns).
7. `currency_source_papers` works out every paper ever booked in another currency, also for the figure on one page. The record admits that no filled database was tried. Measure with 10,000 papers, or hand in the record that is asked for.
8. The card is refused by a trigger that names CAD. Rightly closed today; a list of what the connection pays out would be the general form.

## The owner's list
Complete. In plain words: one new right, "type exchange rates", that nobody has until a company ticks it; six new buttons, each with a permission of its own; four new tables that no login touches directly; no new login and no wider grant on a table; two new kinds of account; Close refuses while an open amount in another currency is not at the rate of that day. Who types rates can also read the names of the company's cash accounts.

## For the joiner
- **Batch 291:** its 0417 drops `ledger_source_lines` and makes it anew with the column `marks`; 0416 here does the same with five columns (`home_debit`, `home_credit`, `home_net`, `home_currency`, `booked_with`). No conflict is reported and the later one wins: state it once with all six, with its one grant. Its ready money report and `books-source-read.ts` must keep the home columns. All five numbers here are taken there.
- **One text written twice:** `open_item_post_account_plan` with TAX-BOXES-1; `ledger_entry_planned` and `bank_receipt_void_guard` with PAY-ONLINE-1; `bank_match_undo` with CARD-1 (keep the line that names what is taken back, or USD goes back at today's rate). Join by hand, then run both sides' controls.
- **TOGETHER-1:** `ledger_together_goods` reads `l.amount` with no currency beside it. A sale in USD of a company at home in CAD would be added as CAD. Read `home_amount` (or `ledger_told_lines(NULL)`), and refuse companies with different home currencies by name. Put it on the list of readers.
- **PAY-ONLINE-1:** its payments are ordinary papers, so rate and gain come by themselves. What the service keeps back is known in the paper's currency; a payout in USD to a CAD account is two entries and an amount the bank shows, or it is refused. Its deposits use reasons that are on the closed list `currency_may_enter` already (`bank.deposit`, `bank.difference`); a new one would be refused. Books at home in USD: `card_home_money` stands on the old card table only.
- **CARD-1:** its lookups net `amount` over an entry. Lines of home money only have amount 0: leave them out as `bank_source_not_matched` does. An account that takes one currency must meet a statement in that one.
- **TAX-BOXES-1:** a box adds one currency only. A USD sale at 0 % stays outside the return and is named beside it until the accountant has said the rate. Never `home_amount` in a box by itself.
- **All:** every new SQL reader goes into `books-readers.test.ts` with its way; a new reason of an entry is refused in another currency until somebody puts it on the closed list.
