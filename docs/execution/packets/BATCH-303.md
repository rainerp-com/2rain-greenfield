# BATCH-303 — work at a place in order, what fits, a set whose times change together; a yes that asks; bills of two priced rules; a company is not locked out by an upgrade

Status: BUILDING
CI tier: pull request
Branch `packet/BATCH-303`, on batches 296 and 298, with batch 302 whole inside. Integrator: no new feature. Critical: rights, bookings, a migration. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Its own record types, a work plan at a place, a booking set, a rule on an action and two buttons, all added, changed and taken off in Customize (records of the pieces). The join adds no page, block, button, table or right.

## For the owner: everything new, checked against the picture of the database
Beside batches 298 and 302. **No new login, role, tick or clock.** One table that no login reaches, five functions the pages' login may call, one the records' own role may, and inner ones:
| New | What it is |
|---|---|
| Table `business_calendar_changes` | Who set which time zone and start of the day, from which day. Never changed, never deleted. |
| `business_calendar_of`, `business_calendar_spans` | Which calendar holds at a moment, and which ones a company had. |
| `business_calendar_standing`, `business_calendar_change` | What holds now and what waits; setting it: **only for an owner of the business**, by hand. |
| `tenant_calendar_at`, `calendar_spans`, `staff_act_opened` | Inner: the calendar of a moment; and that only the one act named below can be opened. |
| `under_way_before` (the pages) | How many are on the clock, or have something booked, that nobody could end after a change of the design; asked before the press. |
| `move_approvals_taken_back` (the records' role) | Which requests for a yes a new design took back, for whoever asked. |
| Trigger `under_way_kept`, with inner functions; column `withdrawn_by_release` | No design that was never live goes live while somebody could not end what is under way; a step back always may. |

**Opens in the real sign-in, by your two yeses.** Of 31 December 2026: the button “Set the time zone and the start of the day”, for an owner of the business alone, once the installer opened it for that customer by its own name. Every other button of an engine stays closed. Of 30 December 2026 (“Yes, allow it”): **somebody who runs a company alone may approve a new version of ours that carries the company's own changes,** while nobody else there can; the page says that nobody else has checked it.

Said anew, with the same callers: eleven functions of bookings and the calendar, which ask the calendar of their own moment, and these ten:
| Function | What is new in it |
|---|---|
| `booking_apply_kit` | All that is booked together changes its times together; a role books what a link of the record names, or is left out while that link is empty. |
| `booking_record_hours` | Also says which booking it is, its set and the thing, for the comparison of a trip with its bookings. |
| `booking_resolve_window` | Hours typed to move a booking are hours of the company's time zone of now. |
| `booking_guard_plan`, `booking_move_open` | What is moved keeps to the working hours of the zone of now; what a thing is booked for is told in it. |
| `staff_release_target`, `staff_own_approval` | **About rights:** the one exception above, for a sole owner. |
| `staff_member_opened` | **About rights:** which parts of a change are open in the real sign-in. It asks `staff_act_opened` too, so that one act of an engine can be opened by its name while its other acts stay closed. |
| `staff_member_closed_part`, `staff_part_waits` | Three parts more wait for your yes, alone and inside a set of changes. |

**One new right, not approved yet:** “Change times of <set>”, one for each set that turns this on. No role has it until the company names one.
**Stays closed in the real sign-in:** `declarePlacePlan` and `declareLoadLimits` whole; as parts a rule that waits until a plan holds (`planHolds`), a set whose times change (`times`) and roles that book what a link names (`links`); and the buttons “Fit in” and “Book the new times”, as every button of an engine.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| ROUTES-3A, 3B-1, 3B-2 `6dbe41e114` | `review-ROUTES-3A-code-2`, `review-ROUTES-3B-2-code-r2` | 0458, 0459 | pages 412, operations 414, 415 |
| CI-ONCE-5 `79c23ecf89` | `review-CI-ONCE-5-code-3` | none | none |
| STANDING-YES-1A `061797e461` | `review-STANDING-YES-1A` | none | none |
| TWO-PRICED-RULES-1 `fe01bcad2f` | `review-TWO-PRICED-RULES-1-1` | none | none |
| CALENDAR-SET-1 `ad81a4363d` | `review-CALENDAR-SET-1-3` at 8dc503474a | 0460 | none |
| PART-OPEN-1 `dda8997f67` | `review-PART-OPEN-1-2` at e5696c1ee4 | none | none |
| SMALL-FIXES-1 `415197a5b3` | `review-SMALL-FIXES-1-1` | none | none |
| COUNT-BUTTON-1 `447ddddcf2` | `review-COUNT-BUTTON-1-2` | none | none |
| UPGRADE-REPAIR-1, slice 1 `488543ba99` and part 2 `25441085cf` | `review-UPGRADE-REPAIR-1-slice-1`, `-trigger`, `-slice-1b`, `-sole-owner` | 0461, 0462 | none |
| FULL-RUN-TELLS-ALL-1 `0e0a1c26c0` | `review-FULL-RUN-TELLS-ALL-1-2` | none | none |
| SMALL-FIXES-1-KIND `7aa4fd507f` | `review-SMALL-FIXES-1-KIND-1` | none | none |
| QUERY-FIGURES-1 `ca54dab25f` | `review-QUERY-FIGURES-1-1` | none | none |
| QUERY-TRIAL-1 `000014cea3` | `review-QUERY-TRIAL-1-1` | none | none |
| ROUTES-3C `1d0d2a8894`, `52d67499d0` | `review-ROUTES-3C-2`, finding `read-ROUTES-3C-SMALL-1` | none | pages 416 |
| BLOCKS-PROOF-1 `2a12987666` | `review-BLOCKS-PROOF-1-3` | none (tests only) | none |
| OUTSIDE-1-A7 `aa7aa06fc5` | `review-OUTSIDE-1-A7-code-3` | none | operations 416 |

**Batch 302 lands in this one** (its record: `BATCH-302.md`).
**CI-ONCE-5:** a small run on GitHub that only its clock stopped is not a red, once. **STANDING-YES-1A:** who says yes to something a workflow prepared fills in what the act asks, such as a reason; the workflow never does. **COUNT-BUTTON-1:** “Change how many … by kind” stands only where an answer can go through. **UPGRADE-REPAIR-1:** a company whose platform upgrade waits or is refused can go on changing its design, and is told that a new version is there and who does the next step; its own change goes before a new version that nobody approved yet. **PART-OPEN-1:** “Add a part, or take one off” is prepared for the real sign-in, six parts by name with each of their acts, and stays shut until your yes; Customize lists it now. **SMALL-FIXES-1:** a form with more than 500 rows to tick says so; one menu closes the other; a page no longer waits without end behind a long save. **FULL-RUN-TELLS-ALL-1:** on GitHub every suite of a job runs, also after a red one. **SMALL-FIXES-1-KIND:** a record without lines takes one thing by its name or by its kind, never both. **QUERY-FIGURES-1:** a company's own query on clocked hours answers from the first moment, where it ended in an error. **QUERY-TRIAL-1:** “Try it” on a query reads what its own draft names. **ROUTES-3C, closed as the plan is:** one yes puts the work of a day into the trips that go out on it; what does not fit is said beside each. **BLOCKS-PROOF-1:** five made-up companies built of blocks alone; it found the fault that QUERY-FIGURES-1 cured. **OUTSIDE-1-A7:** an action can wait until so much is paid for its record, a fixed amount or the one a field holds (closed, by `billsPaid`, which is closed already: who opens that word opens the amount with it). **It changes one figure that is there today:** in “how much of it is paid”, a write-off or a credit without lines no longer counts as money paid; it lowers what the bill comes to. **TWO-PRICED-RULES-1:** a record with two price rules, both priced by the thing or its kind, can issue a bill with a line of each; before, Issue refused it every time.

## What git joined and was not right
- **A page that only looks held the trip still.** “What this step still needs” (OUTSIDE-1-A2) asks every condition in a transaction that may write nothing; `planHolds` took its locks there, which the database refuses, so the whole page of the trip failed. It asks `holdsStill` now, as the other conditions do. Its answer is compared with the action itself before every press in `place-plan` (`needsBeside`); control `b303-a-look-holds-nothing`.
- **The same page told whether a plan holds to somebody from whom a field of it is kept** (found by the read of this join). The condition names the plan and none of its fields, so the kept one was not found. It rests on all that the plan's list rests on now, and says “Somebody of the company looks at this”, the same whether it holds or not; tested for two kept fields in both states, control `b303-kept-field-of-the-plan`. Every kind of condition has to say there which fields it looks at: a later one does not compile without.
- **The two closed lists were written whole by the piece,** from an older text: 37 of the 150 parts that are closed today would have opened. Now 153 are closed and none was lost (counted in the picture of the database). They are changed in place, as 0455 does, and stop where the text is another one. The piece had put its three parts into the first list alone; they stand in all three places.
- **What a design writes into** (`design-writes`): the two new steps, the two kinds and the plan each stand there with their reason. They write a link, a turn and booked times, worked out and read before the yes; no field and no amount is copied.
- **An older control named a reason that is no longer said** (`su-two-cursors`, found by the read of TWO-PRICED-RULES-1); it names the sentence of its test.
- **Bookings of sets went by the frozen calendar again.** The numbers were given in the order of the old ones, so ROUTES-3B-1, which states `booking_apply_kit` whole from an old text, ran after CALENDAR-SET-1, which changes it in place. The calendar comes last now (0460), and `day-spans` asks the picture of the database that nothing but the provisioning reads the frozen copy.
- **Three places made a day of a moment by the calendar of today:** a linked record that is still valid (batch 302), a value an approval asks for (moved to a file of its own there), and since which day trips are listed. Each goes by the calendar of its moment.
- **A booking made before the company changed its time zone was moved to other hours than were typed.** Every page, the assistant and the dates of the record tell and take hours in the zone of now; the engine read them in the zone the booking was made in: 18:00 typed became an hour that nobody meant, and a trip was refused in words that did not fit. Found by the test of a should of the third read. The one function that reads typed hours (`booking_resolve_window`, 0460) now takes the zone of now for a booking that is moved; a booking by days, and what is dated, keep the calendar it was made in. Tests: `calendar-set-days`, and `place-plan-fit` for “Book the new times”; control `b303-moved-to-the-hours-that-were-typed`. The calendar page tells such hours from the moment itself.
- **With batch 298.** Its list of closed parts is the last whole one (0451); the rows of 302 and 303 are put into it in place. An act that an app asks for and that asks for a reason gets it from the person who says yes (`b303-an-app-asks-and-the-person-gives`). The history of an app and “turn back” told the day of a moment by the zone of today; an app is asked for its rights live at every read, as an AI employee.
- **Working hours and days off** of a moved booking were judged in its old zone (should of the fourth read): `b303-moved-into-the-night`, `b303-booked-hours-told-in-one-zone`.
- **No statement binds the zone of today beside the calendar of a moment:** held by `day-spans`, control `b303-valid-by-the-calendar-of-its-moment`.
- **The notice of a new version** said that the buttons cannot be kept on this page, above the press that keeps them (PART-OPEN-1 beside UPGRADE-REPAIR-1). It points to the press where that stands; control `b303-notice-points-to-the-press`.
- **The list of forms in Customize** left out a choice with nothing to choose (ROUTES-3B-1) and was drawn by a function of its own (PART-OPEN-1): the function does both, and each choice keeps its number.
- **“Asked only when”** (OUTSIDE-1-A1) can stand on `planHolds` as on every other condition.
- **The assistant's first call** was 164 bytes over its limit. Nine first sentences are shorter, their examples stand in the second: 16,134 of 16,384.
- `companyListOf` and `titlesOf` were moved to a file of their own by both sides, the same text; one stands.
- **Warnings** (AI-WARNS-1): the two buttons change bookings, a link and a number. None of these carries a warning of the company, so there is none to pass by; `ai-warns` walks every file that reads a review.

## Checked in the lane (no run on GitHub)
- **On the tree with all pieces and batch 296 at c110f6b0bc:** both type checks, `place-plan` 12, `record-parts-budget` 1, `batch-296-joined` 5, eslint and prettier on what changed, `check-expected-red.sh` (every entry names live text), `regen-shared --check`, shards packed (922), the database picture made anew without a difference.
- **PostgreSQL, green, each on the tree of its time:** `place-plan` 12 (with `needsBeside`), `place-plan-fit` 16, `booking-set-times` 9 and `-page` 2, `booking-set-blocks` 1, `booking-set-customize` 2, `booking-commitments` 44, `dispatch-exact-set` 14, `guard-move` 7, `hire-right` 8, `link-later` 12, `change-link-button` 10, `record-facts-linked` 6, `step-needs-random` 4, `asked-when` 13, `batch-302-some-warned` 4, `closed-parts-in-sets` 5, `staff-open-kinds` 1, `migrations` 10, `part-pairs` 117, `workflow-asked-values` 3, `workflow-proposals` 12, `workflow-told-doors` 7, `standing-authority` 15, `trust-substrate` 3, `engine-grants-explicit` 6, `application-grants` 4. For the bills, on their own branch: `fee-with-time-prices` 3, `price-kind-agreed` 9, `several-units-bills` 17.
- **Unit:** the files both sides changed, `customization-upgrade` 167, `step-buttons` 146, `design-writes` 16, `change-kind-descriptors` 370, `ai-builder-parity` 53, `ai-warns` 8, those of the assistant's first call and of the closed parts.
- **What goes together** (`part-pairs.json`) answered by its script: 776 sets, none open, the 503 refusals as they were.
- **The suites that a full run stops at** (agreement early-check), on the join as read: compiler, integration, agent, contracts: green. They found one name of the database in a file of the page, cured in batch 296.
- **Architecture:** twelve files. Red for this machine alone, which has no Docker: `dependency-boundaries` 17 to 19, `repository-hygiene` 10; and `ci-checkout` 2, for want of older history.
- **Controls run red and restored:** `b303-a-look-holds-nothing`, `b303-kept-field-of-the-plan`, `b303-plan-closed-in-sets`, `b303-set-parts-closed-in-sets`, `rt-closed-in-sign-in`, `bt-closed-in-sign-in`, `su-two-cursors`, `sy1a-code-answers-for-a-person`, and the two of TWO-PRICED-RULES-1.
- **Not run here; GitHub answers them:** the whole suites, a real browser on “Fit in”, a real model call, the pieces' own controls whose lines did not move.

## What comes later into this batch
Batch 301 with 299 and 300, through 298; then OUTSIDE-1-B3 with B2, OUTSIDE-1-C6, FILE-ROOM-1, and OUTSIDE-1-E1 last, which needs an answer for every table. The numbers move again then. Where 301 starts a workflow for a file handed in, `AND v.carried_from IS NULL` is added (BATCH-302.md).

## Open, none a must of its read
The page “What this step still needs” judges a plan as it stands: where the action itself brings a value of the plan, such as the leaving time, it says how it is before that. The action asks again with the value.
TWO-PRICED-RULES-1: that a draft at an old price is refused with two rules is proven by its unit test; the refusals in its PostgreSQL test also come from the record having moved on.

## Test it yourself
In the demo as owner: the walks of ROUTES-3A, 3B-1 and 3B-2 (their records, the same heading). For the join: put “What this step still needs” on the page of the trip, for “Set off”, with the rule that waits for the plan. It says whether the plan holds, and the same words come when you press.
