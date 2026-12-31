Verdict: REVISE
1459431a83f55c07e5d6cc2450594deb99773b4b

The third read of the join BATCH-303, with git only; nothing was run. Read: the difference from 95d22076de, where COUNT-BUTTON-1, UPGRADE-REPAIR-1 slice 1, FULL-RUN-TELLS-ALL-1, CALENDAR-SET-1, SMALL-FIXES-1 and PART-OPEN-1 meet each other and what was there. Not read again: the pieces, 302 and 296. One must, known already and with its cure at hand. In the join itself I found none.

## Must

**1. This commit holds 5a676fbbed of batch 296, which does not build.** (`packages/postgres-provider/src/serving-gateways.ts`)
- The desk reports it (board: `agreement-296-moves`, `open-for-M-1-296-build`): TS2742, the declaration of `ruleTrial` cannot be written. I did not run the build. By git: the file here has the same `rowRuleTrial({ … })`, and does not name the type `RowRuleTrial`.
- Cure: merge 2639fb7c11 (`check/BATCH-296-cure`) once the board says that it is on `packet/BATCH-296`. Then both type checks and the build with its declarations, on that tree.
- It is two small commits. Besides the type, `read` of a chat is refused after a Stop. Neither touches a line that this join changed. If nothing else comes with it, only that merge is left to read.

## Shoulds

1. **Two pieces say the opposite on one page.** PART-OPEN-1 puts "Keep the buttons you have" on the signed-in Customize page once `declareEnginePart` is opened. The notice of UPGRADE-REPAIR-1 on the same page (`keepButtons` in `customize-upgrade-answers.ts`) goes on saying "It cannot be done on this page yet: tell whoever runs your application." Nothing is open today, so nobody reads it yet. Cure before the kind is opened for a customer: the notice points to the press where it stands. One test with a signed-in owner of an older company, the kind opened.
2. **"Fit in" and "Book the new times" after a change of the zone.** They write hours in the zone of today; the database reads them in the zone the booking was made in. No wrong hour can come of it: the difference from UTC goes along, so it is the same moment or a refusal. But every trip booked before a change to a zone with another hour is refused, and in words that do not fit: "A time you chose happens twice or not at all on that day" (nobody chose one), or "Those times do not fit the business calendar". The record tells the limit, not these words. Cure: take the zone from the booking itself (its `calendar`), or a sentence of its own: it was booked in another time zone, cancel it and hold it again.
3. **The three places changed here have no proof of their own.** `day-spans` asks only whether a file imports the calendar, so one use turned back in `linked-has.ts`, `record-known-read.ts` or `place-plan-read.ts` would stay green. One test with a second calendar for one of them, and a control.
4. **The owner's list, one line.** "Thirteen functions of bookings and the calendar, which ask the calendar of their own moment": twelve are, and `booking_apply_kit` among them stands in the table below as well. The thirteenth is `staff_member_opened`, which decides what is open in the real sign-in. It now also asks `staff_act_opened`. Name it by itself, for it is about rights.
5. **The checks in the record are of an older tree.** They name 296 at c110f6b0bc and `place-plan` 12; the file has 13 tests. Write them anew for the tree that is JOINED.

## What was looked at and holds

- **The order of 0452, 0453, 0454.** 0453 states `booking_apply_kit` whole and still reads the frozen calendar there; 0454 comes after it and changes that place. In the picture of the database, `booking_apply_kit` differs from 95d22076de by that one line, so what ROUTES-3B-1 brought is whole. 0454 stops if a text is another one, or if any function but the provisioning still reads the frozen copy. By the picture none does, and `day-spans` asks it. 0452 touches the two closed lists alone, and 0454 neither of them.
- **The three places.** Each takes the calendar of the moment it asks about, for its own side and for the linked one; every caller hands on the calendars from `companyDays`. With one calendar the choice falls away and the zone and hour of now stand there, as before. Two moments are still compared as moments. Before the calendar, the lines that 302 and 303 added make a day of a moment in these three places and nowhere else; hours of a trip are only shown in the zone of now.
- **`listedChangeKindForm`.** It leaves out what has nothing to choose and keeps the number among all offers, by which `renderChangeKindForm` opens it. The list and the signed-in page both use it.
- **What opens.** `setCalendar` alone, by its own name, in the page's list and in the database; `engineAction` stays a closed part, also beside it in a set. `declareEnginePart` can be named by the installer now, for six parts, and nothing opens it. `declarePlacePlan` and `declareLoadLimits` wait whole. The tails after the reads of CALENDAR-SET-1 and PART-OPEN-1 are tests, controls and records only.
- **COUNT-BUTTON-1 beside ROUTES-3B:** `popupOptions` and `allPopupOptions` stay apart; the refusal and the list ask one function whether a type is a line.
- **SMALL-FIXES-1 beside 296:** rights asked together get the time that is left; AI employees and standing work are asked one by one as before.
- **RULE ZERO:** the join knows no type, trade or page by name.

## The owner's list
Against the picture: one table that no login reaches, seven new functions, four of them for the pages' login, thirteen said anew, two triggers on the new table, no policy, role or login. The record has it, but for should 4. What opens is the calendar button, by the yes of 31 December, for an owner alone.
