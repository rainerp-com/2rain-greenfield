# KIND-COUNT-1 — things booked by name and asked for by kind, in one count

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394
Branch `packet/KIND-COUNT-1` from `packet/BATCH-276` cbb12a54e. Critical: bookings, stock, `db/migrations`. Trades: hire (small machines, numbered fence panels), repair (loan units, bays), making (jigs, trolleys). Slice 3 of SEVERAL-UNITS-1. No question to the owner: no role, account or tax rule, no permission beyond the one named below; the price is asked as for a named thing.

## What exists and is reused
- A **kind** is a class resource (G19, 0088): a record that has members. Asking by kind is a class booking with a whole number; the members' own bookings are in the same count. Free are the members, less those in a stage that stops bookings, gone or without a piece in stock (`booking_blocked_members`), less every named booking and use (a late one through today), less what is asked for by kind; always for the whole period, so nothing is promised that nobody could hand over.
- One lock: every booking of a member takes its kind's diary row too, in ascending key order; then endpoints, policy, owners by key. Hold, exchange, other hours and hand-over already ask the count before and after under it.
- Hand over, Return, exchange, stock, number and price of a NAMED booking stay as they are. "Must match" (`resourceEligibility`) says which shop's things count for a line.

## What is missing today
Units that are stock may not belong to a kind; a kind has no buttons; the one picked stays a hidden part of the claim, so neither stock nor price ever sees it; the count can only refuse; nobody is told which bookings are short after a loss.

## What is new
1. **One setting of a booking role** (`addBookingSlotTasks`, `byKind`): the record type of the kinds, "stop" or "warn", and optionally the date of the thing from which it counts (not arrived before). It writes the kind's operations and buttons with the rights the role and the kind record have. No new kind of change; without it a design keeps its bytes. New reader rung.
2. **Stock things may be members**, only of a kind that never hands over itself: the compiler refuses a hand-over or a hidden pick (`assignUnit`) on a kind whose members are stock.
3. **Choose** (`chooseUnit`): in one commit the claim goes down by one (at the last one it ends) and a booking BY NAME of the picked thing stands in the role, same hours, same state. From there Hand over moves stock and the price runs as for any named booking. A line keeps one named booking: the second thing of a claim goes onto another line of the same order (`intoRecordId`).
4. **Stop or warn**: said in the design, asked in `booking_class_check` alone, so every door follows it. The page says the number free before the yes either way.
5. **Short bookings**: one read works out, in the order in which they were asked for, which claims can no longer be served. It cancels nothing. The page of the booking names it, and one list shows all; a person who may not read a booking gets the number and no name.

## The design read (REVISE at 216458081, seven points) and how each is built
- **B1** What is missing is compared before and after, never booking by booking. A pick never adds to it. Who is short is said in the order of asking.
- **B2** One sum: the page asks how many more the save would take, by the same function (`booking_kind_shorter`).
- **B3** No limit on how many are counted: things that are alike are counted as groups.
- **B4** One function gives the days on which a thing of a kind is taken: bookings by name, days off, times out of service, days before it arrives, a stage that passes and lateness each to the end of the business day (worked out anew at each read). Other stages that stop bookings have no end.
- **B5** A thing without its stock is not free: more things kept at a place than pieces that are neither gone nor reserved, or a number that lies nowhere. A slip, a write-off or a reservation that would make a kind shorter is refused under "stop"; under "warn" it is made and the short list says it.
- **B6** The asking carries the role's stages, giving back, must-match and hours; one step after every change of a design copies them, and the compiler refuses a release in which they differ.
- **B7** "Change dates" as the role has it, and "Change how many". On a record without lines more than one is refused, in words.
- **The right.** One is written, "See ... availability" of the kinds, as every bookable type has. It is given by name only: no role has it until the company ticks it, and without it a person sees no number.
- **Not in it:** opening hours of a thing (`calendar`) are asked at the pick, not in the count. There are no buffers between bookings and no bookings without an end on this platform.

- **The nine points to build in:** the line says "1 of ... asked for by kind; a price is known from the pick on" (1); the right is above (2); speed below (3); the short list says more than 200 kinds, kinds one may not see, and asks the right in the company one works in (4); under "warn" the press answers `missingOfKind`, or nothing where it is not known or not this person's to know (5); switching the asking off keeps pick, stages, giving back and dates until the last request is over (6); one answer for each kind, and the approver reads every role that changes (7); a kind with things is not archived or merged (8); the form says forty presses, and the list of the kinds names what belongs to none (9).

