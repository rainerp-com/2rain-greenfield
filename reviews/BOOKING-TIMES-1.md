Verdict: ACCEPT
56e0e84fe5204f3b560149efa4106b9da9688808

Read: the packet's own commits d7e69fbf7, ac4c650b1, 6a1291aad and the two merges with what they changed by hand (b31f5cc4d, 56e0e84fe). UNIT-STOCK-2's commits are not covered. By reading only; nothing was run.

No silent defect of medium or higher severity was found: no wrong quantity, amount, time or company. What is confirmed is what is stored. N1 is owed a fix with a test; N2 is for the lane to fill in.

## Blocking
None.

## Non-blocking
### N1. On a record page that has a placed button, the engine's refusal of a stated time is wiped off the screen, and the refused time is offered for confirming again
Where: `apps/web/src/surface-composition.ts` 5385 (the engine's sentence becomes `whenProblem`, drawn by `renderWhenInput` as `.field-error` inside the form), against `apps/web/src/surface-client.ts` 229-274 and 344 (after each answer the script reviews the returned form again after 350 ms, and on a good preview line 262 removes every `.field-error`).
Which pages: those where the script takes over Task forms, that is where `nativeTask` is true in `surface-runtime.ts` 5043: a page with a button added in Customize (`popupActions`), or a page whose Tasks open in a native dialog (the built-in sales order; whether it can own a booking was not settled). An owner-built page without a placed button reloads whole and keeps the sentence. That is the page `owner-clicks-unit-stock` clicks, and its harness requires a page load for every press, so that proof is sound but does not reach this case.
What happens there: the role takes 3 days late; the person states tomorrow 10:00 with a note and confirms; the engine refuses and nothing moves. The sentence shows, then the script reviews the same form. `prepare` checks only the note and the zone, so it answers with a good preview, the reason is removed, and the page says "Handed over on <tomorrow> at 10:00" beside an active Confirm. Confirming again repeats this. Nothing is stored, so this is not a silent harm, but claim 4 is not true on such a page. Older refusals (`data-booking-refusal`) are outside the form and stay.
Fix: the sentence survives until the person changes the time. Better still, that same instant is not offered for confirming again.
Test: the same refusal on a page with a placed button, read after the live review has answered.

### N2. The record says BUILT with gates green, but its evidence was never filled in
`docs/execution/packets/BOOKING-TIMES-1.md` still holds the literal lines `CONTROLS_PLACEHOLDER` and `GATES_PLACEHOLDER`, so no gate or control has a stated result. It also says there were no newer UNIT-STOCK-2 commits at the final gates, yet two merges of that branch follow the record's only commit (6a1291aad). Full CI and the control runs on the joined batch are therefore the only evidence; fill in real results.

## Checked and found right
- One instant: the page sends the instant the words were made from. The stock executor and the booking engine read the same text, and the database pairs them at commit.
- The stated time cannot be dropped between review and confirm: a Task session is tied to the release and its fence, so a changed operation refuses. A retry reuses the exact first input and key.
- A stale or second press: an old `preparedId` is refused; a refusal makes new keys and nothing had committed.
- Days late: only the role's own number (0 to 31), checked at the form, the schema and the design; the reviewer reads "up to N days late, with a reason" (`render.ts`). 0 gives the design as before.
- A repeated wall time is asked about and the chosen offset is named. An offset left over from another time is ignored.
- Hand-over and Return always need a person's confirmation, so there is no direct apply that would skip the words.
- No migration, grant, permission, change kind or assistant exception. No industry word in runtime code. No owner ruling taken. No existing test weakened. The drafter takes the same number.
- `booking.startInPast` does have its sentence on this base, as the record says.

## Controls
All six `original` texts occur exactly once and sit in definitions that are still live. Three are weaker than their claim says:
- `booking-times-before-hand-over`: without the comparison the unit does not "come back before it left"; the table's own CHECK (`effective_end>=effective_start`, 0059 line 151) still refuses. It proves the sentence, not the harm.
- `booking-times-future-refused`: the same; CHECK `effective_start<=recorded_at` (0059 line 152) still refuses, so nothing is "recorded as if it had happened".
- `booking-times-one-instant`: the record already says this one honestly. Say it for the other two as well.
`booking-times-shown-is-stored`, `-words-in-zone` and `-late-days-as-chosen` are genuine.

## Other notes
- The clicked journey replaces `booking_now()` by SQL while the late booking is held and confirmed. The record names it (decision 4); every stated time, stock step and click after it is real.
- `resolveWhen` with no zone says "The business calendar has no time zone yet", also when the bookings merely could not be read.
- After a repeated time is asked about, changing to an ordinary time leaves the required offset list on the form; no live review runs until Review is pressed.
- "Stock is closed for that time" is also said when no time was stated; "for now" would be truer.
- `u.local(1)` in the refusal test is "later today" only before 23:00 in the business zone; in the last hour it is tomorrow and the stock engine answers instead.

## Join notes
- UNIT-STOCK-2 has moved to 29d36b80b (its record and one test); it merges cleanly.
- With RENTAL-FORMS-1 4f929bf17 a trial merge conflicts in `.github/workflows/ci.yml`, `package.json`, `packages/customization/src/index.ts`, `serving-gateways.ts`, `semantic-operation-gateway.ts`, `scripts/run-matrix.sh` and `reachability-producers.ts`.
- Provisional: shard 187 (also in `ci.yml`), `CLASSIFIED` 1540 (this packet adds 2).

## Not verified
- N1 was traced through the code, not watched in a browser.
- No test, control, typecheck or lint was run. The 256 MB test database limit for the longer clicked journey was not measured.
- Whether a built-in record whose Tasks open in a native dialog (the sales order) can own a tracked booking; if so, N1 applies there without a placed button.
- A pool's stated time through the page (the record says the same).
- Billing when a return is stated inside days already issued (invoiced through yesterday, then a return stated two days ago). The engine took such times before this packet; this packet makes them clickable. The new billing test covers only times stated before anything is issued.
