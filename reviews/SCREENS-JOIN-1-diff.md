Verdict: REVISE
8abec6a52f5f2323bb314e8241d9b6094678dbb3

Scope: only 67a2dd90d..8abec6a52. By reading only: no test, build, database or page was run.

The fault that was named is gone: I found no refused edit that is still drawn as a NEW form. One part of the same ruling is still open.

## Blocking

### 1. A row typed into in the list of a type WITH LINES: the save is refused and nobody is told

Where: `apps/web/src/surface-runtime.ts:14467-14491` (`refusedForm`) with `2460-2520` (the branch for `documentEditor`).

`refusedForm` passes the refusal, the posted revision, the way back and the typed values as feedback to `renderSurfaceRuntimeWithData`. For a form that has a `documentEditor`, that function returns early: it draws the editor and passes `null` for the feedback. All four are dropped.

It is reached in ordinary use:
- The list offers typing on such types: `recordEdit` (`calendar.ts:726`) asks only for an update on the form, and the slot `record:sections` gives it (`component-registry.ts:1251`).
- The typed row posts without a `draftSession`, so it goes the ordinary way and into `refusedForm` for a blank required text, a date and time, a company's rule and (new here) agreed work.
- "Add lines" in Customize puts the editor on the type's own form (`line-table.ts:290-307`), so this is every type a company gives lines.

Failing case (the one of the last review, from the row): Sections have lines. Section "North" has amount 10000 and is Included, its job "Gate" is Agreed. In the list somebody types 12000 in North's row and presses Save. They get the page "Edit section" with 10000 in it. No sentence says that the save was refused, or why. The 12000 is gone, and there is no way back to the list. A name of only spaces gives the same.
With a second person: the page holds the STORED revision, not the posted one, so "somebody changed this" is not said either.

Which record: right. Operation: the editor's own update. Revision: the stored one. A second record: no. So it is not the old fault, but A and A2 order "record, posted revision, list, typed values, the sentence", and four of the five are missing.

Tried to disprove: the editor takes no feedback argument (`document-editor.ts:475`) and never reads `rowList`; nothing takes such a form out of `recordEdit`; the address of the row carries the company, so the branch is entered. It stands.
The new test goes around it: `refused-edit-agreed.test.ts:22` uses "Priced work without lines, whose form is the ordinary one". The record says "the same form again" for all of these, without this exception.

Cure (smallest): in `refusedForm`, when the form has a `documentEditor`, answer with `plainRefusalPage`: the refusal's sentence (naming the field where there is one), and "Back" to the posted list, or to the record's edit form without one. Better, if it is cheap: give the editor the sentence as its notice and the typed values over the posted revision.
Test: the typed row of `SECTIONS` in `refused-edit-agreed`, for agreed work and for a blank name: the sentence is on the page, the way back is there, the amount and the count are unchanged.

## Every way out of the catch, for an update

| Way out | What is drawn | Judgement |
|---|---|---|
| Blank required field, unread address (before the catch) | `refusedForm` | right; type with lines: blocking 1 |
| Date and time, a company's rule | `refusedForm` | the same |
| Agreed work, a linked rule (`moveRefusalOf`) | `refusedForm`, new | A2 cured; type with lines: blocking 1 |
| A rule the press itself broke | sentence, Back to the record's form | right |
| Frozen posted value, posting rule, other worded refusals | sentence, Back to the record's form | A3 cured |
| Somebody changed it meanwhile | 409, who and what, Back to the record as it is now | said, not overwritten; what was typed is gone |
| No right, no words | general page, no form, no link | right |
| What follows must be read first (`renderFollowsQuestion`) | Confirm sends the same record and revision; Cancel: Filed 1 | |
| Input that does not fit the form | general page, no link | right |

- **Save again** on a page from `refusedForm`: the same record, operation and posted revision with a new request key. If the record moved on, the page says so and the save is refused.
- **A step, a board move:** drawn on the page where it was pressed, with its record; unchanged here.
- **A Gantt move:** it opens the edit form. The form keeps `timeline` and `shown`, and a refusal comes back as the same edit with the typed dates.
- **A line of a record and a form in a pop-up** do not use this catch. The editor keeps its record in its own buffer, the pop-up task posts to the record's page. Neither can become a new record after a refusal.

## The filed ones that were ordered

- **Address of spaces (3):** refused at its field, typed text shown again, never saved; tested.
- **Gantt after its last row was archived (4):** no code changed, and none was needed. The digest of the page differs, so the plan starts again. Now tested.
- **"Waits for" (5):** asked by itself. Refused, the link is not read at all, so nothing leaks, and the bars stand. Tested, with a control.
- **Date with its time (1):** tested on an edit.

## The last commit

Three controls went, all from `UI-CUSTOM-1-s1`: `presentation-edit-in-place` (an edited colour rule keeps its place), `presentation-diff-condition` (the approver's text says the condition of a colour rule) and `presentation-redraft-after-remove` (a removed and redrafted rule comes back).
- Why: the join moved this code into `byRule` and gave `describeCondition` one more argument, so their text no longer fits.
- They are about looks only, outside all five areas. The three claims still hold in the code, and both tests stand unchanged.

`bs1-lock-page-only`, repaired: it still takes away the same condition, whether this record may be edited in its stage, and expects the same failure, "the page offers Edit". It guards what it said.
The two new controls are about rights, and each changes a line that decides.

Tests: none weakened. The helper that moved to `posted-form.ts` checks one thing more (the way back to the list). Shard 842 is in `package.json`, `ci.yml` and `run-matrix.sh`.
RULE ZERO: no new code names a type or a page. The ten new addresses under `general` are those of the list, timeline and look blocks.

## Filed

1. `surface-runtime.ts:17934` (`renderFollowsQuestion`): "Cancel" after an edit leads to the form's address without its record, an empty NEW form. Use `editedHere`. The record's list of ways out leaves this one out.
2. `app-server.ts:573`: an edit that meets a go-live gets "Try again" with the same address without the record. Same cure.
3. `document-editor.ts:4046-4054`: the editor itself says agreed work and a linked rule by the general words, not by the company's sentence. Older than this lane.
4. A Gantt bar of a type with lines opens the editor, which does not take the moved dates and does not say so. Older than this difference.
5. The three controls that went are named in the commit, not in the packet record, as OWNER-RULES-1225 point 2 asks.
6. Wording: "This is no address yet" could name the field.

## Not read

- The merge itself and everything before 67a2dd90d, except where this difference meets it.
- `package.json` and `ci.yml` only by comparing their lists of tests and shards, not line by line.
- Actions with an address among their own questions: whether one can exist, and what it says for an address of spaces. The provider checks every value before it is saved.
- The pop-up tasks and the line editor only at their refusals.
- The wide runs of the lane, and the two new controls being red: not seen.
