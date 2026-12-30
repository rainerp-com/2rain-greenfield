# CHOICE-MEMORY-1: it remembers what was chosen

Status: BUILT (both slices: the engine, and the list with "forget")
CI tier: pull request
Branch `packet/CHOICE-MEMORY-1` from 8533dff33 (BATCH-288). Critical: rights, company separation, two migrations. Design read: REVISE at c7702e00f, all three musts and the shoulds of slice 1 taken. Code read: REVISE at 27891ef349, all three musts and the first should taken; ACCEPT at fa38b65abe, its three shoulds taken. Nothing is left to do here; FIRST-GUESS-1 may merge.

**A company adds this by** saying on a field "start from what was chosen before when ... is the same", **sees then** the earlier choice filled in, with how often and when, **and without it** the field is as before.

**RULE ZERO.** Block: "What a field starts as" (`declareStartingValue`), widened by one source. A company sets it, changes it and takes it off in Customize on any record type or line, by hand or by the assistant's draft. No code names a type, a field or a page.

## The one function other engines call (BANK-MATCH-1, BILL-IN-1)
`operationGateway.proposeChoices(view, { entityId, fieldId, company, same })` gives, for each entry of `same`, `null` or `{ value, times, more?, last, by, onlySuggested }`.
- `same` is a list of questions. Each holds, by the ID of every field the rule goes by, its value; for a line also those of the record above it. No record is needed. Many questions are one read.
- It answers with the rights of `view`, so it cannot be called without somebody's. A run without a person has those of its own role; show its proposal only to who may read the type.
- It writes nothing and confers nothing. `onlySuggested`: the company lets a person decide.
- It answers only for a field that has such a rule. For "text has RENT" the record made from a bank line must keep the line's text in a field: the memory sees what stands on records (for BANK-RULES-1).
- No fact in `record-fact.ts`: a yes or no would tell what somebody may not read (must 3).

## For the owner: new rights, tables, functions, logins
- **New table** `platform.choice_memory_forgotten`, migration 0409 (number for the join to give): company, field, a fingerprint of the values and of the choice, up to which change, when, by whom. No value in words.
- **New right of a login:** `north_star_runtime` may SELECT and INSERT there, by tenant, environment and signed-in person. Nobody may change or remove a row.
- **Who may forget for everybody:** whoever sees all records of the type and may change the field forgets a choice for the whole company; for a type every company shares, for all companies, with the right in one of them.
- **No** new function, login or right of a person. One index, `trust_business_change_documents_newest_idx`, migration 0408: every accepted change of every company writes one row more to it.

## Chosen, checked, filled in
| | Words on the record | Counts | Can be the newest |
|---|---|---|---|
| A person gave another value, or there was none to propose | Chosen by a person | yes | yes |
| A person saved what was proposed, or typed the same | Checked by a person | yes | no |
| The program filled it in | Filled in by the program, not checked yet | no | no |
| Nothing found, or not shown to them | Not filled in | - | - |

- What the assistant (a chat too, which signs as the person), a timed step or a flow wrote is nobody's: "Filled in", until a person saves it. One rule, by who signs and by the way in, for the words and for the count (`writerOf`, `WRITER`). With a person's approval named on the change, it is checked.
- The form says what it had proposed. That value saved is checked, also when somebody corrected the choice in between: the correction stays the newest, for a yes/no too.
- The words are the same whether older records were behind them or not. How often, when and by whom is told only to the person who asks; the name goes by the rule of the record's History.
- A person says yes to a filled-in value by saving the record's form with it.

## What is proposed
The newest choice of a person among the records of this company with the same values that the asker may open. Not counted: archived records, stages the company names, an empty "same" field (then nothing is proposed). Passed over: a retired choice, an archived or unseen linked record. Drafts count. Only a change that gave the field, or its words, another value counts: a form sends all fields, and what nobody touched is no choice. A corrected old record is the newest one. If nobody ever chose but somebody checked, the last checked one. Order: `stored_order`, the order the changes were stored in (`recorded_at` is told by two clocks), then the record ID.
Where nothing is found, or the asker has no right, the company's next place is asked, exactly alike.

## The list and "Forget"
"What was chosen before" (`northstar.choices:source.remembered`) comes ready in Customize, for any list, report or part of a page: field, when what was the same, what was chosen, how often, last, by, proposed next. It is counted by the function that proposes, so list and form cannot disagree. What was forgotten, or written by the program alone, leaves before the rows are counted and cut; one too far back stays and says so.
- "Forget" beside a row says first what it will do and what is proposed then, and after the yes what it forgot. No record changes. Chosen again later, it counts again from there.
- It counts for everybody, so it takes the right to read the type, the field, every field it goes by and the lists its links name, no records kept from the person, and the right to change this field. Chosen again since they looked: nothing is forgotten, they look again. A type every company shares has one memory; its review says that it counts in every company.
- Without the right to a list that a link names, the row is not there and the list says it is only a part.

