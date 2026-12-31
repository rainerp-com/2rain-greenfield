Verdict: REVISE
8541221128309dd243ae3a7309a90b83d59cb066

Read with git only: the difference from eb97c080cb and what it touches. Nothing was run. Two musts, both in what counts as paid; one lets go what nobody paid, the other stops who paid everything. Lock, time, currency, company, rights, old designs and the closed door hold on reading.

## Musts

### 1. A bill that is written off, or lowered by an ordinary credit note, counts as paid
`packages/postgres-provider/src/bills-paid-fact.ts:188-205` (older) and `:98-99` (`paidOn`), used by `paid-amount-fact.ts:142-150`.

What was paid is worked out as total, less credits, less what is still owed. But `readPaid` takes as a credit only a note that names the lines of the invoice (`!apply.source.credits` leaves all others out). Customize makes two more kinds without that link:
- the credit note against one account (`draftSettlement` with `creditRole`, for example "Berth credit" in `test/helpers/write-off-designs.ts`; `creditsLines` is only written where it goes line by line, `linked-document-draft.ts:1595`);
- the write-off. It is none by definition: `isWriteOff` wants `item.credits === undefined` (`canonical-model/src/write-off.ts:24-28`).

Used on a bill they lower what is owed, so the difference becomes "paid".

Case: "CAD 500.00 is paid before Make ready". The job is billed CAD 500.00, the customer never pays, the office presses "Write off what is left". Owed 0, credited 0, so "paid" is 500.00. Make ready goes through, the hand-over too, and the page says "Paid on its bills CAD 500.00". Not a cent came in. The same with an ordinary credit note of 500.00.

The record (line 21) and the sentence the approver reads (`paid-amount-draft.ts:56`, "a credit note do not count") say the opposite.

The kind "all that its bills come to" hides it, for there the bill is lower by the same sum. An amount that stands still does not hide it. (A share has the same older fault: billed 1,000.00, credit of 500.00, "50 %" is met with no money. Its answers are to be kept here: tell the owner of GOING-OUT-1, do not change it in passing.)

Cure:
- For the amount, count only what came in: the live uses whose source is money received. `isMoneyReceived` (`canonical-model/src/open-item.ts:934`) says which those are, and `billed-shares-read.ts:117-160` already reads it so. In `readPaid` keep `credited` as it is for the share and add one figure beside it (what other sources than money took off, or what money put on); the amount goes by that one. Not less what is owed.
- PostgreSQL cases on the made-up types: a bill written off, a bill with an ordinary credit note, a bill with a line credit, each with part of it paid. One control that takes the new test of the source away.

### 2. On a bill of several records, a customer who paid all of it is still stopped, for good
`packages/postgres-provider/src/paid-amount-fact.ts:97-111` (`paidForIt`).

What is left for this record is `paid - (bill.total - own lines)`. Two things in `bill.total` belong to nobody else, or are owed by nobody any more:

a) **Credits on the other records' lines.** `paid` is already without the credit, `bill.total` is not. Visits One and Two, 100.00 each, one bill of 200.00. Two is cancelled, its line is credited 100.00, the customer pays the other 100.00 and owes nothing. For One: 100 - (200 - 100) = 0. "CAD 100.00 is missing", and it stays so: nothing is left to pay.

b) **Sales tax.** The lines are without tax, `bill.total` is with it. Two visits of 100.00 with 13 % tax: a bill of 226.00, paid whole. For One: 226 - (226 - 100) = 100.00. If its field asks 113.00 (its price with tax), 13.00 is missing for ever. Billed alone, the very same visit passes at 113.00.

The refusal then tells an untruth: "more was paid on bills that bill other records too, and counts for those". The record says only that "the first may wait until both are paid"; here both are.

Cure: compare like with like. What the others still claim is their lines, with the tax of those lines, less what was credited on those lines. The tax of each line is stored (`platform.document_tax_lines` and `_line_components`, 0081), and credits by line are read by `creditLinesOn` (`billing-credited.ts:39`). A credit that names no line is nobody's: take it off this record's side, the strict way, and say so. At the least: where nothing is owed on the bill, what counts is this record's own lines with their tax, less the credits on them, never more than was paid. Cases (a) and (b) on PostgreSQL, and one with the credit on the record's OWN line, which must go on counting nothing. The control `pa-two-records` stays as it is.

