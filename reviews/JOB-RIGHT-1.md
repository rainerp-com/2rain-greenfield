Verdict: REVISE
b89fcc1b53a26d1296ba0afe1d4546b9bb155a4a

Code final c861e5410ec099cc29570ad05720df1bf892f69b; the commit above adds one control text. Read only; nothing was run.

## Blocker
**1. An agreed price still falls to 0.00 through the actions of a line.**
`packages/postgres-provider/src/kept-records.ts`, the first filter of `requireNotKept` ("An action of a line is the work itself, and changes no record's stage"): for any move only rules of the moved type itself are kept, so a move of a line meets no rule. What the line's move does to the section's stored total is then written by `refreshHeaderTotals` with `totalsOnly: true`, which returns on the first line of `requireNotKept`.
It does change money. A line table may have its own stages, a total may count only lines in some stages, and a stored field may be that total (`test/helpers/linked-move-controls-fixture.ts`, Round and Calls, is exactly this design). `requireParentStates` does not help: it allows the move in every header stage with a way out, so in Included and Agreed too.
Example, by hand. Section North is Included, its Amount is the total of its tasks in Planned or Done: Weld 6,000.00 and Paint 4,000.00. The Job is Agreed at 10,000.00. The task type has the action "Drop" (Planned to Dropped).
- Archive Paint: refused, 10,000.00. Edit Paint: refused, 10,000.00.
- "Drop" on Paint: accepted, Amount 6,000.00, Job 6,000.00. "Drop" on Weld: 0.00. A linked step or the assistant that presses Drop does the same. "Take up again" raises an agreed price the same way.
- An action of a line that asks for values (an approved move with argument fields, such as Quantity) writes them past the rule too.
Nobody is told: the owner and the approver read "nobody can edit ... or add, change or remove its lines" (`kept-records.ts` in canonical-model, `KEPT_SENTENCES.whileLinked`), and `asks` names only actions of the section itself. The ruling and point 1 of the brief say: emptied by no path.
Cure: work on a task (Start, Done) must go on, so not every line move may be refused. Either refuse a line's move that changes what the kept record adds up or that asks for values (compare the kept record's stored totals before and after under the locks already held), or let the owner name the line's actions that still work, refuse the others, and say both in the sentence. A total read live (not stored) needs the same answer. Red first on PostgreSQL with the numbers above, plus one control.

## To cure in the same round (a wrong refusal, no money lost)
**2. A named action that writes a value its lines read is refused, although the sentence says it still works.** Approve moves the section to Approved first; `rederiveHeaderLines` then prepares each line as an update, `requireNotKept` reads the section as Approved (kept) with the Job Agreed, and refuses the whole press. Example: the extra "Gate" waits, its Approve asks for a Discount % its lines read (or an approved calculation sets it). Approve is named, the Job is Agreed: "This Section record is Approved ... Nothing was changed", every time, until the Job is a quote again. The same for an action between two kept stages that asks for values, which the sentence says "still writes". The lines a permitted action of the record re-derives are the platform's own write and should pass; a header edit is refused before it gets there, so this opens nothing.

## Small points
- An action from one kept stage to another is never stopped and is named only if it asks for values. If the Job counts only one of those stages, it changes the agreed price. Name such actions in the sentence.
- `wayBack` names the ways out of any of the ticked stages. For a Closed job it says: first use "Back to quote", which is not possible from Closed.
- `unpostedMoveSentence` also speaks for a move into the posting stage that only posted records can make, while `unpostedEntrances` leaves those out. True, but new words on untouched apps; use the same test for both if small.
- The packet record still says "Status: STOP" and does not yet hold the answer to MAKE 4 and 8 or what happens to apps with a second way in.

## What was checked and holds
- Every other write path goes through `prepareMutationOnClient`: create, edit, approved edit, archive, restore, link, line fill, template and raised lines, linked step, import, assistant. An edit carries no links (`columnAssignments` writes the patch only), so the link action is the one way to relink; it is judged by the old and the new Job.
- By hand: 10,000.00 agreed, "Back to quote", Amount 9,000.00, agree again: 9,000.00. North archived while Early was a quote, Early agreed at 0.00, restore: refused, still 0.00.
- By hand, parts: 7 taken at 5.00 and issued, 3 more taken: 3 EA, CAD 15.00. Bill them, credit 2 of the first 7: 2 EA, CAD 10.00. Put the 2 back: nothing open. A draft or void bill counts as unbilled.
- Cancel beside a take: the take holds the job FOR UPDATE and the cancel holds its row, so one waits; a slip being confirmed gives "try again"; a slip that is ready counts as waiting.
- Lock order: the written row first, then its parent, then the Job, and the Job is asked with NOWAIT, so no new deadlock.
- Another company's Job answers like an unknown one. Sentences name labels, never a record; items, quantities and values only to a person who may read lines and slips. No new permission, account, tax or migration.
- An app without the rules: no `keeps`, no new reader, the same bytes. A lower runtime refuses a release that has them.
- All 17 controls and the changed G16 control: the original text stands exactly once, and each named kill follows from its change.

## For the join
- Reader rung 215 is taken twice in the operation family: `KEPT_RECORDS_OPERATION_READER` here and `BOOKING_LATER_OPERATION_READER` in HIRE-RIGHT-1. `rungTable` throws at load. Renumber one of them; 216 is taken here too.
- By hand beside HIRE-RIGHT-1: `loadPinnedStorageTarget` (keep both conditions for the labels), the imports of `semantic-operation-gateway.ts`, `plainRefusalSentence` (both refusals).
- By hand beside BATCH-264: `refusalForMoveCode` (keep MODULE_RECORD_KEPT and DOCGEN_LINE_INVOICED).
- Join without a conflict but read them: `prepareMutationOnClient` (`requireCollectedUnchanged` of BILLED-CHARGE-1 and `requireNotKept`), `assertNoActiveDependents` (HIRE-RIGHT-1 adds details, this piece a parameter), the archive branch of `prepareMutationBody`.
- MANY-MAKERS-1 and LEDGER-ENTRIES-1 and 2: only the shared lists (`ci.yml`, `package.json`, `reachability-producers.ts`); MANY-MAKERS-1 also `expected-red-live-target.test.ts`. No SQL function is restated here.
