# BOOKING-TIMES-1 — say when a hand-over or a return happened, by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/BOOKING-TIMES-1` from `origin/packet/UNIT-STOCK-2` 2d908bb89, joined with it at 097310b89, 68ac6ba05 and 29d36b80b (review fixes there, still moving). Critical by meaning (time, stock), not by path: no migration, table, role, permission, grant, change kind or assistant exception. Test shard 187: provisional.

## What exists, what was missing, what this builds
- Existed: the engine. `booking_effective_instant` (0059) takes `effectiveAt` with a reason, within the role's days; `booking-capability-executor.ts` gives the same instant to the stock movement, and the database compares the two at commit.
- Existed: the sentence for a hold that starts in the past (`booking.startInPast`, UNIT-STOCK-2 decision 7), shown on the Hold form and clicked in `owner-clicks-unit-stock`. RENTAL-FORMS-1 saw the gap on a base without it. **Not built again.**
- Missing: any field for the time (a hand-over was always "now"); words for a return before its hand-over, an overlapping booking, a closed stock period and stock that was not there yet; and, in the staff design "Bookings that move stock", any way to allow late recording (always 0 days).
- Built: one optional time on every single-step Hand over and Return Task of a named unit or a pool, read from the release that is already live, so no release or Customize change is needed. The confirmation says the time in words. Refusals of the time return to the field with the note kept.
- Built: "Days a hand-over or return may be recorded late" (0 to 31, the role's own existing limit) in that design. The assistant already drafts the same number.

## Claims
1. The confirmation, the booking, the stock movement and the time in use (what billing by possession reads) are one instant. The words are read back from the instant that is sent, not from what was typed.
2. With no time stated the confirmation says "at the moment this is confirmed". A browser sends a half-typed time as an empty one; the person sees that before confirming.
3. A time that happens twice when the clocks change is asked about, never guessed, and the confirmation names the one chosen.
4. Refused beside the field, with nothing moved: still to come, further back than the role allows, outside the booked hours, before the hand-over, in a closed stock period, before the company's books start, before the stock was there. Each limit was there before; none was added or relaxed.
5. A hand-over and a return both recorded late bill the days between the two stated times.
6. The design's number is the role's number; 0 drafts the same bytes as before.

## Controls (`test/evidence/BOOKING-TIMES-1.expected-red.json`)
6/6 red for the declared reason and restored green in the sandbox:
`booking-times-one-instant`, `booking-times-shown-is-stored`, `booking-times-words-in-zone`, `booking-times-future-refused`, `booking-times-before-hand-over`, `booking-times-late-days-as-chosen`. For the first, the database's own comparison still stops the harm: it proves the refusal at commit. `-future-refused` and `-before-hand-over` prove the sentence only: the table's own CHECKs (0059) still refuse the row. Their claims now say so.

## Gates (lane, Node 22.22.2, sandbox PostgreSQL, fake docker)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, manifest validation (4884 entries): green.
- Unit and architecture, 17 files touching these areas: 247 passed, 1 red: hygiene's matrix-lock test, which needs a real `docker ps` (also red in UNIT-STOCK-1 and 2).
- PostgreSQL, 0 failed: `booking-times` 4/4 (new), `owner-clicks-unit-stock` 1/1 (extended), `billing-binding-possession` 16 (one case added), `unit-stock-books` 7 (one check added).
- Neighbours, 0 failed: `booking-slot-ui` 3, `-ui-states` 6, `-ui-tasks` 4, `-ui-states-set` 1, `booking-slot-tracked` 2, `booking-start-guard` 4, `booking-commitments` 41, `unit-stock-custody` 17, `unit-stock-publish` 1, `staff-field-preview` 5.
- After the last code change (words for a time before the books start): types, lint, `booking-slot-ui` (unit), `unit-stock-books`, `booking-times` and `unit-stock-custody` were run again. The clicked journey, the other neighbours and the six controls ran on the commit before it.

## Review round 1 (ACCEPT with notes; `claude/review-BOOKING-TIMES-1`)
- N1, found true where the Hand over or Return Task itself is a placed button (another placed button does not do it: that Task still loads the whole page). After a refusal the page's script reviewed the same form again, wiped the sentence and offered the refused time. Now nothing is reviewed by itself until the time (or its offset) changes; pressing Review still asks again. New browser test in `booking-times`: red before the fix ("the page wiped the refusal of the stated time"), green after.
- GitHub run 50990057534: the two controls above failed with today's date as their text. Every message in that test is now a fixed sentence, and the controls declare it from its first word.
- N2: the results above were filled in by the building lane; this round's are below.
- Run again on the final code, 0 failed: `booking-times` 5/5, `owner-clicks-unit-stock` 1/1, `booking-slot-ui-tasks` 4/4, the unit files that read the page's script (56), typecheck, eslint, prettier, `regen-shared --check`. The two re-declared controls: red for the declared sentence and restored. The other four controls were not run again; their text and tests did not change.
- Listed, not changed: "no time zone yet" is also said when the bookings could not be read; the offset list stays after an ordinary time is typed until Review; "Stock is closed for that time" is also said when no time was stated; `u.local(1)` in the refusal test is tomorrow in the last hour of the day; billing when a return is stated inside days already issued has no test.

## Not verified
Full CI. A pool booking's stated time through the page (the engine path and the field are the same; only a unit was driven). A class: see gaps.

## Test it yourself
1. Staff ERP: any location, More, Customize, "Bookings that move stock". Name what is booked and what books it, and type 3 under "Days a hand-over or return may be recorded late". Publish it as usual.
2. Make the two records, hold from the next minute, confirm. Some minutes later press Hand over, type a time after the start under "When it was handed over" and a note, Review: the sentence names the day, the time and the zone. Confirm.
3. Press Return and type a time before that one: the reason appears beside the field and nothing moves. Correct it and confirm. Leave it empty another time: "at the moment this is confirmed".
```
export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/booking-times.test.ts            # the page, booking and stock
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-unit-stock.test.ts  # the clicks
```

## Decisions (one line each)
1. The field is drawn by the page from the live operation, not declared in the release: every bookable type has it at once and no stored bytes change.
2. Only a Task of one step has it. In a Task of several steps the time could be lost when a restart finishes it, and the move would be recorded as now without a word.
3. The late note is the Task's existing Note, asked for by the page before the engine asks.
4. In the journeys only the booking engine's clock is set back, while the late booking is held and confirmed: a hold cannot start in the past, and nobody can wait two days. The stated times, the stock clock and every click are real.
5. When a person states a time, three stock refusals (closed period, not enough then, before the books start) and "after today" are said as booking sentences; with no time stated only the closed period changes its words.
6. The 31-day maximum moved to `booking-binding-schema.ts` unchanged, so the form can read it.
7. Shared files, kept small: `surface-composition.ts` (Task page), `app-server.ts` and `component-registry.ts` (that one design form), `openingStock` and `clickSupply` (test helpers: an optional earlier date).
8. The clicked arrival is now received five days ago instead of one, so the stock is there when the late hand-over says it left.

## Follow-ups
- A class is handed over as of now only (0221), and set and kit moves have no time in their commands; those pages keep "now".
- Changing the late days of a role that already exists has no form.
- The record page does not list past hand-overs and returns with their times; the booking keeps them.
- Billing by possession has no clicked journey on this base; RENTAL-FORMS-1's journey can state both times once the two are joined.