## Shoulds

1. **Held money that began as a credit note counts.** The form for holding money offers every posted credit of a customer (`customer-credit-refund.ts:195-235`), not only payments; only for suppliers is a credit refused (line 680). So a goodwill credit of 500.00 that is held for the record pays the fixed amount. That can be meant (the company owes it to the customer), but the approver reads that a credit note does not count. Either say it ("money held for it counts, whatever it was held from") or leave out what was funded by no payment.
2. **Whose money, where a price rule bills.** `customerLinks` (`paid-amount.ts:39-72`) reads the link only from buttons (`documentGenerations`), not from price rules, although `billedFrom` knows both. A rental billed by a price rule, with the links "Customer" and "Referred by" to the same type: money of who referred it counts. Take the price rule's own link as well.
3. **Whose money, where somebody else is billed.** If the button bills "Insurer" and the record also has "Customer", the deposit of the customer does not count: "came from somebody who is not its customer". The approver's sentence says "the customer the record names" and does not say which link that is. Name the link in that sentence ("money of who stands in “Insurer”"), so that the owner sees it before he says yes.
4. **An empty link.** Where the record names no customer yet, the refusal says that the money "came from somebody who is not its customer". Say that the customer is not filled in.
5. **Not tried with an amount:** another company's bill or held money, a workflow, the clock, ticked rows, a second person's yes, a customer's link. By reading all go through `requireConditionsMet`, and the reader filters by company; one case for another company and one by a workflow are worth having in a money piece. The record says "refused alike" as if it were tried.
6. **A currency typed beside a chosen field is dropped without a word** (`paid-amount-form.ts:20-27`). The field's own currency counts, which is right; refuse it as two answers, as is done for an amount beside a field.

## What holds

- **RULE ZERO.** No type, page or trade is named. One member more on a rule every company has, by the form and by the assistant; tested on jobs, plonks and visits.
- **Time and lock.** Asked in the action's own transaction, after its write, so the field is read as the action leaves it. Bills and held money are held by `FOR SHARE NOWAIT` until the end: taking a payment back, voiding and letting held money go all write one of these rows. It never waits, so there is no deadlock; who meets a busy row is told to try again. What was credited, and the lines, are read after the lock.
- **Does not count:** a payment taken back, a void or draft bill, a bill of another company, another currency (never converted), another customer, money held for another record, held money that was let go. Held money used on the record's own bill counts once.
- **Two records on one bill** never count more together than was paid, but for must 1. I tried it on paper with tax and with credits: it errs only to the strict side (must 2).
- **Exact.** Whole numbers at 18 places, nothing rounded; the missing part is told to the last place. 0.00 asks for nothing; empty, below nothing or without a currency is refused in words.
- **Every way in** meets the one place. An action that lets one go is still left out of ticked rows and wants the figures read, with the same name of what was read. A smaller amount, another currency or another field is no yes to a larger one at the hand-over.
- **Who is told.** Figures only to who may read all the bills, all the kinds of held money, the record itself, and the field and its currency where they are kept from a role or are a cost or an agreed price. Anybody else reads one sentence without a figure, also where the field is empty. At the hand-over the same is asked by both ways in.
- **Without an amount** nothing changes: no byte, the same figures and sentences. A design with an amount declares the higher reader number, so an older program refuses it.
- **Collecting buttons:** a type billed by one is now offered the rule. A true cure of an older slip, and it only offers more.
- **Closed:** `kind = billsPaid` under `guardMove` in the program and in the database, alone; in a set only a signature passes. "Asked only when" is closed by itself. The amount has no word of its own; the record tells the owner so.
- **Controls:** the eight, and the two older ones that moved, each find their text exactly once and break what they claim. No limit is raised; `ci.yml` only deals the suites out anew.
- **No migration,** function, login, right, table or setting. True on reading.

## For the join

Into BATCH-302 (6b181620b8, which holds A1 and A6 and is to take A3), by `git merge-tree` of this SHA alone. The cured commit will differ in the first point.