## Where it works
- **Form**, and the document editor with its lines: shown first, marked, saved by the person. Emptied after it was seen, it stays empty. Opening a form asks nothing.
- **A button, a step, a file, the assistant:** filled in and marked. With "only suggest" it stays empty.
- A link or field that decides something, and the account of a bill's line, can only be suggested. A line goes by the record above it, also while that is not saved yet.
- **Also cured:** a rule of this kind that was taken off left its own field ("... comes from") as an empty box on the form. The form no longer asks it. This was so for every such rule before.

## Cost
Measured with 200,000 records and as many changes of one type, on this machine, middle of the runs:
- A change costs about 0.02 to 0.04 ms more for the index (20 MB). Opening a form asks nothing.
- The list: 14,003 choices, a page of 100: 0.9 s. Since the cures 28,006 choices take 1.8 s, where the code before them takes 1.4 s side by side. More than 50,000 choices: nothing is shown and the list says that it is too much at once. Records the program made before the field remembered are looked at again for the list, now in portions of 50,000. Measured with 60,000 of them in 2,000 groups, both side by side: 2.4 to 3.3 s, before 13.6 to 15.1 s. All the looking up of a list, its words too, has the 5 seconds every list has; after them it shows nothing and says the same sentence. The step that is running is ended first.
- A press where nothing is the same: 19 ms. With 1,900 records the same: 80 ms. With 100,000 the same, used just now: 26 ms. By a text, which has no index: 101 ms. A save: 58 to 61 ms. 500 different texts asked together: 0.7 s. **Worst case:** 100,000 the same, whose changes are all older than the newest 50,000: 0.9 s, and nothing proposed.

## Tests
- "Done when": `test/postgres/choice-memory.test.ts` (11), on Slips, a type made in the test. Rights: `choice-memory-rights` (3). File: `choice-memory-file` (1). Clicks in a browser: `choice-memory-clicks` (7 steps, one with a yes/no, one in the document editor with a line), with the form before and after compared letter by letter. Unit: `test/unit/choice-memory.test.ts` (8). List and "Forget": `choice-memory-forget` (5), one of them takes each list away in turn.
- Controls, `test/evidence/CHOICE-MEMORY-1.expected-red.json`: 14, each broken, seen red for its reason, put back. One (`other-company`) was not caught at first; its test was made sharper. Older controls whose text moved, same claims: `link-start-asks-no-right`, `pla-told-to-a-role`, `read-scope-tick-not-the-cost`.

## Gates
Run on this machine, nothing on GitHub:
- Typecheck of both projects, eslint, prettier, `check-expected-red`, the shared lists: clean.
- Slice 1: 32 neighbouring PostgreSQL files, 186 of 186; after the last small change the 17 nearest and the unit file, 86 of 86. 98 nearest unit and architecture files: three reds found, cured, run again. Slice 2: all five `choice-memory` PostgreSQL files, every architecture file but one, and 45 unit files of sources, buttons and starting values: no red but the ones below, 743 of 743 in the unit files. Red here for this machine's sake, not judged: `test-lock-observability` (left out in slice 2) and architecture 401 (need a user who is not root), 106 to 108 (need real Docker), 34 (short git history).
- Cures after the code read: both typechecks, eslint, prettier, `check-expected-red`; the five `choice-memory` PostgreSQL files, `link-start`, its clicks and rights, the unit files of both and of starting values, `general-blocks`: green. The four new controls and `assistant-beats-a-person` (its test moved) broken, seen red for their reason. After the last read: both typechecks, eslint, prettier, `check-expected-red`, the shared lists; the five `choice-memory` PostgreSQL files, the clicks of `link-start`, the 38 unit and integration files that touch the form or these rules (803 of 803), `general-blocks`. In `repository-hygiene` 13 of 14: the test of the matrix lock needs real Docker. The new tests were seen red on the code before; control `choice-memory-forgotten-row` broken again, red for its reason.
- **Not run:** the full CI, a real model behind the assistant, a real sign-in, "Forget" pressed in a browser (it is pressed through the server's own way in).

## Limits
- Where only types that every company shares remember something, the list does not come ready: a page has to stand in a company.
- A link that was filled in cannot be said yes to; it counts once somebody sets it to another record. What a button copies into the field counts as the choice of the person who pressed it.
- In a file, a choice made in an earlier row is not proposed to the later rows of that same file: the file asks once.
- A habit whose last use is more than 50,000 changes of its type back is not found where more than 2,000 records are the same.
- An address, a date with a time and an amount whose record names its currency are not remembered. A field that must be filled in cannot be left blank on a form, so nothing is proposed there.
- A person's yes to the assistant's plan in a chat names no approver on the change: not checked until they save the record. More than 2,000 equal lines made together with their record have no change of their own and are not found. One page that read this list for two companies at once would mix the rights of the two; no page does.

## Test it yourself
In the local demo, as owner, in Customize: add the record type Slips with Place and Reason. "What a field starts as", Reason of Slips, "what was chosen before", tick Place. Approve, Activate now. Make two slips with Place "Yard" and Reason "Repair". Make a third with Place "yard" and Reason blank, press Save: "Proposed: chosen 2 times before". Choose another reason and save; the next slip proposes that one. Then add the ready list "What was chosen before" and press Forget beside a row.
