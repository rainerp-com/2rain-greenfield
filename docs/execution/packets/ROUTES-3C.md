# ROUTES-3C: plan a day

Status: PAUSED (by the note FOR THE LANE of 30 December 2026; the page is written, no code yet)
CI tier: pull request

- **Done:** the page of slice 3 at the end of [ROUTES-3](ROUTES-3.md), not read by anybody. No code of 3C exists; no file outside `docs/` was changed.
- **Tested:** only the base, at b052e5ae5: `place-plan-fit` 16 of 16, Node 22.22.2, PostgreSQL 16. Nothing is red. No run of types or lint.
- **Next, first the two points of the read of 3B-2** (`place-plan-engines.ts`): in `movesFor` a role that is not named follows a named one, date by date, where `ownerDatesOf` names the same field, with one test; the review of “Fit in” names who was made longer and is not named, with the time to set back, and “Book the new times” names who stays longer. Equal hours alone are no reason to move a role: the test 'an ordinary edit makes it longer' holds that.
- **Then the engine** (`route-search.ts`, two small additions): goods that stand on one given carrier, and goods that stay on board to the end; a runner that loads once, so no trip back to the base is made up. Kept begins come from `planTrip`; where it answers another begin, that trip is left alone and the search runs again, a few times at most.
- **Then** `doOnce` for several trips (links, then numbers, each refusal with the name of its piece); `planDay` on the list of the stop type, offered as `stopsToFit`; the optional keys in `declarePlacePlan` with form, words, `staff-kind-fields.json` and `change-kinds.json`; the thread as in `record-file-read.ts`.
- **To measure before the size is promised:** a review may take 15 s in all and a yes 30 s (`record-writer-transaction.ts`), and each changed link is read and tried by itself. 100 pieces at once may not fit; then say a smaller number in words.
