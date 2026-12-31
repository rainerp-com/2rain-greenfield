# BATCH-303 — work at a place in order, what fits, a set whose times change together; a yes that asks; bills of two priced rules; a company is not locked out by an upgrade

Status: BUILDING
CI tier: pull request
Branch `packet/BATCH-303`, on batches 296 and 298, with batch 302 whole inside. Integrator: no new feature. Critical: rights, bookings, a migration. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Its own record types, a work plan at a place, a booking set, a rule on an action and two buttons, all added, changed and taken off in Customize (records of the pieces). The join adds no page, block, button, table or right.

## For the owner: everything new, checked against the picture of the database
Beside batches 298 and 302. **One new login, `north_star_file_reader`:** it takes the next file, reads its bytes and hands in its words, by four functions of its own (`file_text_take`, `_bytes`, `_keep`, `_back`), and can do nothing else. **No new role.** One tick, one passkey kind and one night job come with OUTSIDE-1-E1, closed (below).  Six new tables; no login reads or writes them.
| New | What it is |
|---|---|
| Table `business_calendar_changes` | Who set which time zone and start of the day, from which day. Never changed, never deleted. |
| `business_calendar_of`, `business_calendar_spans` | Which calendar holds at a moment, and which ones a company had. |
| `business_calendar_standing`, `business_calendar_change` | What holds now and what waits; setting it: **only for an owner of the business**, by hand. |
| `tenant_calendar_at`, `calendar_spans`, `staff_act_opened` | Inner: the calendar of a moment; and that only the one act named below can be opened. |
| `under_way_before` (the pages) | How many are on the clock, or have something booked, that nobody could end after a change of the design; asked before the press. |
| `move_approvals_taken_back` (the records' role) | Which requests for a yes a new design took back, for whoever asked. |
| Trigger `under_way_kept`, with inner functions; column `withdrawn_by_release` | No design that was never live goes live while somebody could not end what is under way; a step back always may. |
| Tables `file_room`, `file_room_server`, `file_small_pictures`; `file_room_told`, `file_small_picture`, `file_small_picture_keep` (the pages) | How much a company, and the server, may keep in files and keeps; how full it is, told to who may add files; the small copy of a picture, to who may open the file. |
| Tables `file_text_reads`, `file_texts`; `file_text_find` (the pages) | The words of a file. It tells of a file only to who may see and open it on that record now. |
| `records_once_linked` (the pages), with one index | Which records were ever linked to this one: types and IDs alone; who may see which is asked of each afterwards. |
| `record_tree_fault` (the two logins that switch a release) | Whether the records that are there fit a tree the company makes now: one word, no record named or counted. |
| `billing_quote_terms_of` (the pages) | Reads the price of a thing that stands on no record yet, after the same checks as beside it. |

**Opens in the real sign-in, by your two yeses.** Of 31 December 2026: the button “Set the time zone and the start of the day”, for an owner of the business alone, once the installer opened it for that customer by its own name. Every other button of an engine stays closed. Of 30 December 2026 (“Yes, allow it”): **somebody who runs a company alone may approve a new version of ours that carries the company's own changes,** while nobody else there can; the page says that nobody else has checked it.
**Starts with the landing, and asks for a look by you:** the assistant may ask “Find anything” as the person who talks to it, and finds what that person may read (FILE-SEARCH-1). Files of Word, Excel, text and CSV and up to 100 MB are taken, photos are made smaller, and a company may keep 2 GiB until the installer says how much the server has (`staff file-room`).
**Off until your yes** (board: owner-start-file-reader): the process that reads the words of files.

Said anew, with the same callers: eleven functions of bookings and the calendar, which ask the calendar of their own moment, and these below. FILE-ROOM-1 changes one passage each in eight functions that take files in: they ask the room instead of the number 100 MiB. `outside_sorted` and `outside_decision_terms` know a form.
| Function | What is new in it |
|---|---|
| `booking_apply_kit` | All that is booked together changes its times together; a role books what a link of the record names, or is left out while that link is empty. |
| `booking_record_hours` | Also says which booking it is, its set and the thing, for the comparison of a trip with its bookings. |
| `booking_resolve_window` | Hours typed to move a booking are hours of the company's time zone of now. |
| `booking_guard_plan`, `booking_move_open` | What is moved keeps to the working hours of the zone of now; what a thing is booked for is told in it. |
| `staff_release_target`, `staff_own_approval` | **About rights:** the one exception above, for a sole owner. |
| `staff_member_opened` | **About rights:** which parts of a change are open in the real sign-in. It asks `staff_act_opened` too, so that one act of an engine can be opened by its name while its other acts stay closed. |
| `staff_member_closed_part`, `staff_part_waits` | The parts named below wait for your yes, alone and inside a set of changes. |

**Two new rights, not approved yet:** “Change times of <set>”, one for each set that turns this on; and `northstar.erasing:permission.hold`, the tick “May press “Do not erase”” of a role. No role has either until the company names one.
**How long things are kept (OUTSIDE-1-E1): nothing is erased.** A rule, its signature (a new passkey kind, `eraseByRule`) the job `watchErasing` of the staff worker (it looks every minute; one night a day at most) and the list of what would be due; eleven tables that no login reads or writes; the whole list is in `OUTSIDE-1-E1.md`. All of it is closed by the installer's word `eraseRules`, which stands off.
**Stays closed in the real sign-in:** `declarePlacePlan` and `declareLoadLimits` whole; as parts a rule that waits until a plan holds (`planHolds`), a set whose times change (`times`) and roles that book what a link names (`links`); and the buttons “Fit in”, “Book the new times” and “Plan a day”, as every button of an engine; “Ask outside” (nothing can be sent by it), “Other names”, “Tree of records”, and “Try it” for what is priced by the thing.

## The pieces, each a merge commit of its own
| Piece | Accepted | Migration | Reader |
|---|---|---|---|
| ROUTES-3A, 3B-1, 3B-2 `6dbe41e114` | `review-ROUTES-3A-code-2`, `review-ROUTES-3B-2-code-r2` | 0477, 0478 | pages 412, operations 414, 415 |
| CI-ONCE-5 `79c23ecf89` | `review-CI-ONCE-5-code-3` | none | none |
| STANDING-YES-1A `061797e461` | `review-STANDING-YES-1A` | none | none |
| TWO-PRICED-RULES-1 `fe01bcad2f` | `review-TWO-PRICED-RULES-1-1` | none | none |
| CALENDAR-SET-1 `ad81a4363d` | `review-CALENDAR-SET-1-3` at 8dc503474a | 0479 | none |
| PART-OPEN-1 `dda8997f67` | `review-PART-OPEN-1-2` at e5696c1ee4 | none | none |
| SMALL-FIXES-1 `415197a5b3` | `review-SMALL-FIXES-1-1` | none | none |
| COUNT-BUTTON-1 `447ddddcf2` | `review-COUNT-BUTTON-1-2` | none | none |
| UPGRADE-REPAIR-1, slice 1 `488543ba99` and part 2 `25441085cf` | `review-UPGRADE-REPAIR-1-slice-1`, `-trigger`, `-slice-1b`, `-sole-owner` | 0480, 0481 | none |
| FULL-RUN-TELLS-ALL-1 `0e0a1c26c0` | `review-FULL-RUN-TELLS-ALL-1-2` | none | none |
| SMALL-FIXES-1-KIND `7aa4fd507f` | `review-SMALL-FIXES-1-KIND-1` | none | none |
| QUERY-FIGURES-1 `ca54dab25f` | `review-QUERY-FIGURES-1-1` | none | none |
| QUERY-TRIAL-1 `000014cea3` | `review-QUERY-TRIAL-1-1` | none | none |
| ROUTES-3C `1d0d2a8894`, `52d67499d0` | `review-ROUTES-3C-2`, finding `read-ROUTES-3C-SMALL-1` | none | pages 416 |
| BLOCKS-PROOF-1 `2a12987666` | `review-BLOCKS-PROOF-1-3` | none (tests only) | none |
| OUTSIDE-1-B3 with B2 `3387c42f4e` | `review-OUTSIDE-1-B2-code-1`, `review-OUTSIDE-1-B3-code-2` | 0482 | none |
| OUTSIDE-1-C6 `4fe875d593` | `review-OUTSIDE-1-C6-code-2` | 0483 | pages 414 |
| FILE-ROOM-1 with FILE-TYPES-1 `64a01f3f21` | `review-FILE-ROOM-1-3`, finding `read-FILE-ROOM-1-4` | 0484 | pages 420 |
| OTHER-NAMES-1 `a89b754604` | `review-OTHER-NAMES-1-2` | none | operations 417 |
| FILE-SEARCH-1 `7b902944e3` | `review-FILE-SEARCH-1-3` at b1c25ee9fc | 0485 | none |
| OUTSIDE-1-A7 `aa7aa06fc5` | `review-OUTSIDE-1-A7-code-3` | none | operations 416 |
| OUTSIDE-1-E1 `c105bfea2b` | `review-OUTSIDE-1-E1-code-2` | 0486 | pages 417, operations 418 |
| STOP-CALL-1 and 2 `9ff91ac4db` | `review-STOP-CALL-1-1`, finding `read-STOP-CALL-2-1` | none | none |
| HAND-SCREENS-1, pieces 1 to 3 `8799920889` | `review-HAND-SCREENS-1-2` | none | none |
| RECORD-TREE-1, slices 1 and 2 `73e84c9821` | `review-RECORD-TREE-1-slice-2-3` | 0487 | operations 419 |
| RECORD-TREE-4 `42c377c9f5` | finding `read-RECORD-TREE-4-3` | 0488 | none |

**Batch 302 lands in this one** (its record: `BATCH-302.md`).
**CI-ONCE-5:** a small run on GitHub that only its clock stopped is not a red, once. **STANDING-YES-1A:** who says yes to something a workflow prepared fills in what the act asks, such as a reason; the workflow never does. **COUNT-BUTTON-1:** “Change how many … by kind” stands only where an answer can go through. **UPGRADE-REPAIR-1:** a company whose platform upgrade waits or is refused can go on changing its design, and is told that a new version is there and who does the next step; its own change goes before a new version that nobody approved yet. **PART-OPEN-1:** “Add a part, or take one off” is prepared for the real sign-in, six parts by name with each of their acts, and stays shut until your yes; Customize lists it now. **SMALL-FIXES-1:** a form with more than 500 rows to tick says so; one menu closes the other; a page no longer waits without end behind a long save. **FULL-RUN-TELLS-ALL-1:** on GitHub every suite of a job runs, also after a red one. **SMALL-FIXES-1-KIND:** a record without lines takes one thing by its name or by its kind, never both. **QUERY-FIGURES-1:** a company's own query on clocked hours answers from the first moment, where it ended in an error. **QUERY-TRIAL-1:** “Try it” on a query reads what its own draft names. **ROUTES-3C, closed as the plan is:** one yes puts the work of a day into the trips that go out on it; what does not fit is said beside each. **BLOCKS-PROOF-1:** five made-up companies built of blocks alone; it found the fault that QUERY-FIGURES-1 cured. **What the last five do** stands in their records. **OUTSIDE-1-A7:** an action can wait until so much is paid for its record, a fixed amount or the one a field holds (closed, by `billsPaid`, which is closed already: who opens that word opens the amount with it). **It changes one figure that is there today:** in “how much of it is paid”, a write-off or a credit without lines no longer counts as money paid; it lowers what the bill comes to. **STOP-CALL-1:** Stop pressed while the money for a question is reserved sends nothing; what a broken-off answer cost counts; a change that was taken back at that moment is told. **HAND-SCREENS-1:** seven things that a record page drew by hand (the movements of a number, notes, the reversal of a journal, credits, saved prices, pay rates) are parts a company names, moves and takes off. **RECORD-TREE-1, closed:** a company says which links put its records under one another; no loop can be stored, and a list can be asked for what stands under a record. **RECORD-TREE-4, closed with the tree:** “What was in it” and “Where it was”, from the changes that were stored since the first day. Open for everybody: a page that shows a link marked “May be changed later” can be arranged. **TWO-PRICED-RULES-1:** a record with two price rules, both priced by the thing or its kind, can issue a bill with a line of each; before, Issue refused it every time.

## What git joined and was not right
- **A page that only looks held the trip still.** “What this step still needs” (OUTSIDE-1-A2) asks every condition in a transaction that may write nothing; `planHolds` took its locks there, which the database refuses, so the whole page of the trip failed. It asks `holdsStill` now, as the other conditions do. Its answer is compared with the action itself before every press in `place-plan` (`needsBeside`); control `b303-a-look-holds-nothing`.
- **The same page told whether a plan holds to somebody from whom a field of it is kept** (found by the read of this join). The condition names the plan and none of its fields, so the kept one was not found. It rests on all that the plan's list rests on now, and says “Somebody of the company looks at this”, the same whether it holds or not; tested for two kept fields in both states, control `b303-kept-field-of-the-plan`. Every kind of condition has to say there which fields it looks at: a later one does not compile without.
- **The two closed lists were written whole by the piece,** from an older text: 37 of the 150 parts that are closed today would have opened. Now 153 are closed and none was lost (counted in the picture of the database). They are changed in place, as 0474 does, and stop where the text is another one. The piece had put its three parts into the first list alone; they stand in all three places.
- **What a design writes into** (`design-writes`): the two new steps, the two kinds and the plan each stand there with their reason. They write a link, a turn and booked times, worked out and read before the yes; no field and no amount is copied.
- **An older control named a reason that is no longer said** (`su-two-cursors`, found by the read of TWO-PRICED-RULES-1); it names the sentence of its test.
- **Bookings of sets went by the frozen calendar again.** The numbers were given in the order of the old ones, so ROUTES-3B-1, which states `booking_apply_kit` whole from an old text, ran after CALENDAR-SET-1, which changes it in place. The calendar comes last now (0479), and `day-spans` asks the picture of the database that nothing but the provisioning reads the frozen copy.
- **Three places made a day of a moment by the calendar of today:** a linked record that is still valid (batch 302), a value an approval asks for (moved to a file of its own there), and since which day trips are listed. Each goes by the calendar of its moment.
- **A booking made before the company changed its time zone was moved to other hours than were typed.** Every page, the assistant and the dates of the record tell and take hours in the zone of now; the engine read them in the zone the booking was made in: 18:00 typed became an hour that nobody meant, and a trip was refused in words that did not fit. Found by the test of a should of the third read. The one function that reads typed hours (`booking_resolve_window`, 0479) now takes the zone of now for a booking that is moved; a booking by days, and what is dated, keep the calendar it was made in. Tests: `calendar-set-days`, and `place-plan-fit` for “Book the new times”; control `b303-moved-to-the-hours-that-were-typed`. The calendar page tells such hours from the moment itself.
- **With batch 298.** Its list of closed parts is the last whole one (0470); the rows of 302 and 303 are put into it in place. An act that an app asks for and that asks for a reason gets it from the person who says yes (`b303-an-app-asks-and-the-person-gives`). The history of an app and “turn back” told the day of a moment by the zone of today; an app is asked for its rights live at every read, as an AI employee.
- **Whoever comes in later, met here:** files that a button takes along ask the same room (`a6-store-not-counted`); a press that asks an app or a scheduled run looks in no file; the assistant's search says by which other name something was found and still goes on page by page; the preview alone draws a form, for the public site's program may load no more than its list; the notice a design cannot end what is under way now guards tests that change a design by hand.
- **`ci.yml` named one job twice** after two merges, and GitHub would have run nothing: found by `ci-tiers`.
- **How long things are kept, over 90 tables that came since E1 was written, those of 299 to 301 among them.** Each has its answer in 0486 (its second block), and 29 new columns of older tables. What a chat with an AI, a job over many records or a call of an app holds goes whole; the words of a file and its small picture go with it; bank lines, made bookings, wear and held stock are held. A paper that can still be paid online waits (`b303-a-paper-that-can-be-paid-waits`). Two things were wrong once joined: a request for a yes that was taken back keeps its status since APPROVAL-STEPS-1, and would have made its record wait for ever; and a job over many records that has not come to one yet did not make it wait. Controls `b303-a-request-taken-back-holds-nothing`, `b303-a-job-over-many-is-waited-for`.
- **The assistant's question “under this record”** cannot be asked together with adding up: no condition can say it, so it is refused in words. It stands on 298's way of reading a list, page by page, too.
- **With batch 301.** A file that a button takes along was not handed in and starts no workflow (`file_by_person`, 0473; `b303-a-file-taken-along-starts-nothing`). Both sides had moved the warnings before a press into the transaction of the press; one text stands. A press by an approver asks the ticked words and binds the worth at home. The address of a page of the application itself was written by both, one form stands. The guard that keeps programs from writing tables is called again behind the last new table (must of the fifth read).
- **Working hours and days off** of a moved booking were judged in its old zone (should of the fourth read): `b303-moved-into-the-night`, `b303-booked-hours-told-in-one-zone`.
- **No statement binds the zone of today beside the calendar of a moment:** held by `day-spans`, control `b303-valid-by-the-calendar-of-its-moment`.
- **The notice of a new version** said that the buttons cannot be kept on this page, above the press that keeps them (PART-OPEN-1 beside UPGRADE-REPAIR-1). It points to the press where that stands; control `b303-notice-points-to-the-press`.
- **The list of forms in Customize** left out a choice with nothing to choose (ROUTES-3B-1) and was drawn by a function of its own (PART-OPEN-1): the function does both, and each choice keeps its number.
- **“Asked only when”** (OUTSIDE-1-A1) can stand on `planHolds` as on every other condition.
- **The assistant's first call** was 164 bytes over its limit. Nine first sentences are shorter, their examples stand in the second: 16,134 of 16,384.
- `companyListOf` and `titlesOf` were moved to a file of their own by both sides, the same text; one stands.
- **Warnings** (AI-WARNS-1): the two buttons change bookings, a link and a number. None of these carries a warning of the company, so there is none to pass by; `ai-warns` walks every file that reads a review.

## Checked in the lane, and on GitHub by name
- **Here, on the joined tree:** both type projects, the build, eslint and prettier on every changed file, `regen-shared --check`, the picture of the database (488 migrations), all 10,152 control texts, `git diff --check`; contracts, compiler, agent and integration, each whole; the architecture tests, but for those that need Docker or the whole history (`dependency-boundaries` 20 to 22, `repository-hygiene` 10, `pr-records-reuse` 17, `record-claim-fidelity`, `preflight`, `test-lock-observability`): GitHub runs them.
- **PostgreSQL here:** over 150 files by name: every new file of the pieces, and those where batches 298 and 301 meet them (files and mail, payments online, currencies, apps, the assistant, roles, bookings and the calendar, trees, how long things are kept, upgrades).
- **GitHub, two early checks:** at 8dae9a7862 eight files red: six were cures of 298 and 301 not yet in, one theirs since, one here (`own-pages`). At b2c5a0521b green, but for two of batch 298, cured in 33b5af0ba6. With the clock at 2 January 2027: green.
- **Controls:** the join has 16 of its own, each run red here for the reason it names.
- **What the checks found, and is cured:** 13 new tables without the guard against programs (fifth read); what a proposed step books at home was read from the workflow and not from what the person fills in; a request taken back held its record; the job lists of `ci.yml`, twice.

## Open, none a must of its read
The page “What this step still needs” judges a plan as it stands: where the action itself brings a value of the plan, such as the leaving time, it says how it is before that. The action asks again with the value.
TWO-PRICED-RULES-1: that a draft at an old price is refused with two rules is proven by its unit test; the refusals in its PostgreSQL test also come from the record having moved on.

## Test it yourself
In the demo as owner: the walks of ROUTES-3A, 3B-1 and 3B-2 (their records, the same heading). For the join: put “What this step still needs” on the page of the trip, for “Set off”, with the rule that waits for the plan. It says whether the plan holds, and the same words come when you press.
