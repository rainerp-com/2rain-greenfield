# CHOICE-MEMORY-1: it remembers what was chosen

Status: BUILDING (slice 1 built, last gates running; slice 2, the list with "forget", follows)
CI tier: pull request
Branch `packet/CHOICE-MEMORY-1` from 8533dff33 (BATCH-288). Critical: rights, company separation, one migration. Design read: REVISE at c7702e00f, all three musts and the shoulds of slice 1 taken.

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
None in slice 1. One index: `trust_business_change_documents_newest_idx`, migration 0408 here (0423 in the brief; the stream has to be without gaps, the join renumbers). Every accepted change of every company writes one row more to it.

## Chosen, checked, filled in
| | Words on the record | Counts | Can be the newest |
|---|---|---|---|
| A person gave another value, or there was none to propose | Chosen by a person | yes | yes |
| A person saved what was proposed, or typed the same | Checked by a person | yes | no |
| The program filled it in | Filled in by the program, not checked yet | no | no |
| Nothing found, or not shown to them | Not filled in | - | - |

- What the assistant, a timed step or a flow wrote counts as nobody's, whatever the words say: the change document tells who wrote it. With a person's approval on it, it is checked.
- The words are the same whether older records were behind them or not. How often, when and by whom is told only to the person who asks; the name goes by the rule of the record's History.
- A person says yes to a filled-in value by saving the record's form with it.

## What is proposed
The newest choice of a person among the records of this company with the same values that the asker may open. Not counted: archived records, stages the company names, an empty "same" field (then nothing is proposed). Passed over: a retired choice, an archived or unseen linked record. Drafts count. An edit of another field is no choice; a corrected old record is the newest one. If nobody ever chose but somebody checked, the last checked one. Order: `stored_order`, the order the changes were stored in (`recorded_at` is told by two clocks), then the record ID.
Where nothing is found, or the asker has no right, the company's next place is asked, exactly alike.

## Where it works
- **Form**, and the document editor with its lines: shown first, marked, saved by the person. Emptied after it was seen, it stays empty. Opening a form asks nothing.
- **A button, a step, a file, the assistant:** filled in and marked. With "only suggest" it stays empty.
- A link or field that decides something, and the account of a bill's line, can only be suggested.
- A line goes by the record above it, also while that is not saved yet.

## Also cured
A rule of this kind that was taken off left its own field ("... comes from") as an empty box on the form. The form no longer asks it. This was so for every such rule before.

## Cost
COSTS

## Tests
- "Done when": `test/postgres/choice-memory.test.ts` (7), on Slips, a type made in the test. Rights: `choice-memory-rights` (3). File: `choice-memory-file` (1). Clicks in a browser: `choice-memory-clicks` (4 steps), with the form before and after compared letter by letter. Unit: `test/unit/choice-memory.test.ts` (5).
- Controls, `test/evidence/CHOICE-MEMORY-1.expected-red.json`: CONTROLS
- Older controls whose text moved, same claims: `link-start-asks-no-right`, `pla-told-to-a-role`, `read-scope-tick-not-the-cost`.

## Gates
GATES

## Limits
- A link that was filled in cannot be said yes to; it counts once somebody sets it to another record.
- What a button copies into the field counts as the choice of the person who pressed it.
- A habit whose last use is more than 50,000 changes of its type back is not found where more than 2,000 records are the same.
- An address, a date with a time and an amount whose record names its currency are not remembered. A field that must be filled in cannot be left blank on a form, so nothing is proposed there.

## Test it yourself
In the local demo, as owner, in Customize: add the record type Slips with Place and Reason. "What a field starts as", Reason of Slips, "what was chosen before", tick Place. Approve, Activate now. Make two slips with Place "Yard" and Reason "Repair". Make a third with Place "yard" and Reason blank, press Save: "Proposed: chosen 2 times before". Choose another reason and save; the next slip proposes that one.
