Verdict: ACCEPT
2a48f26d2a4cf0fdefa54edf753a9d959bdaecc2

ROAD-SIGNED-1, part A, second read: the difference a1a75e8a3f..2a48f26d2a. By git only; nothing was run, so what the tests and controls do is read, not seen. The must is cured. Two checks look red at this commit (below): cure them before the landing. If only a type and three sentences change for them, no further read is needed.

## The must of the first read: cured
`staff_step_back_needs` now asks for each role that would name or bring more what 0301 asks of its author, on the design that comes back, of the whole role:
- **Companies apart**: `staff_holds_together` is the scope rule of `staff_review_refusal`, line for line: everywhere, or everywhere and one company. Rights by name go through it too, so the page and the engine say the same.
- **Shared names**: the same line as in 0301, at the same place.
- **Ticks**: `staff_choices_held` on the earlier design; and a role is now found to be wider by what its ticks bring, not only by the ticks.
- It fails shut: a role that is gone now, one with everything and one of an unknown shape are refused to all but the owner. It is asked by the same function when asked for, prepared, approved and made live.
- The test uses made-up designs, 24 cases, both ways for each rule. Each of the three controls takes out the one line that its named case stands on.

## The shoulds of the first read
Cured: 2 (both ways; the control is on change 9), 3, 4, 5, 6 and 7. `staff activate` was the only caller of the way that is refused now; the worker has its own.
1 is cured in what it says and does: `changeStandsSql` finds the step back by a later switch in the opposite direction, and the same change live again counts as live. Its type is not finished, see below.

## Red at this commit, by reading: before the landing
1. **The type check.** `TAKEN_BACK` was added to `StaffReviewRequestLine`, but `StaffBannerNotice` in `staff-field-preview.ts:266` still allows only `LIVE` and `NOT_LIVE`, and the lines are pushed into that list. No other member of that type takes such an entry. Cure: add it there, or name the one type in both places.
2. **`test/architecture/refusal-words.test.ts`.** The picture of the database holds `STAFF_STEP_BACK_ASKED`, `_NOTHING` and `_STALE`, and `apps/web/src/refusal-words.ts` has no sentence for them. ROAD-SIGNED-2 saw the same. Cure: three sentences.

## Shoulds
1. **A step of a ready-made company can stay "waiting" after it was taken back.** `withStarterRequests` uses the request lines, which are at most five. For an older change it asks the status alone, gets `APPROVED`, and says "The staff worker makes it live", which is not so; the step is then not offered again. It needs the same question as the lines. Within the five lines the step reads "Did not go live", with the right sentence beside it.
2. **The refusal does not fit somebody who holds the rights in two companies.** They read "only a person who holds all of that may ask for it", and they do hold it. Say: all of it in one company, or everywhere.

## For the owner's list
The list in the record is complete for this difference: no new right, login, table or role; `staff_holds_together` is internal and callable by no login. One sentence could be added: where a record type comes back that a role with ticks may read, whoever asks must hold what those ticks bring for it, which may be the owner alone.

## For the joiner
As before: 0499 goes after whatever states `staff_release_target`, `staff_own_approval` or `staff_release_terms` whole.