## The code review (REVISE at 903b1dc09, four points) and what changed
- **B1** The count is made corner by corner: requests hang together only where one thing could serve both, in days and in what must match. In each corner the least wanted things go first; then whoever is left takes the thing whose bookings are the shortest to move, a bounded number of times; a bound over the groups and the worst day prove the rest. Where it still cannot be proved, that is said and the worst day decides; it is never "full" by default, and never free by default (reread R1). A confirmation asks the days of its own request. 1,500 small cases agree with every way of handing out, tried one by one.
- **B2** Before a slip, write-off or reservation the numbers that leave lie there still; things with a number stand in the count of pieces less what is reserved, like all others. Those with a number stand in line for the pieces of that number: lying where they are kept, less what is reserved of it (rereads R2 and L1: one of a serial number, several of a lot). What is shipped from its own reservation never was free.
- **B3** Beside the places the days are compared: at no moment may more be missing than before, in any part of a corner that has things of its own.
- **B4** Every sale, slip, write-off and reservation takes the row of each kind that has things of the item at the place, asked for or not (FOR NO KEY UPDATE, up to 0.7 s, then "try again").
- Built in: money after the pick with figures (two asked for, 270.00 on each of two lines, nothing for one only asked for, nothing twice); what a slip takes beyond its reservation is asked for; 0091's solver is untouched again, so kinds of today keep their very function.

**Verdict:** ACCEPT at 957d6ca55 (`origin/claude/review-KIND-COUNT-1`), after REVISE at 903b1dc09, 953b04e65 (R1, R2) and 782c504a3 (L1). After it only one test's clock, the evidence file and this record changed.

## Locks
- `chooseUnit`: diaries {kind, picked thing} by key; request key; module rows of the claim's record, the receiving line, kind and thing in ONE call of `booking_lock_kit_endpoints`; policy; permissions; approval; owner cursors by key; then claim down BEFORE the named row goes in, the count compared before and after. The same order as `assignUnit`.
- Taking a thing away by its stage takes no diary lock: it never refuses because of a claim, so either order of the two commits is a true one, and the later one is seen in the short list. A slip or reservation takes the kinds' rows last, after the stock locks and in key order; it waits less than PostgreSQL's deadlock time, because a hand-over holds a kind and then wants the item.
- Joining or leaving a kind stays a command under the kind's row (`addMember`, `removeMember`): a thing nobody added is not counted, so an omission never oversells.

## Doors and functions that change
Migration 0345 states again, from their last texts: `booking_apply_class` (0131), `booking_class_before`, `booking_class_check`, `booking_check_class_confirm`, `booking_class_answer` (0090), `booking_unit_occupancy` (0088), `booking_class_solve`, `booking_eligible_members` (0091), `booking_blocked_members` (0299), `booking_availability` (0292) and its door (0242), `booking_stock_left` (0242), `booking_stock_keep`, `reservation_stock_keep` (0259), `require_record_archivable` (0307), `staff_member_closed_part`, `staff_part_waits` (0343). New: the functions `booking_kind_*` and, for the pages, `platform.booking_kind_short`. A class whose member is not booked by name (every one that exists today) keeps the older rules to the letter: `booking_kind_plan` decides that once per command. TypeScript: `booking.ts`, `booking-binding-schema.ts`, `booking-kind.ts`, `booking-slot-kind.ts` (new), `apply.ts`, `booking-capability-executor.ts`, `kind-short-read.ts` (new), `booking-task.ts`, the record and list pages, the assistant (same gateway). An import makes no bookings by kind (refused, as today). Reader number 253 (provisional).

## What building it found
- **An older defect, cured here:** `booking_eligible_members` could ask the must-match rule of the kind's own row, as PostgreSQL planned it, and then refused every booking by kind that must match (`booking.endpointUnavailable`). Its rule is now asked of the members alone.
- After "ask by kind" was switched off the page could not read its bookings any more, and offered a bare button that could only be refused. Both cured, with a test.
- A record does not leave the stages of a role while something is still asked for: "Close cannot go ahead while this record has an open booking: Pump by kind (held)", as for a booking by name.
- A return taken back is a fact and is written down although others count on the thing; theirs is short then, and named.

