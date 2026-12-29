# CLOSE-LIST-1: "ready before", a list that holds back a step until it is empty

Status: DESIGN
CI tier: pull request
Branch `packet/CLOSE-LIST-1` from main b4d5630f7. Critical: the close, a migration (0430, provisional; it stands at the next free number until the join). Invented names and amounts only. No PR, no full run.

**For the owner first: new functions and rights. None is taken as given.**
| Function (login `north_star_runtime`) | Does | What it asks inside |
|---|---|---|
| `platform.ready_before_keep` | writes what was asked at a press, and the reason of whoever went past | the release that is live has this check on this press; the press is this very transaction's; going past is allowed for that check; a reason |
| `platform.ready_before_past` | reads the reasons that were kept, for the list of them | the sign-in's own customer; one company; the block has asked the right to the press's records before |
No new login, role or table grant. Nobody gets a right: going past needs the right to the press itself, and a check that allows it.

**A company adds this by** putting "ready before" on any press or move, with checks and items of its own, **sees then** what is still open, who has it and until when, **and without it** the press works as today.

**RULE ZERO.** Blocks: any saved list, a company's own record type, the press. A company does it in Customize without us, on a type we never heard of. No engine learns of a list, no list of an engine.

## What is there, and what is widened
| Shared thing | Today | Becomes |
|---|---|---|
| `record-fact.ts` | 17 facts of one record | an 18th, `listEmpty`: "this list has no rows" |
| `engine-sources.ts` | lists of engines and of records, with the rights each rests on | read as it is; one new source: "Gone past" |
| the design | a rule on a move (`guardMove`): four at most, never taken off, only a move | `readyBefore`: per press, up to 12 checks |
| new kind `declareReadyBefore` {press, checks} | - | writes the whole list of one press; an empty one takes it off |
**Why a new kind.** `guardMove` binds every move into a stage and cannot be taken off; the close is no move and has no stage. Widened to that, it would be a second kind under the old name. The fact itself is one, in the one table, and answers both. **`guardMove` does not offer it**, so there are never two ways to say the same.

**Items need no block.** An item is a record of the company's own type with a person, a day and a file; "Done needs a file" is `guardMove` (`filesGiven`) today. The check is the saved list "Not done yet". So (b) of the brief is (a), with nothing beside it. Items that come back are made by START-1; nothing here has a clock.

## A check
| Part | Says |
|---|---|
| `list`, `view` | a saved list of the company and one of its tabs. An engine's ready list is saved first, by the press that exists. The tab's own condition says what counts ("Difference is not 0.00") |
| `until` | a day of the rows: only rows up to the day of the press count. A row without a day counts always |
| `who`, `due` | which columns are told beside each open row |
| `mayPass` | whether it may be gone past; without it, never |
The day of a press is the day it asks for (the close: `date`), said once by the engine beside its capability; else the company's today.
Offered are lists whose rows can be read whole inside the press. Not offered, with the reason in words: a list "of mine", one that answers typed words, and one its engine works out in a step of its own (`ownStep`).

## Where it is asked: one place
`askReadyBefore(client, press)` is called from two points and from nowhere else:
1. **Every move, by any road**: the one state writer, where the conditions of a move are asked today, under the record's lock. A linked step, a workflow, a ticked list and an approval all pass there.
2. **Every other press**: `PostgresTrustService.executeIdempotentAcceptedMutation`, the one door of accepted writes, after the press has done its work and before anything is kept. A refusal rolls all of it back.

**The close** goes through 2. `ledger_apply_books_close` runs first and unchanged: it takes the company's row FOR UPDATE and refuses all it refuses today, in its own words. Then, in the same transaction and under that lock, the lists are asked. Nothing of the close is edited, and **LOCK-PARTS-1 has one place to ask: `askReadyBefore`, given the press, the company and the day.**

**A second wall, in the database.** A deferred trigger on `boundary_lock_events` (the row each close writes): at commit, the press of that row must have an answer kept in this transaction for every check its release has, each empty or gone past. A road that forgets to ask cannot close the books.

