Verdict: ACCEPT
d3c2e8acd9ecca686aa1d780b959aa459bfe510c

Read: 322fb33361..d3c2e8acd9 (three commits) by git only; nothing was run, so that the tests are green and the controls red is not mine to confirm.

## Musts
None.

## RULE ZERO
Kept. Only the platform's own worker for chats, its meter and its store are touched; no type, page or company is known by name.

## The five shoulds of the first read
1. **A question that never went out: cured, and nothing that went out goes free.** `NothingWasAsked` is thrown in two places only, both in `limitedModel` and both before `adapter.next`. Between the second look and the call nothing can come in. `meteredNext` lets that one error pass uncharged; every other error after a Stop is charged as before, also one that is called `AbortError` too, for the class is asked and not the name. Attempts before it in the same question keep their amount (`#untilAnswered` adds them up). Settling at 0 for the company stands as it was.
2. **`discard`: cured for one failure.** The amount goes beside before the queue is emptied, and is set to 0 only after it is written; it cannot be in both. The second `discard`, in `#drive`, writes it. What is left is should 1.
3. **Two Undos at the same moment: cured.** `add` calls the function on the locked run, and writes in the same transaction. The first word makes the run "working", so the second is refused, and nothing of it is written. The refusal takes its listener away and answers the same 409 and words as before.
   - The second comes only after the first is wholly done: the run rests again and the word is taken. The change is not made twice: `session.undo` finds it done and says so again; the word is read with its card, and the chat rests. The card stands twice, no more.
   - An Undo while a Stop is under way: "stopping" is not at rest, so it is refused. That closes the rarer moment of the first read.
   - Something said in the same moment as an Undo: whichever is written second is judged by the first. Undo after a word is refused; a word after Undo is read after it.
4. **The upper bound of the test: there**, against the estimate of that very call, and a control that counts twice.
5. **The comment** stands above `workerEntries` again.

The original text of all eleven controls of STOP-CALL-1 and STOP-CALL-2 stands exactly once in its file; so does that of every other control that names one of the changed program files.

## Shoulds
1. **"Kept until it is written" is true for one failure, not for two.** `#drive` tries `discard` a second time at once, without a pause. If the database is still away, the hand is let go and the amount with it: the chat's own sum is too low by that call. The company's money is settled apart and is right. Older than this work and better than before, therefore no must.
   Cure: keep the amount in the worker by `runId` and give it to the next hand of that run; or say it under "Not covered" in the record, where today only the opposite case stands (written twice).
2. **The comment of `meteredNext`** has one line of twice the width after "(unless it never went out)". Break it when the file is next touched.

## For the owner's list
Nothing new: no migration, function, right, login, table or setting. Nothing is opened.
