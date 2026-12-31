Verdict: ACCEPT
322fb333618ad942267944150991a796bf31e8af

Read: 2639fb7c11..322fb33361 (two commits) by git only; nothing was run, so that the tests are green and the controls red is not mine to confirm.

## Musts
None.

## RULE ZERO
Kept. Only the platform's own worker for chats and the two adapters are touched; no type, page or company is known by name.

## The five points
1. **Stop while the money is reserved: right.** The signal is asked again after the reservation, which is settled at 0 before the error goes up. Nothing can come between that look and the call. If the settling fails, the reservation counts in full, as before: never too little for the company. What the chat itself counts is should 1.
2. **The second adapter: right.** It asks before it listens, and sends nothing.
3. **"Read" after a Stop: right, and old chats open.**
   - The fold is as it was before 2639fb7c11, so "stop, said, read" of an earlier day opens, for the person and for the worker.
   - `add` and `addTogether` ask on the locked run, before anything is written. Every "read" of the worker comes through these two.
   - A queue with "read" that fits the new word is no longer refused when it is noted, but when it is written: `stopped()` first calls `fresh()`, that writes the queue, it is refused, `discard` throws it away. The new word stays unread and is taken up. One refusal is enough, the bound of 5 is not near.
4. **What a broken-off call cost: counted once.** An amount is either in the queue or in `#spentBeside`, never in both: `note` adds to the second only when it throws, and then nothing of it went into the queue. All who note an amount (the question, the summary, the hand-over) let the refusal go up to `discard`. `#spentBeside` is emptied only after the amount is written.
5. **The undo that a Stop overtook: told once, done once.** The card is written in the same moment as the end of the run, or not at all. `#undo` writes its own card together with the end of the plan, so `stopped()` never finds a plan that is still open and already told. It needs a deed that was found done; nothing is undone here. The AI hears it with the next word, and the page that waits gets "undone" where it got "Not undone" before.

A process that dies in between: before the card, the deed is looked up by its receipt and told by whoever comes next; after it, the plan is over. Only an amount not yet written is lost, as the record says.

The original text of all ten controls that name a changed file stands exactly once in it.

## Shoulds
1. **A question that never went out still counts against the chat's own limit.** `limitedModel` settles 0 for the company and throws; `meteredNext` (`metering.ts`) sees a signal that is off and charges the chat the estimate of the whole input. Same when the Stop comes while the sign-in is asked again just before. So "nothing is charged" in the record is true for the company, not for the chat. Too much and never too little, no money of the company, and older in part: therefore no must.
   Cure: throw an error of its own when nothing was sent (beside `SpendCapReached`), and let `meteredNext` charge nothing for it. A test with `limitedModel` under a `SpendMeter`: after a Stop in the reservation `meter.usd` is 0.
2. **`discard` can still lose the amount in the queue.** It empties the queue first and then talks to the database twice. If one of these calls fails, the part from the queue is gone, while `#spentBeside` stays. Older for the queue. Cure, one line: put the sum into `#spentBeside` before the queue is emptied, and write from there.
3. **Two Undos of the same change at the same moment (older than this work).** `undo()` in `assistant-runs.ts` looks whether the chat rests, and writes later without asking again. Two tabs can both get through. The card of the first takes both words out of the talk (`run-talk.ts`, `case 'card'`), but only one is counted as read: one stays unread that nobody finds. The worker then goes round without end (`#rest` is refused because something is unread, and it begins again) until somebody presses Stop. The new card in `stopped()` can do the same if the second one is written after the Stop, but that needs a far rarer moment.
   Cure: ask `still(run)` on the locked run, where the word is written (`runs.add` takes a function), and answer 409.
4. **The test of the cost has no upper bound.** "More than an answer" stays green if the amount were counted twice. Compare with the estimate of one call, or count the "spent" events above 0 after the Stop: exactly one.
5. **A comment came loose.** "By the worker that holds the run, now." in `agent-run-store.ts` belongs to `workerEntries` and now stands above `mayRead`.

## For the owner's list
Nothing new: no migration, function, right, login, table or setting. Nothing is opened.