## Two people
| At once | What happens |
|---|---|
| A closes, B posts the bill | B holds the company's row shared, so A waits, then reads B's bill as posted. If A was first, B waits and is refused: the month is closed, as today |
| A closes, B makes a new draft in that month | drafts take no lock. Committed before A asks: A is refused. After: it is a draft in a closed month, as today, and cannot be posted there |
| A goes past, B changes the list | the yes carries the fingerprint of the rows shown. Other rows: refused, "it changed, look again" |
| A presses twice | the form's key counts once; the answers are kept once |

## Going past
- Only where the check allows it, by a signed-in person who holds the right to this press, with a reason (1 to 500 characters). A workflow, a linked step, the assistant and a company's code can never go past; for them the check refuses.
- It is part of the yes: input `readyPast` = check, fingerprint, reason. The press's confirmation covers it. It is no step before, so a reason without a close is never kept.
- Kept for ever, append-only: who, when, which press and record, the day, the check's words then, how many rows were open, the reason. The source "Gone past" lists them; it stays when the check or the whole block is taken off.
- A list of more than 1,000 rows cannot be gone past: nobody has read it.

## When it cannot be known, it refuses
| Case | What the person reads |
|---|---|
| rows are open | "Close books through waits. Not in the books yet: 1 open (Paint, 3 May). Not matched with the bank: 1 open (Monthly fee)." All checks at once, three rows each |
| this person may not read all of the list | "“Wages to check” could not be looked at: you may not see all of it. Ask somebody who may." No number, no row, not whether it is empty |
| more rows than the source allows, or over 5 seconds | "… is too large to look at in one go. Narrow the tab." |
| the list or its source is gone | "… is not there any more. Take the check off in Customize, or put the list back." |
None of these can be gone past. "All of it" means every part of the source, every record (not only the person's own), and every column the tab goes by. The rights are asked before the transaction, by the one function lists use; inside, the policy version must still be the same.

## What a person sees
- **On the confirmation of the press:** each check with its number, its first rows with who and until when, a link to the list, and where allowed a box "Go past it, because …". A check that stands without a box: the button is not offered.
- **On the page of a record:** the source "Ready before" of one record, a part the company places: per press what is open, who has it, until when. Nothing appears by itself.
- **The assistant** reads the same words when it proposes the press.

## In Customize
Choose the press (the presses of a type, its moves, a company's acts), then the checks: list, tab, day column, who, until when, may be gone past. The approver reads each as a sentence. The same change sent with fewer checks takes them off. Two people changing the design: the ordinary rule of drafts.
**The design changes under it.** Taking off a list, tab or column a check goes by is refused and names the press. Changing the tab's condition is said to the approver: "“Close books through” waits for this tab."
**Closed in the real sign-in:** the kind stands on `STAFF_KINDS_AFTER_OWN_REVIEW`, and in the database's own list. The assistant's first call has 16,384 bytes: the kind is paid for with shorter words elsewhere.

## Rights and companies
One company per press, that of the record. The rows are read under the person's own rights and that company alone. A second customer has neither the design nor the rows. The table has row security by customer and no grant to anybody.

## What it costs
One statement per check, counting to the source's limit, no page and no sort. A list of records counts in its own table, to 200,000 rows. Measured on 100,000 rows with 1 open and with all open: under a second each, in the record. The close holds its row for that long at most 12 times; a check has 5 seconds, then it refuses.

## Slices
1. The fact, the reading inside a transaction, `askReadyBefore`, the table and its two functions, the wall. 2. The kind, the form, the approver's words, the assistant. 3. The confirmation with reasons, the two sources. 4. The proofs.

## Proofs
- The brief's four, on PostgreSQL: the close with one draft bill and one bank line; past one with a reason; a made-up type; 100,000 rows.
- What closing refuses today is refused first, in the same words. A company without it has the same pages, byte for byte. Taken off, the reasons stay.
- Controls, each seen red: the fact passes what may not be read; the fact passes "too large"; past without allowance; past with other rows; the wall; a second company.

## Left out
- Reading a list as it stood on an earlier day: a check knows now, and `until` cuts by the row's own day.
- A due day of an item that sends a message (START-1 and reminders do that).
- Sign-off of an account (LOCK-PARTS-1).
