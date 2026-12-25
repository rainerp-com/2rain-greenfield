Verdict: REVISE
97b034cf2b1bc9e1c5b730e658f84b68237533e5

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
