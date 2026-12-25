Verdict: ACCEPT
8b6a359a4bd004ef0c60f5a881f6cdeefc9a6f48

# Round 3
Read: the difference 9e287d4b8..8b6a359a4 only. Reading only; nothing was run. No blocking defect. One small gap should be closed with the join (point 1, one word).

## B2, an agreed increase never lost in silence: DONE
`undoneMonths` now lists every month in which another version stands than the one whose figures the form showed (`packages/canonical-model/src/monthly-books.ts:358-360`, `was.version !== opened`). The form sends that version along (`repeatOpened`, `surface-runtime.ts:7907`); a press without it is asked about every month it changes.
My own calculation: 2,000.00 all year (version 1), 2,200.00 from September (version 2). In April the form shows version 1.
- Day 5 from September: September to December stand on version 2, so four months are listed, 2,200.00 to 2,000.00: 800.00 less. From October: three months, 600.00.
- Raising to 2,100.00 from April: April to August stand on version 1, no question; September to December are listed, 400.00 less.
- No later change set up: nothing is asked. A stop is still asked about as in round 2.
Nothing is kept before the second yes. Unit tests cover September and October; a press through the form covers September.

## One journal is set up once at a time (0304, `ledger_repeat_put`)
- **Two presses at one moment, two people:** each has its own key, then both want one key made from the first journal. The second waits for the first to commit, then sees its row and is refused (`ledger.repeatTwice`). The page names the set-up that stands and offers "Change or stop", or a yes to a second one. One set-up, not two: 2,000.00 for May, not 4,000.00.
- **The same form sent twice:** the first key is the same, the words are the same, the answer is the same version. One set-up.
- **From a draft a repeat made:** the database goes back to the first journal, so that counts as the same one. More than 200 repeats: the database still finds it, and the page still offers the yes.
- **Another company:** the search is by company, and the page opens only that company's journals. Nothing of the other company is said or blocked.
- **Stopped, ended or taken off, then set up again:** it asks, and with the yes it is done. "Change" takes the old one up again. Nobody is locked out. Taking the part off and adding it again keeps the set-ups, so it asks then too.
- **Rule J:** the refusal rests on the stored first journal, never on alike words or amounts, and a person can answer it with yes.
- Locks: always the set-up's own key first, then the journal's; making a draft takes only the first. I see no circle.

## Smaller points, not blocking
1. **The version the form showed is lost on the way through the second yes.** `REPEAT_FIELD` (`surface-runtime.ts:8028`) leaves `repeatOpened` out. A types 2,050.00 from June and reads the question; meanwhile B sets 2,300.00 from April to December; A presses Yes. A is refused in words ("Somebody changed it since you looked"), but the form that comes back holds A's 2,050.00 marked as if it had shown B's version. The next press lowers June to December by 1,750.00 in all without the question. A was told, and B's 2,300.00 stands above the form, so I do not block for it. Repair: add `Opened` to that expression.
2. **Words that are not true for a stopped set-up.** "Another one makes a second draft for each month" and the tick "each month gets a second draft" also stand when the first one is stopped or ended, where there is no second draft. Say "if the one above still runs".
3. **The figure of the full run is still not in the record.** The test is there now (10 payments, 50 bills, 500.00, both presses under 15 seconds, an 11th supplier refused) and prints it; the record has no number and still says "Status: DESIGN (building)". Both belong in the final record.
4. **The control `bm1-set-up-twice-at-once` may stay green by chance.** When one press is a moment later, the page's own check refuses it before the database is asked. Calling `repeatingJournals.put` twice at once, without the page, would prove the database alone. The key itself has no control.

## Controls
All 22 `original` texts of BOOKS-MONTH-1 match exactly once, as do those of LEDGER-ENTRIES-1 and -2. `bm1-increase-lost-in-silence` puts back the very condition I objected to. The renamed and added expected texts stand in the tests. Still nothing is drafted without a press.
For the join: `ledger_repeat_put` has a tenth parameter; the count is 2135; `ci.yml` was packed again, and `count-books-costs` moved to another shard.

