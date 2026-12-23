Verdict: REVISE
a518bf7245e15760346c93facbf1fb4f846df4db
Design read: GO WITH CHANGES
The lane can go on building. The shape is right: the caller names documents, the database finds the entries, the plan takes the locks, the tripwire
names the two mirrors, and a check at commit asks for both. Read only; nothing was run.

## Changes, in order of weight
1. **A held put-back is half an undo.** The design accepts "held, as by hand" at commit. Example: the account for cost of sales was made inactive
   since. The press voids 11,300.00 in the journal, the unit is back on the shelf, and the 9,400.00 stays a cost until somebody releases it. The
   brief asks for two opposite entries or nothing. By hand a put-back on a closed day is not refused but held (0258), so "the words of the single
   undo" do not exist here. Smallest answer: the commit check wants a POSTED entry for each named one, and a held outcome refuses the whole press
   in words (closed period, or missing account).
2. **One day.** The void is dated today; the put-back takes the day on its document. With 30 November on it, cost leaves in November and the
   revenue in December. The brief says both are dated the day of the undo. The commit check also compares the two dates; the header tells the
   caller to give the put-back the moment of the press.
3. **The plan must not speak before the engines.** A second press, or a payment in between, reaches the plan first. If the plan refuses because
   "a mirror exists", the person reads the sentence about one entry at a time, not `openItem.notOpen` or `openItem.applied`. Smallest answer: an
   entry that is already mirrored is no reason to refuse in the plan; the engines refuse in their own words under the locks. The writer's
   "once" stays behind them, with the two unique keys that exist today (`ledger_entries_open_item_key`, `stock_outcome_one_mirror`).
4. **Compare the entry itself, and its kind.** `openItem.void` is also the reason of a voided credit note and supplier's bill, and a mirror
   arrives with `lines` empty, so 0272's test of the debit side cannot see it. The writer's check must be `original_entry` = the stored ID. The
   plan must read from the ORIGINAL's stored lines and reason that it is `openItem.issue`, receivable on the debit side, no payable. Test: a
   credit note, a supplier's bill and a carry-in each named as "the invoice".
5. **A slip whose held entry was released later** is refused for ever in one press, though the single put-back can do it (0258 reads the released
   entry when the outcome has none). A new action such as a loss may have no single put-back button at all; then it can never be undone. Read the
   original as 0258 does: it is one lookup and no other lock. If not, it needs its own sentence, not the one of the tripwire. A slip still held
   stays refused by the engine (`stockAccounting.heldReversal`).

## The locks
- The order is sound against a payment, an application, Issue, Void of the invoice by hand, a slip, freight, a transfer, Close and a second undo.
  Asking without waiting in plan 1 is right: Void by hand holds the supplied lines before the customer's key.
- Two keys are missing from the table. The writer's triggers take them for a void, after the counter: the asset source (0212) and the bank receipt
  (0199). I found no circle: a deposit takes its key behind the books, and registering an asset waits for no books row. Name both, no new lock.
- Void of a CREDIT note locks the credited records first and the customer's key second; the undo goes the other way. They can stop each other
  before the plan. Nothing is written and the undo reads "try again". Add it to the races, and look at what the person at the credit reads.
- "The original entries by ID" protects nothing: entries never change, and once is kept by the unique keys. If the lock stays, only FOR NO KEY
  UPDATE: a stronger one stops everybody who writes a row that points at that entry.
- Between "fewer than two, no plan" and the posting, a held slip can be released. The second mirror is then refused by the old guard: safe. Test it.

## Unchanged for everybody else
Yes, if 0273 replaces `ledger_entry_planned` and leaves `ledger_write_entry` alone; say so in the record. The branch without mirrors must stay
0272's text, and a mirror plan and an entry plan in one transaction must refuse each other in both orders (test both). An older program never
calls the door and stays under the old guard.

## Is the door clear enough for both trial lanes?
Nearly. No lane needs the kernel. Three lines are missing in the header:
- how to find the stock transaction of an exit (the movement facts by source record), as the door wants that ID and not the slip's;
- which engine calls to make after the plan, in which order (void, then put-back), with which moment, and that both run in the caller's one
  transaction. The journey test should be written so that it can be copied;
- that it is reached directly. Lane B's list has no step that voids or puts back, and `#lockStepList` will not call this door. That lane widens
  its steps, not the kernel. Tell both lanes the same.

## Test first
1. The example with every figure; then the same with the cost account inactive, with today's period closed, and with another day on the put-back.
2. The second press and the payment in between, with the exact sentences of the single undos.
3. A credit note named as the invoice. 4. Void of a credit against the undo. 5. A slip released after it was held.
A control for each: the commit check, the stored ID, the kind of the original, each asked lock, the once-only rule.
## Not checked
I read the void, its triggers and the stock booking; the put-back's own path through the posting service only for its row locks. That the void
engine runs inside a caller's transaction, as Issue does in a list, is not proven until the journey test is green.
