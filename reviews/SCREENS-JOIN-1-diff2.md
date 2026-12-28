Verdict: ACCEPT
b4c58c48406f378f9e6acfd9d53acfd2c2fc90db

Scope: only 8abec6a52..b4c58c484. By reading only: no test, build, database or page was run.

## Blocking

None.

## The cures

**A4, a refused typed row of a type with lines: cured.**
- All five callers of `refusedForm` (`surface-runtime.ts:11599, 11623, 12010, 12032, 12067`) pass the selection. An update on a form with a `documentEditor` answers before the line editor is drawn. That covers a blank field, date and time, a company's rule, agreed work and a linked rule. The caller at 11623 is for new records only and keeps its old way.
- The page has the sentence (a blank field is named), what was typed, and Back. It has no form, so no second record can come from it.
- Escaped: the title, sentence, field names, typed values and Back address all go through `escapeHtml`.
- What is shown is only what this request posted. No stored value is read for it, so nothing kept back can appear.
- Back: `postedList` follows only an active list of this release. The address always starts with `/?` and is built again by `URLSearchParams`; the record is encoded. A forged list address cannot leave the application. At worst it opens a list of this application, under the person's own rights.
- Stale revision: 409, "not done", with who changed it, and Back to the list as it is now. Nothing is overwritten.

**A5: cured.** "Cancel" and "Try again" use `sentFrom`. An edit is known by its posted revision and values, so both lead to the edit of that record. A new record or another press keeps its address. A test each.

**A6: done.** The three controls are named in the record, and my filed 3, 4 and 6 have a line.

**Tests.** `refused-edit-agreed` sends the real typed-row form of SECTIONS for agreed work, a blank name and a stale revision. It checks the way back, the amounts (10000 and 80) and the number of records. None is weakened. The control lost only its line for the case that holds the others; the case that proves it stays.

RULE ZERO: no type or page is named; the branch goes by the kind of form.

## Filed

1. `surface-runtime.ts:10173`: the stale-revision page does not repeat what was typed, though A4 asks for it on this kind of form; the person is told, so it is not a silent loss. The test checks only its status and way back, not its words. `typedWords` could be passed here too.
2. `typedWords` takes the field names from the posted `rowFields`. Keep only those in `formFieldIds(selected)`, as the save does; today a made-up request could learn at most the name of a field it already knows the ID of.
3. In `refusedForm`, a rule on an optional text that is stored empty says "Enter a value for ..." instead of the rule's own sentence. Go by the field being required.
4. After Back the row shows the stored values again; what was typed must be typed once more.

## Not read

- Everything before 8abec6a52, except what these lines call.
- The wide runs of the lane: not seen.
