Verdict: ACCEPT
87e501ec12f01524da76c0eaefe4c35450605ff5

Read with git only, as the difference from 24ca2bebca: the read of the design and its cures, the record, 0409, the code, the tests, the controls. Nothing was run; the counts are the lane's. Slice 1 is messages to colleagues inside the program and limits with a number. No email is in it.

**RULE ZERO:** holds. One entry of the step catalogue on any list or record, placed, worded and taken off in Customize; the AI plans the same entry by its name and its engine does it. The tests stand on made-up types.

## Musts
None.

## What was looked at, and holds
- **Once.** The message stands under the key of its step, one row for each key; other words under the same key are refused. After a stop the engine is asked whether it went. Killed at each moment in the test, one message each time.
- **Whose name.** The sender is always the signed-in person. "The AI, for ..." is written only under the key of a writing step that the worker began in that very chat and that has not ended; the caller's word is not enough. This is the design's must 1 for this slice.
- **To whom.** Only somebody who works in this company today: asked when it is planned and again in the database when it goes. No robot, nobody who left, no other company, not oneself.
- **What the receiver may not see.** All receivers are checked before anything is planned, and figures again right before each message goes. A record that the receiver may not open is not named to them.
- **Limits.** The number adds up over the chat and those it opened, under the lock that amounts have; a yes covers only the number on its card; a limit set after the plan still holds. A job counts with all its records.
- **Rights.** The worker and an AI's own login cannot call `person_tell`. Behind the real sign-in it says "closed".
- **The rulings.** All three are about email and stand in the design for slices 2a and 2b: a tenth of the day stays free; the same to the same address within 24 hours asks a person, in a column that the company changes or switches off; after "unknown" a person always looks, also when the hours are off. Nothing of them is built yet, and the record says so. The code read of 2a and 2b has to look at them.
- **Controls.** Four of its own and two of ASK-PERSON-1, each red for the reason it names.

## Shoulds
- If the person whom the AI works for loses their last role here after the message was written and before its step is looked up, `person_tell` refuses the look as well (`agent.unavailable`). The step then cannot be settled. Let the look under a key answer for whoever sent it, or end the step as "unknown". What the worker does with that refusal was not followed to the end.
- "Never sign as them" is only told to the AI in this slice. The list says "The AI, for ..." beside the words, so nobody is misled about the sender; for email it has to be a check, as the design says.

## Before the pull request
- `workflow-proposals-clicks` is red ("the owner takes the workflow off again by clicking"), by the record since ASK-PERSON-1 and not by this lane. Somebody has to decide whether an empty part goes from the page or the test changes; it would stop the full run.

## At the join
- **Number:** 0409 is taken on AI-JOIN-1 (`agent_limits`), and BOOKS-ASK-1 goes to 0413. It has to come after 0413, and the names of files in its controls and comments follow.
- **Whole functions written again:** `person_asks`, `person_ask_answer`, `agent_limits_of`, `agent_limit_add`. Compared: AI-JOIN-1 has the same text as the base here, so no line of anybody is lost. The two controls of ASK-PERSON-1 have to point at the new file.
- **The proof of BOOKS-ASK-1:** a message leaves no receipt of the gateway, so it would stand in no list of what the assistant did. Decide it at the join (see that review).

## The owner's list
Held against 0409 and complete, in plain sentences:
- two columns: who sent a message, and "more than so many" on a limit;
- one new function, `person_tell`, for the pages alone: it puts one message into the list of one colleague, and says by name who there is to write to;
- four changed functions: messages stand in a person's own list; they can be marked as read by that person; an owner may give a limit a number (the old form of that function goes); the number is read;
- one guard and three rules that act by themselves: never a robot on either side, only the receiver can have read it, a number never beside an amount.

No new table, login, role or right on a table. New for people: everybody of a company can see the names of its other people when they write a message, and a message cannot be taken back.
