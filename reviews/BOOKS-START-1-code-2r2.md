Verdict: REVISE
762e7be435461c0b30a42a063ca4a0fb5c0661a9

Slice 2 again, from git only, nothing run: the difference 1372572d47..762e7be435, and the three live ledger functions line by line against main 412a72fd20. Musts 1 and 3 are cured. Must 2 is cured where I named it, and one way to the same harm is still open. That way was there before; I did not name it.

## Must
**"Put back what was taken back" begins the books over papers issued since** (`packages/postgres-provider/src/ready-set-run.ts:955` and `:1237`).
- *How.* What holds a set back is asked only while nothing of the run stands. In taking back, the first day goes first and the accounts after it. If that stops halfway (the server goes away, or an account came into use), there is no first day and some accounts still stand. The company may issue then, on purpose: `ready-set-first-day.test.ts` issues "Tar again" at exactly that point. The page offers "Put back what was taken back" (`ready-set-screen.ts:238-244`). The review finds three accounts standing, so it does not ask; neither does "Go on".
- *Harm.* Example: a bill of 40.00 is issued in between, then the start is put back. The books begin, the bill is in no books, and nothing says so. Taken back to the end and begun again, the same company would have been refused.
- *Cure, in both places, general for every set.* Skip the question only when something stands AND the list of `offered.noneIn` is known to have a row (here: a first day is there). If that list is empty or cannot be read, ask `heldBack`. No set is named by it.
- *Test.* In `books-start-clicks`: a start cut off halfway while it is taken back, one paper issued, "Put back": 422 with the sentence, and no first day. A second case: the yes to putting back is given and cut off before its step, a paper is issued, "Go on" is refused.
- *Control.* The question back to `standing.length` alone.

## The musts of the last read
1. **A carried paper keeps the first day: cured.** The wall asks for any carry-in that is not released (`0408:326`). One function writes these rows, and it takes the company row FOR SHARE, so nobody slips in beside it. It holds for an invoice, a bill and either credit, made new or adopted, and also after one was paid with the other. The test has both papers at 100.00, one voided, both voided. The control takes out only that question and goes red on its own sentence.
2. **"Go on": cured for a yes of which nothing is done.** Test and control red for their own reason (200 instead of 409). The rest is the must above. Between that question and the first step lie moments in which a paper could still be issued; the plain button has always had that.
3. **The owner's table: cured,** but for should 1.

## Shoulds
1. **The owner should hear of one refusal that is new** (`BOOKS-START-1.md`, "FOR THE OWNER"). The three sentences say what is allowed now. The other way round: on main a company with no entry at all may move its first day although a month is closed, a bank statement is begun or stock that is kept in the books has moved. From the join that is refused. It is right so, but the record lists only what opens up. One sentence.
2. **A late "Go on" after the run was put away says "It was taken back"** (`:1225`, `overNow`), where no older run is there. Nothing was ever done. Harmless; "This was put away" would be true.
3. **Still without a control,** and said so in the record: stock, `once`, the savepoint. Fine for slice 3.

The other shoulds of the last read are taken, and rightly. **Should 5 was my mistake:** `customer_credit` stood in the set all the time, and its kinds are those of the ledger. Leaving the lock of the bank statement alone is a fair choice, and it is said.

## Does the cure bring anything new that is wrong
- **Opening balances twice or half:** no. The day moves only when every carried paper was voided and every day, account and currency is at nothing. A paper voided and carried in again is one entry.
- **A begun run put away while something of it stands:** no. The database counts what stands under the lock of the set (`0408:244`). A step under way holds that lock until its commit, so it counts as done; a step that comes later finds another revision. What is done has its test and control.
- **Another company's run or account:** no. The run is found by tenant, environment, company and set; the paper that was brought in is matched by company, type and record.
- **A right too wide:** no. Putting away asks every right of the set and of that run, and a person. It may put away another person's yes of which nothing is done; that is meant.
- **A posting without a yes:** none. **RULE ZERO:** kept; the page and the runner still know no set, and the button stands on every set.
- **Revisions that count on from run to run** close the old page for every button, not only for "Begin again".
- **"An account is switched on by a company whose books are there"** opens nothing. It is the test: it now gives that company its row in the ledger, still without a first day, so the refusal is asked of the right condition. Switching ON without a first day stays refused for everybody. Switching OFF is for whoever may set up the books of that company, by a yes, one account at a time, and only its on or off and its name change.

## The three live functions, against main
**No posting calls any of them.** `ledger_write_entry`, issuing, voiding, carrying in, payments, closing and reports are not touched. Main and this branch have the same rights, owner and settings on all three.
| Function | What differs, line by line | For whom |
|---|---|---|
| `ledger_set_books_start` | Reads the company row it already locked. Before: any entry refuses. Now it refuses for an entry that is not an opening (or reverses one that is not), for a day where an account and currency is not at nothing, and for a carried paper not taken back. New: with no such entry, a change of the day is refused after a closed month, a begun statement, or once stock is kept (never off) or has moved (never moved). | Only who presses "Set books start" |
| `ledger_apply_books_start` | One line: a day said as JSON null takes the first day off. Left out, empty or misspelt is refused as before. | The same |
| `ledger_apply_account_put` | One condition: without a first day, "active: no" over "yes now" is let through. With a first day every press does what it did. On main no company can have accounts and no first day, so this is met only after a first day was taken off. | Only who presses "Put account" |

**In plain words for the owner.** Ordinary posting does nothing differently, and a company that leaves its first day alone notices nothing but a longer sentence when it tries to move it over an entry. New is that whoever may set up the books can correct a wrong first day, or take it off, as long as nothing is in the books but openings that were completely taken back, and can switch accounts off after that. New too is that the day can no longer be moved once a month is closed, a bank statement is begun, or stock that is kept in the books has moved, even if nothing is booked yet.

## Does the record say what is true
Yes, but for should 1, and with the must above "asks what holds the set back as long as nothing of the yes stands" describes the gap. "Two people at the same moment" and "a first day taken off in the real sign-in" are named as not checked.

## For the joiner
- The notes at the end of the last report stand: `takenSavepoint` in `triedInRehearsal` (`act-savepoints.test.ts` on main goes red otherwise), the first free migration number after batch 291, the pins and the snapshot anew.
- `CLASSIFIED`: this slice now adds 7 to slice 1 (2684 to 2691); count up from main.
- `OO-1.expected-red.json` has two more cases to keep.
- The owner's yes to the live changes comes before the join.
