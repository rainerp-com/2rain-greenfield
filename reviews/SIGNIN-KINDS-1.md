Verdict: ACCEPT
867f54507d668a4f60c8798192bdbf776504e7c7

# SIGNIN-KINDS-1, code review round 2 (only this piece's own changes since 3f15f4dc0)

By reading only; no test, control or database was run by me. The merge of `packet/BATCH-263` `044fefa81` in this range belongs to that batch and was not reviewed. Round 1 is in this branch's history.

## Round 1, point by point
- **B1, closed.** 21 closed parts in one list per wall. Customer links and tax codes are closed whatever is opened. Receiving, sending back and counting stock, `extendLifecycle.stock`, `cancels` and priced lines are closed until their own review, also inside an everyday kind. The command now refuses every "after its own review" kind, and `addLinkedStep` and the two map kinds moved there. The lane found more by itself: customer-visible upload categories, a link's recipients, a move that waits for a signature, `beforeApproval`.
- **B2, closed.** `extendLifecycle` on a type where any action needs an approval asks the owner seat, alone and in a set, in the worker, before staging, at review and at signing. That is broader than "the same stage", so a detour through a new stage and `editableIn` are covered. The author reads a reason of its own (`OWNER_SEAT_REQUIRED`). Tests have the refused and the accepted case.
- **Mixed set, closed.** SQL asks all form kinds, or all opened; tested with a customer link and a posting beside an opened list view.
- **The login, closed.** `opened_by` is set by the trigger from `session_user`, so an insert cannot name another; the command prints it and says the ruling is typed, not verified. The never list left the CHECK, so an old table can be restored.

## The two questions
- **Does worker and SQL answer the same?** Yes for all 21 parts, by reading. Both look at any depth, alone and in a set. A unit test compares the two lists entry for entry and runs the worker on each part; SQL itself is run on five shapes, not all. One harmless difference: a listed value inside an array is closed by SQL and not by the worker.
- **Does the test walk every field, also nested ones?** Nearly. It reads the real schemas through objects, arrays, unions, records and lazy parts, and an unknown sort of schema needs an answer. But it skips an object whose outline (field names and outer types) was already seen anywhere in that kind, so a new field or fixed value DEEPER inside a second object with the same outline is not reported. I compared the field names in the customization schemas with the answers and found none missed today.

## To do, none blocks the batch
1. **Walker:** skip only when the same object is met inside itself, not anywhere in the kind. Then the claim "at any depth" is true for the next field.
2. **Approval of changes:** both walls look for an approval on an action. An approval on EDITS (`operation.changeApproval`) is not asked, so a new stage could get round one. Not reachable by a signed-in company today: it cannot create one, and no shipped app file holds one. Add it to both walls before `extendLifecycle` is opened for anybody or a starter app uses it.
3. **The record is still the old one:** status BUILDING, `@@CONTROLS@@`, `@@GATES@@`; it still says the command opens money and stock kinds, and Gaps 3 and 5 are out of date. The ruling asks for the full `owner-clicks-*` result as proof that empty means today. **Batch 265 may join the code, but not count this piece as done before those results (its own full run gives them) and the controls are in the record.** Name signature boxes there as a later step.

All own controls have their original text exactly once at this commit. The join notes of round 1 stand. SIGNIN-PAGE-1 must take this commit; `everyKindOpened` keeps its name, so the closed parts reach the page by themselves.
