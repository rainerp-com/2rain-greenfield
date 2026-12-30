Verdict: ACCEPT
71b0e895981db481d117bf2f2e17b80627586f47

Read with git only: what is new since 87e501ec12. That is the hand-made parts of the merges 567ccbddd6 and 0a760e90ee, and the lane's own commits. Nothing was run; the counts are the lane's.

**RULE ZERO:** holds. The receipt, the proof, the look and `opens` know no page, type, list or role by name.

## Musts
None.

## What was looked at, and holds
1. **Migration 0414.** Each of the five functions was compared line by line with its newest earlier text: `agent_trail_rows` with 0413, `person_asks` and `person_ask_answer` with 0410, `agent_limits_of` and `agent_limit_add` with 0409. No migration in between writes any of them. No line of anybody is lost. `agent_trail_rows` has one condition more and nothing else. The migrations before it are those of the accepted joins, byte for byte.
2. **The proof.**
   - Message and receipt stand in one transaction. The row of the proof is written before, in its own; it is shown only once the receipt ties it. An act that was refused shows nothing.
   - Once only: a second worker waits for the key and finds the receipt, and the message itself stands under the same key.
   - The receipt and the proof hold the company, the record, the number of people and a digest. Neither the words nor the receiver are in them. No refusal on this road names them to anybody but the chat it was written in.
   - An act about no record is told to its own person alone. The database says so, and the page asks it once more.
3. **The look under a key.** It says "earlier" or "none" and nothing else. "Earlier" comes only when the signed-in person sent that very message in that very company. A key of somebody else, a made-up key and another company all give "none". It writes nothing, so asking again gains nothing. The worker's login, an AI's own login and an automation are refused. The second company was read in the SQL; the test tries another person and an unknown key.
4. **`opens`.** It belongs to a value of any source, and the word comes from that source. A button that a company worded stays as it is.
5. **The three changes since the pause.** Right, and no test is weaker. 99bac57fac names one more test that turns red, and a sentence for it. edf8ac92eb adds the two missing sentences; its change in the test is only how the row is taken apart. 71b0e89598 is record and numbers of files. "Killed at each moment" was taken out of the control `tell-once` before the pause, for a true reason: the receipt now holds the second message back by itself. The test still runs, and also counts one proof for each message.
6. **The three later commits of BOOKS-ASK-1 (3c77403a71).** They go in without a clash. They change no migration, so `agent_trail_rows` stays as it is here. In `session.ts` they add one line, far from the lines of this lane. In `agent-trail-read.ts` they change another part. The cure in `bulk-agent` is the same in both. The number of controls that are counted stays 2688.

## Shoulds
1. **A limit with a number stands in the proof without its number.** `#proveAct` in `session.ts` writes down only `above` (an amount), not `aboveMany`. With the limit "ask above 3", the list then says "Asks first, always" beside "By itself: no limit asked first". This holds for every act of the AI, not only for messages. A proof cannot be corrected later, so cure it before this lands, best together with taking over 3c77403a71. Cure: write the number down as `limitWords` says it ("3 in one chat"), and one test with a limit above a number that did not ask. No new read is needed for it. It is no must, because the list already says of no limit which deeds or records it is about, so nobody can take it for a breach; but the amount is there and the number is not.
2. A test that the look from a second company says "none" would cost one line.

## Traps for the join
- **BOOKS-READ-1 and the two sentences.** It has `agent.noProof` and `agent.proofKept` at another place of the same list in `refusal-words.ts`. Git joins the two without a word, and each then stands there twice. Take one pair out.
- **BOOKS-READ-1 and `session.ts`, two clashes.** In the plan, the branch for an act of the catalogue has to come before the new check for words that an intent does not know, or every message is refused as wrongly written. In `#factsOf`, keep the branch for an act and the new line `const catalog`.
- **The number 0414** is taken on several other branches (BATCH-290 and BATCH-291 go to 0415 and 0419). It has to come after 0413 of the proof, wherever that lands. The names of files move with it in the controls of AI-SEND-1, of ASK-PERSON-1 (two) and of BOOKS-PROOF-1 (two), in two comments and in ADR-0088.
- **Whoever changes `agent_trail_rows` or the four functions of the AI after this** has to start from the text in 0414.
- `ci.yml`, the lists of tests and the pins are made anew by their script, never joined by hand.

## The owner's list
Held against 0414 and against the difference of the database picture: complete, in plain sentences.
- two new columns: who sent a message; "more than so many" on a limit;
- one new function, `person_tell`, for the pages alone. New since the last read: who sent a message can ask whether it went, also after they left; the answer is yes or no;
- five changed functions. New since the last read is `agent_trail_rows`: a person's list also holds what the assistant did for them about no record, and nobody else is told of it;
- one changed guard, one changed rule and two new rules, which act by themselves.

No new table, login or role, and no right on a table. The part "What is different for people" is right too: each message leaves a receipt without its words and without who got it. A message about a record is seen, as a fact, by everybody who may open that record.