# Round 2
Read: the lane's commits after 97b034cf2, to the tip 9e287d4b8 (one test commit after 38c4e07e7). Reading only; nothing was run.
B1 is closed for both examples of round 1. One gap of the same kind remains, and the repair itself made it easier to fall into. It is one line and one test.

## Blocking
**B2. A change that starts IN the month of an agreed later change, or after it, still replaces it without a word, now with an amount nobody typed.**
Where: `packages/canonical-model/src/monthly-books.ts:358-359` lists a month only when the change that stands there begins AFTER the first month typed (`holds!.from > next.from`). For a stop the same line counts its own month too. And `apps/web/src/surface-runtime.ts` (`opens = spokenIn(repeat.versions, first)`) now fills the form with the amounts of the first open month; round 1's form took those of the last version.
Example: rent 2,000.00 all year, 2,200.00 agreed from September. In April somebody only wants the 5th as the day from September on. The form opens with April's 2,000.00. They type "From September", day 5, and press. No question is asked: September to December are now 2,000.00, 800.00 too little in all. From October it is the same: 600.00. In round 1 this very press kept 2,200.00.
What softens it: the amount stands in the form, and the page tells the truth afterwards ("Changed from September ... CAD 2,000.00"). But the lane was asked that a change which reaches a later change says so and waits, and this one does not.
Smallest repair: give `undoneMonths` the month the form opened with, and list a month whenever another version than that month's stands there (`holds.version !== versionFor(versions, open)?.version`) and the result differs. Raising 2,200.00 to 2,300.00 from September then asks one more yes, which is right.
Tests: September and October in `test/unit/monthly-books.test.ts`, with 2,200.00 against 2,000.00 for four and three months; one press through the form. Control: put `holds!.from > next.from` back.

## B1, as asked
- **Stop of June, change of April:** the form opens with May as the last month and the stop stays. With December typed, seven months are listed ("stopped as it is set up, CAD 2,100.00 on 1 June 2027 with this change") and nothing is kept before the second yes. **Increase of September, change of April:** four months at 2,200.00 against 2,100.00 are listed; ended in August, the four lost months are listed as "nothing".
- **Page and database agree afterwards.** `spokenIn` is the rule of `ledger_repeat_take` (the last version written among those that began), and `setUpWords` now prints only the months each version speaks for. I worked through stop, change before it, second change over it, and a restart after it: words, months and database are the same.
- **Two people, or an old yes.** The yes carries the version that was read; the database refuses any other (`ledger.repeatChanged`), and the page that comes back holds no yes, so the question is asked anew. The same yes sent twice is one version.
- **Doors.** Only this page calls `put`; no assistant tool, API, import or step does. The database itself does not ask for the second yes: whoever adds a door must bring the question along.
- **The daily run drafts nothing.** Nothing but a press reaches `ledger_repeat_take`. The owner's question stands unanswered at the top of the record, as it should.

## The smaller points of round 1
Closed: a journal set up twice is named, also from a draft it made, and needs its own yes; months before the books start are named and block nothing; "the first 50 of 51"; a payment date after today; "Removed"; the advice for an inactive account; hidden fields are not named; ten years; one account for each run; "Suppliers and costs owed". No repair refuses something that worked before, and none can post twice.
Still open, not blocking:
1. **The full run was not measured, or the figure is not written down.** Neither the record nor a test names 10 payments with 50 bills against the 15 seconds of the review. The note asked for it.
2. The record still says "Status: DESIGN (building)" and describes neither round.
3. Two people who set up the same journal at the same moment both pass: the check reads before the write and the key is one form's. Both then stand on the page, so it is seen. A check inside `ledger_repeat_put` would close it.
4. "1 more are counted above" should be "1 more is counted".

