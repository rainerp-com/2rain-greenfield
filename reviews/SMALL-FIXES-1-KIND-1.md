Verdict: ACCEPT
f67e890e9a95dcbd9e755a57b01d60316899b905

Read by READ-SMALL-FIXES-1-KIND, 31 December 2026, by git only: the change from 447ddddcf2. Nothing was run; where the record says a test or a control ran, that is its writer's word.
In short: the second booking is refused where every single Hold is written, in its own transaction, and nothing of it stays. No right is widened. What the record does not say is that one use that works today ends with it (S-1), and that a hold whose time has run out can still stand in the way (S-2).

## Musts
None.

## What was looked at
- **RULE ZERO.** The two slots are found by the pick (`chooseUnit` and its `names`) in the released catalogue, and "is a line" by the stored links. No type, trade or role by name.
- **Lines.** `eitherSlot` answers nothing for a line, so a line keeps both. It is the same `isLineType` as the older refusal of more than one.
- **Exchange, hand over, return, confirm, other hours, choose.** None is a `hold`, so none is asked. Choosing takes one off the asking and books by name in one statement of work, as before. If a company has taken "ask by kind" away, there is no active pick and nothing is asked.
- **Two at the same moment.** `booking_apply` insists on READ COMMITTED and locks the owner's cursor before it writes. The question comes after it as a statement of its own, so the second person waits and then sees the first one's booking. By name and by kind share that one cursor. One goes through.
- **What a refused Hold leaves.** The refusal is thrown inside the transaction: booking, history, receipt, event and the use of the approval go back together. The lists of the press are settled after it, so they are not reached. A Hold moves no stock. The approval was written before, on its own connection, as for every refusal; it stays unspent and is bound to this person, this key and this input.
- **In a list of steps.** The savepoint holds a read only, so no row gets another writer than the transaction. In a list that is kept whole the refusal ends the whole list.
- **A press twice.** The first answer comes back from the receipt, then the question is asked again. After a Hold that went through, only one slot is live, so the same answer is given. Only a record that holds both from before could be told "Nothing was held" on a repeat; that is rare and changes nothing.
- **Without the right.** `booking_owner_live` asks for the right to read the record and the right to see its bookings. Without them the Hold goes on as today and nothing is said. The sentence names no thing, no hours and no person.
- **The page.** "How many" is sent as 1 and stands in the review; the other line is sent as empty. A page that was open before still meets the refusals of the engine.
- **Controls.** The four each change the line they name, and the test has a sentence of its own for each. No migration, function, right, login or table: the diff has none.
- **Join.** `git merge-tree` is clean on main and on BATCH-303 as they stand now. No control here aims at a migration, so CLASSIFIED does not move.

## Shoulds
- **S-1. One use that works today ends, and the record and the sentence do not say so.** A job has a jig by name until Friday, handed over or confirmed, and asks for one of a kind from Monday. Today that goes through, and the pick goes through too once the first is back or over (unless the role is billed by its use). Now the asking itself is refused until then. That fits "one of a role at a time", since a second one by name is refused today as well, so it is no must. But the record says the pick was refused "until one of the two was cancelled": add "or was over". And a thing that is out can be neither "said" nor cancelled: let the sentence add "or wait until it is back".
- **S-2. A hold that has run out still counts.** `booking_live_answer` gives every row in state `hold`, also past its deadline, until something ends it. A Hold by kind locks the kind and not its members, so it does not end a lapsed hold by name; and where the deployment has not named the job `bookings`, nothing does so by itself. The person is then told the job "has one already" though the hold is over. Pressing Cancel ends it, and a second one by name meets the same today. Cure, without a migration: in `refuseBoth` leave out a `hold` whose `deadline` is not after `asOf`, and a `confirmed` one whose `agreed.end` is not after it; both stand in the answer. One test with a short hold.
- **S-3. The record is wrong about a company's own button.** It says such a button "still shows the boxes its owner gave it". `taskOfPopup` keeps the input's own ID and the step's path, so `needlessInputs` finds it there too and leaves the boxes out. That is the better behaviour: put the sentence right, and hold it with one line in the test, which has own buttons already.
- **S-4. No test holds the person who may hold but not see the bookings.** It is the one branch with a savepoint. `withoutBookings` in `kind-count-world.ts` shows how to take the right away.
- **S-5. Two more ways round, for the record.** A group that holds a member by name on a job that has asked by kind is named there already. Not named: a list of steps that first holds by name and then cancels the asking is refused at its first step now; the other order works.

## For the owner's list
- A record without lines takes one thing of a role at a time. If it has one by name it cannot ask for another by kind, also not for a later week, until the first is back, over or cancelled. On the lines of a record both stay possible.
- Nothing is opened, and nobody gets a new or wider right.