1. **`bills-paid-fact.ts` conflicts.** The base took `text` out of one copy: `const text = (value) => trimmedText(value, SCALE)` from `money-text.ts`. Keep that body and the `export` of A7. Keep `export` on `units` too. Never bring the old body back: that is what ONE-COPY took away.
2. **A2** changes the same function: keep `hold = holdsStill(asked)` as the third argument. Its page of "what this still needs" calls `billsPaidFact` and gets the amount with it. Its words for this kind need the second branch the record names, and `needs-beside` needs an action with an amount, met and unmet.
3. **Reader number.** 312 is taken in the base (`FILE_IMPORT_LINES_OPERATION_READER`). A1 is 410 and A6 is 411 there, A3 is told 412 or higher: take the next free one after A3, A2 and A4, and look for 312 in the tests.
4. **Text conflicts with 302:** `ci.yml`, `package.json`, `reader-rungs.ts`, `company-rule-pins.json`, `reachability-producers.ts`. With **A3**: also `move-condition-schema.ts`, `record-fact.ts` (imports), `line-host.test.ts`. With **A4**: `move-condition-schema.ts`, `line-host.test.ts`. Keep every line of each; the pins of `customerBWords` (`schema`, `words`) are made anew, never typed.
5. **Suites.** `paid-amount` stands on 880 and `paid-amount-clicks` on 879; both numbers are taken in the base. Move them after the last one there (1083 now) in the first line of each test, `package.json`, `ci.yml` and `run-matrix.sh`.
6. **`#grantedReads` and `wholeReads`** in `module-runtime-interpreter.ts` join by text, but the base changed over a thousand lines of that file. Look once that the amounts are still added after `CREDIT_AMOUNTS`, inside the `try`, and in the branch for `verificationSentinel`.
7. **The set of closed parts:** nothing to add for A7. When A3 and A4 write `staff_member_closed_part` and `staff_part_waits` anew, see that the row `kind = billsPaid` is still there: it is A7's only lock too.
8. **CURRENCY-1 (in 299).** It does not touch `bills-paid-fact.ts`, `bills-paid.ts` or `isMoneyReceived`. A use has one amount for both papers, so payment and bill are in one currency and the sum by bill stays right; gains and losses do not go through the open amount. A7 compares one currency only, and `readPaid` keeps currencies apart. After 299 add one case: a USD bill paid at another rate than it was issued at counts its USD, not what it was worth at home. 299 stands on the old text of `going-out.ts` (without A1's `rulesAsked`): keep A1's and A7's lines.
9. **Paid in advance (296, 299).** What a supplier was paid ahead stays out: `isHeldMoney` and the direction in `heldFor`. If must 1 is cured by `isMoneyReceived`, look that no batch gave money received a third account: `RECEIVED_MONEY_ROLES` knows cash and undeposited funds, the same in 302 and 299 today. A payment posted elsewhere would then not count.
10. **After the join run at least:** both files of this piece, `going-out-paid`, `going-out-stock`, `books-gaps-write-off`, `asked-when`, `credit-limit`, the unit file, and the ten controls (eight of A7, two of GOING-OUT-1).

## For the owner: what is new

- An action can wait until so much is paid: a sum you name ("CAD 500.00 before it is confirmed"), or the sum that stands in a money field of the record ("the deposit asked").
- It works before there is a bill, by money held for the record, and also for types that nothing bills.
- The refusal says how much is missing, to the cent, and which bill or deposit would settle it. Who may not see the money reads only that it is not paid.
- Only money of that record's own customer, in that same currency, counts. Nothing is converted.
- You can name one action that lets a record go unpaid, with a reason; it is asked again at the hand-over if you tick that.
- No new function, login, right, table or setting. It is closed in the real sign-in. **It has no lock of its own: whoever opens "only when it is paid" one day opens this with it.**

## What I could not check

- I ran nothing: neither that the tests pass, nor that a control turns red, or for its own reason. The two musts are worked out from the code and by hand on paper, not seen in a run.
- The times and sizes in the record, and the page by clicking.
- A price rule that bills something two levels below the record: whether its lines are all found as the record's own. If not, they count for "others" on a shared bill, the strict way.
- An action whose own later steps change the amount field of the same record: the rule reads it right after the action's write, not after its steps.
- What a customer reads when their own answer by a link is refused; it goes the way the share goes today.
- The joins are of single branches, not one on top of the other.