## Speed
Before / after on the final code, same machine, median of 14 presses. Kinds of today with 40 members and 28 bookings: Hold by kind 185 / 198 ms, Hold by name 229 / 228, Confirm 156 / 145; the count alone in SQL 14 / 22 ms, because the release is read once to see whether the kind is a new one. A design without kinds: Hold 157 / 148, Confirm 136 / 134; a sale reserved and shipped 447 / 467 (25 sales). New kinds: 400 alike with 300 asked for: page 0.6 s, Hold 0.3 s; 40 things with 300 places in a chain of days: 0.3 s each. **How often "cannot be proved" is said**, for a fleet whose bookings all differ, a month long, 1 to 14 days, 1 to 5 of a kind: with 50 things 0 of 295 answers below 65 % of all thing-days in use, 16 of 143 from 65 to 75 %, 92 of 202 above; with 200 things 0 of 236 below 75 %, 151 of 184 above. Of 58 let in unproved a long search found a full plan for 35; for the others the worst day still fits. An answer takes 10 to 40 ms with 50 things (95 % within 0.15 s) and 0.16 s with 200, 0.7 s when these are full; the search for more is cut off there, near the 100 ms asked for with 50. A design without kinds compiles to the same bytes (`company-rule` pins of the releases unchanged; only the assistant's list of changes grew).

## Controls
`test/evidence/KIND-COUNT-1.expected-red.json`, 21, each run red and restored here (names in the file; those of numbers and lots on the last code, the others before the last rereads, their texts unchanged since). B1: kc1-shortage-of-another-shop, kc1-unproved-is-not-free; B2: kc1-number-sold-from-under, kc1-promised-number-asked-too, kc1-lot-out-with-one-piece; B3: kc1-days-pay-for-each-other; B4: kc1-first-request-overtaken. Older: 52 entries point at 0345 now (texts unchanged, but booking-class-shortfall-identity, which needed one line more to stand once) and two at the new text of `surface-contract.ts` and the executor (booking-slot-no-bare-unit-buttons, ue1-cancelled-record-exchanged). Not run again here one by one: these 54 re-pointed entries; the validator finds every text, and the orchestrator runs them on GitHub.

## Gates
On the code of the verdict, PostgreSQL 16 in the sandbox. PostgreSQL: the packet's 9 files (60 passed) and 27 neighbours (272 passed), none failed. Unit: all 515 files once, before the rereads, and the 136 that touch bookings, Customize, words or readers again after them (1,890 passed, none failed). Compiler and integration: 52 files green (the speed budget alone, on a quiet machine). Architecture: 44 of 47 files green, the other 3 but for the tests named next. Types, eslint and prettier on every touched file, `regen-shared --check`, boundaries, app and demo release, 7,916 controls valid, schema snapshot written afresh without a difference. Not possible here: the tests that need a real Docker (`dependency-boundaries` 3, `repository-hygiene` 1, `test-lock-observability` 4; the first and the last fail on the base too), and `check:schema` as it is (this PostgreSQL sorts two overloads of `attest_booking_approval` the other way round; put in main's order there is no difference). Not run: a browser; pages were read over HTTP.

## Filed
- The item page's "Free to take" does not subtract what is asked for by kind; a slip or sale beyond it is refused with the reason.
- Forty things are added to a kind with forty presses (said on the form). A link on the thing that decides its kind would be better.
- `hire-corrections-edges` (closed period) fails here on the base too: it depends on today's date.
- A mixed slip after a partly used reservation counts all that was ever used of it as reserved; no page makes such a slip. A hand-over that already waits for the item may be the one PostgreSQL ends when a sale comes to the kind; the stock posting goes again by itself.
- Things without a number: nobody knows which piece was a lost machine's, so the pieces that are left are those of the good ones.
- The list's sentence for an unproved answer could say that somebody may have to change machines half way.

## Test it yourself
1. Customize, a booking role that books one thing by its name, "Ask by kind": choose the record type of the kinds and "Refuse the booking". Approve; tick "See ... availability" for your role.
2. On a kind press "Add a ..." for three machines. Hold and confirm P-1 by name on one order line; on another line press "Hold ... by kind", 1. Asking for 2 on a third line says "only 1 is free then" and is refused.
3. Report P-3 lost: none is free. Find it again.
4. On the second line press "Choose the ...", P-2, then Hand over: stock goes down by one and the price runs for P-2.
5. Change the setting to "Say so, and make it all the same": ask for more than there are. The page says so first; the list of the kinds then names who goes short.
