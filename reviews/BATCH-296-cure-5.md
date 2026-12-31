Verdict: ACCEPT
2639fb7c117e3bd49d63f07ec8aa5a530e773bec

Read: 5a676fbbed..2639fb7c11 (two commits) by git only; nothing was run, so that the build is clean and the test is green is not mine to confirm.

## Musts
None.

## 1. RowRuleTrial named in serving-gateways.ts
Right. A type only, nothing else changes.

## 2. 'read' only in an open run
**(a) The explanation is right.** I followed it in the code:
- `#give` puts "read 1" into the queue. Nothing writes the queue before the AI service is asked.
- Stop makes unread 0, the new word makes it 1. The nudge or the beat hears both; `#now` stops the call and forgets the state worked out before.
- The state is worked out again from the store's with the queue on top: "read 1" fits the new word, unread is 0, the run is still stopping. The act is "end", `stopped()` writes the queue and then the end. The end finds unread 0: stopped, and the word is lost.
- With a Stop alone this was already refused (1 is more than 0, `badAmount`) and went the right way. Only the new word made it fit.

**The cure works.** The first look at the state, or the write, is refused as `notOpen`. `#drive` catches it, throws the queue away, reads the run and the talk again and ends the stop. Unread is 1, so the run is open without a worker, and a new hand takes it up with a new signal. The word before the Stop is told as "do not do it", the new one is answered. It takes one refusal: after `discard` the queue is empty and the next act is "end", which notes nothing as read. So the bound of 5 is never near.

**(b) Undo: right.** The deed is in the store before it is done. If the last note is refused, its end is thrown away too, so the step is still under way, is looked up by its receipt and found done. It is not done twice: after the Stop the undo is not among the unread. What gets lost is its card (should 3), as with a Stop alone before.

**(d) Paused: right.** No page writes "paused"; only the worker does, at its limit, with nothing read in the queue. If a person's pause comes one day, the word stays unread and is taken up when it goes on, and an undo done already is told as done, not made again. **Helpers: right.** One that is stopped ends as stopped, also with something unread, as before.

**(e) The test: right.** It cannot wait for ever: 60 seconds at most, and once `hang` was taken up the condition stays true, because "read" is not written while the service thinks. It still presses Stop within about 5 ms of that. The added part changes little: a chat that sleeps is let go in the same write, so "held, asleep, nothing unread" does not come about. The moment itself is not forced, so a green run does not show each time that the queue was full; the unit test holds the rule and is red without it.

**(c) Stored events are folded again, and yes: a chat in which this happened before can no longer be opened.** See should 1. I do not make it a must: these chats exist only where the program runs as the local demo (`composition-root.ts`), it needs exactly this moment, and before the first customer such a break is a new start (ADR-0066).

All 18 control texts that quote a changed file stand exactly once, before and after.

## Shoulds
1. **Ask the new rule when it is written, not when history is read. Best in this batch.** `Journal.open` folds the kept events with the same `applyRunEvent`. "Stop, said, read" of an earlier day is now refused there: `AgentRunUnreadable`, for the person and for the worker, every hour again. The history can be changed by nobody, not even the installer, so it could not be repaired. A new `RUN_STATE_VERSION` does not help, it folds more. Do not let the fold pass over such a "read" either: then a later "done" would not fit.
   Cure: leave `byWorker` as it was and refuse in `AgentRunWorker.add` and `addTogether` (a "read" while the locked run is not open: `notOpen`). `RunHand` needs nothing: its write is refused and `#drive` does the same as now. A test: a kept history with stop, said, read, ended still opens.
2. **What a stopped call cost is lost (older than this batch).** In `#ask` and `#shorten` the worker notes "spent" after a Stop. With "read" still in the queue that note is refused before it is in the queue, so `discard` cannot save it. So the first call after a word, broken off by a Stop, does not count against the chat's limit; since this change also when a new word came. With should 1 done as above it is as it was before for that second case.
   Cure: give `discard` the amount and use it there when the run is no longer open. Do not cure it by writing the queue before the call: then the stopped word counts as given, and the AI is not told to leave it.
3. **After an undo that a Stop overtook, nobody says that it was done**: no card, and the AI does not hear of it (`talk.undone`). Older too. Cure: `stopped()` adds the card for an undo that the look-up found done.

## For the owner's list
Nothing new: no function, right, login or table.
