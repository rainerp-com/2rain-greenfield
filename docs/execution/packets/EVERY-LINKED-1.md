# EVERY-LINKED-1 — A step that waits until every linked record is done, and stays that way

Status: IN PROGRESS (design, ready to read)
CI tier: pending full
Branch `packet/EVERY-LINKED-1` from `packet/BATCH-263` (088454c48). Critical by content: who may finish a record, locks. Released from the hold by the owner on 2026-12-23 for this gap only. No table, migration, permission, role, grant or dependency is planned; reader 198.
Two trades: a repair shop (a job and its tasks, no open defect), a rental company (a hire and its checks). Also deliveries. No industry word is in the code.

## Found first: most of S2 stands since FACTS-1
- `linkedHereIn` IS the note's `everyIn` over linked records: under the record's lock, the children held without waiting, up to three open ones named and "and N more", nothing told to who may not read, no child at all allowed or refused as the owner says. `linesIn` over the choice "Stage" is `everyIn` over lines (GREEN-TAG-1).
- So neither is built again. Missing are three things:
  1. **`noneIn`**: "no defect is open". Today the owner must tick every OTHER stage, and a stage added later blocks without anybody having asked for it.
  2. **After the action.** The approver reads "a record can still be added or reopened afterwards". A task saved one moment after Close leaves a closed job with an open task. For lines the same when the closed stage can be left again (Reopen): the line's own move is then allowed (`lineTransitionGuards`).
  3. **A total over records the record's own button made** (refused). See the end.

## Design
**(1) `none: true`** on the conditions `linkedHereIn` and `linesIn` (patch, declaration, compiled). The owner ticks the stages that block.
- The declaration keeps the ticked ones. The compiler writes their complement in `stateIds` / `values` and the ticked ones in `noneOf`, for the sentence only. So the question in the database, the walks that find two rules that wait for each other, and the locks stay one code. The complement is made anew at each release: a stage added later does not block.
- A line without any answer passes a "none" and fails an "every". Nothing linked at all always passes a "none", so `whenNone` is refused beside it. Ticking every stage is refused in words.
- Sentence: "Defects D-4 is Open, and 2 more. No Defects record that links to Job 7 may be Open."

**(2) `stays: true`** on the same two, only where the action is refused (not warned).
- *Which stages count as closed:* those the record can only come to through this action: every stage not reachable from the first stage once the action's end stage is taken out. Closed and Invoiced after it count; Cancelled, reached another way, does not; Reopen leaves them. Worked out by the compiler, carried in the condition as `stays: { stateFieldId, stateIds }`. An action that ends in the first stage cannot stay: refused in words.
- *What is refused:* every write that leaves a live linked record (or line) outside the wanted stages while its record stands in a closed stage: created, reopened or moved, brought back from the archive, its link set to a closed record, a line's answer changed. One check, after the write and in its transaction, in the interpreter's five writers (`insertRecord`, `updateRecord`, `transitionRecordState`, `setRecordLink`, `setArchiveState`), so forms, imports, workflows, linked steps and the assistant meet the same one. A linked record that is done may still be added.
- *The race:* the check reads the record `FOR SHARE`, after the child's own row was written. Closing holds the record from its own write to its commit, and takes the children `FOR SHARE NOWAIT`. So: child first, Close waits for the link's lock or answers "Try again", then sees it; Close first, the child waits, then reads Closed and is refused. Closing never waits for a child, so no deadlock. `FOR SHARE`, not stronger: a line writer holds that lock already, and two of them raising it would lock each other out.
- *The way back:* "Reopen the task also reopens the job" does it in one press: the check leaves out a move whose own required step takes that record out of the closed stages. A step that may stay undone does not count.
- *Only where it can be kept:* the other type's stages are moved by people's own moves only (`guardableMachineIds`), no server writer makes its records (`directlyWrittenEntityIds`), and no customer decides its moves by a link. Else the form does not offer it and the compiler refuses it, also when such a writer is added LATER.
- *Words for the person:* "This Tasks record cannot be Open now: the Jobs record it belongs to was finished on the condition that every one is Done. Nothing was changed. Take that record back first." It names neither the job nor its stage: the person may not be allowed to read it.
- *Records closed before the rule went live* with an open task stay as they are; that task can be finished, not moved to another open stage. The approver reads this.

**Forms, assistant, approver.** Two ticks on the forms that exist ("None of them may be in the ticked stages", "Keep it so while the record stays finished"), the same two for lines, two optional keys in the assistant's draft, and the approver's sentence. The untrue half sentence ("can still be added afterwards") stays only where `stays` is absent.

**An app without them:** no byte changes. Both keys are optional and absent; reader 198 is asked only when one is there. Proof: release digests of the configured company and of the FACTS-1 company, before and after.

## Silent harm, one control each
Close passes with an open defect; a closed job gets an open task by create, reopen, restore, relink, a line's move, a line's answer; the two races; crossed company; a stranger told a name; a later writer that goes round the check; an older runtime that ignores the keys; bytes of an app without them.