## Tests and controls
All 20 `original` texts of BOOKS-MONTH-1 and all of LEDGER-ENTRIES-1 match exactly once at this tip. The three new ones (words, second yes, another company's bill) remove what they name, and their expected texts stand in the tests. The other company's bill is now sent twice, alone and slipped into a yes: refused, still "40 open", nothing paid. The company control of the repeating journal is better than before: it uses a month that was never made. Amounts and dates are exact.

# Round 1 (at 97b034cf2)

Read at 97b034cf2 against 50bda0f31 (five commits). Reading only; nothing was run. One blocking defect, in the journal that repeats. No blocking defect found in the payment run, the widened plan or the cash flow statement.

## Blocking
**B1. A change that starts before a stop, or before a later change, silently undoes it, and the page goes on saying the opposite.**
Where: `packages/canonical-model/src/monthly-books.ts:245` (`versionFor`) and `0304_monthly_books.sql:176-178` give each month the version written LAST among those that begin in or before it. `apps/web/src/surface-runtime.ts:7851, 7865` fills the change form from the last version that has a journal, with ITS last month, and says nothing of the stop. `apps/web/src/monthly-books.ts:167-182` (`setUpWords`) prints every version as first written, although its own comment says "each version that still says something". `ledger_repeat_put` accepts it.
- **A stop undone.** Rent 2,000.00, January to December. The lease ends: "Stop from June". In April the landlord corrects the rent to 2,100.00 from April. The form opens with "Last month: December". The person types the amount and presses. June to December now speak again: seven drafts of 2,100.00, 14,700.00 that nobody owes, stand under "Ready now" one by one. The page still says "Stopped from June 2027 on."
- **An agreed increase lost.** 2,000.00 all year, "changed from September to December: 2,200.00". In April somebody changes it to 2,100.00 from April. September to December are drafted at 2,100.00, 400.00 too little in all, while the page says "Changed from September 2027 to December 2027 ... CAD 2,200.00."
A person posts each draft, so nothing is posted by itself; but the amount or the month is wrong and the sentence that person checks it against is false. No test covers it: the unit test at line 106 only takes a journal up again AFTER its stop, with a last month it chose itself.
Smallest repair, no migration change needed:
1. `setUpWords` says for each version only the months it still speaks for: end it before the first month of any version written later, and leave it out when nothing is left.
2. The change form after a stop opens with the month before the stop as its last month.
3. When the typed months reach a stop or a change already set up for later, say so and ask for a second yes ("It is stopped from June 2027 on. This change starts it again until December 2027.").
Tests: both examples in `test/unit/monthly-books.test.ts` (words and months together), and the stop example through the form in `repeating-journals.test.ts`. Control: put the unclipped words back.

## Should be repaired in the same round (not blocking)
1. **Two set-ups of one journal make each month twice.** The key is one form's (`repeatKey`); two people, or one person next week, who press "Repeat this journal" on the same rent get two rows and two drafts of 2,000.00 for May. The link also stands on a draft the repeat itself made. `source_record_id` is stored (0304:20) and read by nobody. Repair: `ledger_repeats` returns it; the form says "This journal repeats already" with the link to "Change or stop", also for a draft that a repeat made.
2. **Months before the books start stand as "Ready now" for ever.** `ledger_repeats` returns `booksStart` (0304:150); `repeatMonths` never uses it. Books start June 2027, first month typed January 2025: 29 months, all refused each time. A press takes the oldest 25 (`surface-runtime.ts:7746`), so June 2027 is never reached. Repair: refuse a first month before the books start in the set-up, or name such months like closed ones.
3. **The list "Not sorted" stops at 50 entries without a word** (0304:319, `surface-runtime.ts:8417`). Sixty entries of -80.00: the line says -4,800.00, "These entries" lists -4,000.00. The total is right. Repair: return the count and say "the first 50 of 60".
4. **A payment date after today** is refused by the books (`openItemPost.forwardDate`, 0238:56). `runRefusal` (`apps/web/src/monthly-books.ts:383`) has no words for it, so a person who types Friday reads "it was refused. Make this payment on its own form to see why". Repair: one sentence, and today as the latest day of the field.
5. **An archived draft** still reads "Made: February 2027" (`surface-runtime.ts:7773`). Its month is not made again, as the design says, but nobody is told that February has no journal. Say "made, then archived".
6. **Advice that does not help:** `repeatAccount` says "Correct the account on the journal first", also in the change form, which copies nothing from that journal and offers no account. Say: stop it and set up a new one.
7. **"Not copied" names a field from its ID and without asking the reader's rights** (`repeating-journals.ts:342`, `booksFieldName`). A field hidden from this person is named when it holds something, though its value is not shown; a renamed field has its old name. Leave out hidden ones, use the label.

## Smaller notes
- After ten years from the first month (`MOST_REPEAT_MONTHS`) later months are never due, although a change can reach further; and the oldest of more than 200 repeats, stopped ones counted, drop out of "Ready now" (0304:161). The second is said on the page, the first is not.
- One cash account serves the whole run. With CAD and USD bills a person must tick them in two runs to pay from two accounts; the page does not say so.
- "somebody else is posting" (`monthly-books.ts:394`) is never reached: `refusedWords` throws an uncertain failure first.
- Wages owed on an `accrued_liability` account stand under "Suppliers" (0304:283). "Suppliers and costs owed" would be true.
- Money received less a card fee (100.00 less 3.00) and wages less deductions are "Not sorted". Honest, but often the largest line; worth telling the owner.
- Brief against build: a draft was to stand ready on its day; here the lines stand ready and a press makes the draft. The record asks the owner and gives the reason (ADR-0073). I agree with not deciding it.
- The record still says "Status: DESIGN (building)", with no final record.

## What I checked and found right
- **Widened plan.** `ledger_entry_planned` equals 0273's text, its last one, but for the new branch and one comment. All earlier guards stand (series, slip items, origin key, mirrors, one company). The branch takes exactly two lines, payable debit and cash credit; a bill, a credit, money back and a third line are refused. Lists of steps do not gain by it: `listEntries` still answers null for a supplier payment, so the old guard stands there.
- **Never twice.** Month: key, then primary key (repeat, month), in one READ COMMITTED transaction with the draft. Bill: suppliers' keys, row locks, then a second read of revision, balance and state; 100.00 paid meanwhile is left out by name. The same form sent again answers "Paid before".
- **All or none.** One transaction without savepoints; a stopped second payment undoes the first and its number. The amount is the balance read behind the locks; company, supplier and currency come from the bill, never the form. The digest covers amounts, bills and accounts.
- **Rights.** Create, Issue and Apply each go through their own operation with that person's grants; an approval that is needed stops the run in words. Repeats ask the create right again in the database. No table grant to anyone; the callable functions fix `search_path` and are taken from PUBLIC first.
- **Dates.** The 31st, leap years, closed, reopened and coming months are right in the page and in the database alike.
- **Cash flow.** Each entry has one currency and balances, so its other lines sum to its money lines: opening plus movement equals closing whatever the kind. Transfers and banking are nothing; a transfer less a fee is the fee; a void is taken off where it stood; companies and currencies stand apart.
- **Sign-in.** The three gateways are composed for the local demo only; the change kind is on the closed list; without the part each address answers 404. No industry word, no owner's ruling taken.

## Controls
Each new `original` removes what it names; the five LEDGER-ENTRIES-1 controls moved to 0304 keep their mutation. Without a control or a test: a bill of another company named in a payment run (the filter is in `openBills`; no test sends one), the database's right to READ the repeats, two currencies in one run, and more than 10 payments. The first is worth adding: it is a company boundary for money.

## For the join
Migration 0304, reader rung 227, the counts 2134 and 347, the shard list in `ci.yml` and `company-rule-pins.json` will clash with other lanes. A lane that restates `ledger_entry_planned` must start from this text.

## Not verified
No test or control was run, so whether a review of 10 payments and 50 bills ends within its 15 seconds is open. The snapshot and generated lists were not compared line by line; the changed pins were not compared as texts.
