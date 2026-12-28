Verdict: REVISE
67a2dd90d15b05c580d60aed37f5609ee409eec0

Scope: the merge f892124e8 (batch 283, d11d42a25) and b28907055, 6367d41da, 67a2dd90d. By reading only: no test, build, database or page was run. Known faults of the base (point 74 of BATCH-283-NOTES.md) are not counted.

## Blocking

### 1. Point A is not cured for a refusal of "stays as agreed" or of a linked record: the edit still comes back as an empty NEW form

Where: `apps/web/src/surface-runtime.ts:12031-12042` (`moveRefusalOf(error)`).

The page is drawn again with `renderSurfaceRuntimeWithData(view, url.pathname + url.search, ..., { refusal })`, not with `refusedForm` (14431). The form's own `action` carries no `record`, so the read has no record, the form state is EMPTY, and a create form is drawn.

It is reached by an ordinary save of an edit. `moveRefusalOf` (`validation-refusal.ts:65-97`) takes codes that `update` raises too, in `packages/postgres-provider/src/module-runtime-interpreter.ts`:
- `MODULE_RECORD_KEPT` from `requireNotKept` (13322-13386), for every write of a kept record that is not a move;
- `MODULE_RECORD_KEPT` from `requireAgreedWithinLimit` (13405, 18552), when an edit of agreed work goes over the credit limit;
- `MODULE_TRANSITION_GUARD_REFUSED` from `requireStays` (16357, 17258).

Failing case (made-up types): a company says a Section that is Included stays as it is while its Job is Agreed. Section "North" has amount 10000, job "Gate" is Agreed. Someone has the edit form of North open, types 12000 and saves. The sentence is right, but under it stands an empty form for a new Section with the create operation. The 12000 is gone. If they fill it in and save, that save is a create: a second Section where the company allows a new one on such a job, or on any other job they choose. The same happens from a typed list row, which also loses its way back to the list.

Tried to disprove: `rule` (12006) does not match these codes; `entry` (11995) is only for date and time; nothing between them returns for these codes; `surfaceHref(context.surface, undefined, ...)` gives an action without the record; a form without a record is EMPTY and not "not found". It stands.

It is older than this lane (the same code is on d11d42a25 and on main). It is blocking because ruling A says every refusal of an update, and says to cure those that main already had.

Cure: when the refused page is a form and the intent is an update, draw it through `refusedForm`: the record, the posted revision, the list, the proposed patch, no field anchors, and the refusal's sentence. Leave boards and record pages as they are. Add two cases to `test/postgres/refused-edit-keeps-record.test.ts`, posted through the form's own `action`: a kept record refused from the edit form and from a typed row. Assert the update operation, the record, the posted revision, the typed value, the way back, and that the number of records is unchanged.

## What was checked

1. Point A otherwise: cured with the posted revision for blank required text, an emptied required number, date or choice, a company's rule, a typed row and a second person's change; tested through the form's own `action`. The date-and-time path uses the same helper but has no such test (Filed 1).
2. Point B: filled address parts win, and the address goes only when all of it is emptied; tested. Point C (2, 3, 4, 9): cured and tested.
3. The merge: compared with an automatic merge of the same two parents. Rights, withheld fields, record parts, lists over sources, ticked rows and buttons are all there. Nothing lost and nothing doubled was found. What is gone was removed by batch 283 itself.
4. Conditions: stored tone rules, the old `on`/`values` waiting fields and the old comparison drafts still read. A withheld value is "unreadable" before anything is judged. No finding.
5. RULE ZERO: no hand-made page, no engine that knows a page, no private wire and no named type in the code read.
6. Tests: none found weakened. Changed assertions follow the join or the owner's ruling. `test/unit/budget-paste.test.ts` was removed by batch 283 (96d78f802), not here.

## Filed

1. `test/postgres/refused-edit-keeps-record.test.ts`: no date-and-time refusal on an edit, though the ruling names it. Add one case.
2. `surface-runtime.ts:12093-12107`: a refusal said on a page of its own (a frozen posted value, a posting rule) has a "Back" link to the form's address without the record, so Back from a refused edit opens an empty new form. Point it at the record's edit form; best done together with blocking 1.
3. An optional address whose one line holds only spaces, with no parts, gives the bare "input invalid" page instead of a field refusal.
4. `module-runtime-interpreter.ts` about 21572: if the last row of a Gantt page is archived before the next page is asked for, the place compared with is NULL and the next page is empty. Compare with the order values, or start again.
5. `semantic-query-gateway.ts:2788-2794`: the "waits for" relation is now part of the permission asked for the whole Gantt. Not verified: whether a role refused that relation loses the whole Gantt instead of only that line.
6. When BATCH-283 is merged at BUILT, keep only one of the two "Show prices" cures (67a2dd90d and ab86b86c9).
7. Wording: `blankRequiredTextRefusal` now covers all kinds; `conditionRows` says "This view keeps only records where" outside views too.

## Not read

- `golden-renders.json` and the other fixture JSON line by line; the `ci.yml` shard changes; the test lists in `package.json` in full; `reachability-producers`.
- `customize-screen` and the layout editor beyond the difference.
- Only partly: the end of the merge difference of `layout-revision`, `patch`, `render`, `targets`, and the hand-merged test helpers.
- The upgrade itself (ec1bd8592), read in the earlier review.
- The lane's own wide test runs, not finished when this was read. Contrast, speed and browser behaviour were not measured.
