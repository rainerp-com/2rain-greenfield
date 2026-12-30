# LIST-BOOKING-1: what the 19 other acts of booking can refuse

1. All 19 are listed. Together they reach 405 places in the code that can say no; each was opened by hand.
2. **Worst, shown in the real program: a button that can never work.** A job asks for "one of this kind" of jig. Its page has "Change how many". One is refused (it is one already), two or more is refused ("this takes one only"), nought is refused. No answer goes through.
3. **Second, shown too: the empty box is on another page.** A company lets a job take only jigs of its own shop. Somebody empties the shop on the job. From then on its dates cannot be made longer. The program says "J-1 is not allowed for this Job". It never says that the shop is empty.
4. **Four acts have no door.** No form of Customize brings: how many there are of a pool, nobody came, change how much of it, take over a booking from before. A hire firm that starts with machines already out cannot enter them.
5. **Three more have no button**: name one for a class booking, take it off again, book one out for repair.
6. **One role cannot have everything.** A page takes 24 buttons. With exchange, down time, stop, collection and "by kind" on, corrections are refused: no room.
7. **Boxes that must be filled and do not say so**: when it really was (corrections), the new end of a late hand-over, and the note once an earlier time is typed.
8. The time zone and start of the day have no page at all. Without them nothing can be booked, and the message speaks of something else.
9. Something left out is told under a wrong name for 8 values, and sometimes as "the application is not set up". The tables say which.
10. **What this list does not do:** it ends where the stock posting or the edit of a record begins. Those have refusals of their own.

---
Base `f8fca1f721`. Marks: `RAN` (here, PostgreSQL 16, Node 22.24.0), `READ`, `NOT CHECKED`. Short: `X` = `booking-capability-executor.ts`, `A` = `0397_going_out.sql` (`booking_apply`), `F` = `0356_rent_stops.sql` (`booking_fulfil`), `C` = `0352_kind_count.sql` (`booking_apply_class`), `W` = `apps/web/src/surface-composition.ts`.
**Files** in `booking/`: one `.json` and `.tsv` an act; `opened.tsv` = every place once, with kind, value, under what, why, and its acts; `list.mjs` makes the `.tsv` from it; `left-out.proof.ts` = the presses; `draw.mjs`; `clock.tsv`.

## 1. Count
| Places | Guard | Moment | Must | Set-up | Never this act |
|---|---|---|---|---|---|
| 405, with 34 second readings and hand finds: 439 rows | 162 | 131 | 109 | 28 | 9 |

- The script sorted 234 alone; **82 of them wrong (35 %)**. 21 places it called must are guards; 7 it called guard are musts.
- **Rule used, stricter than `make-booking.tsv`:** a limit on a value the form can know beforehand (now, days back, end after start, working hours) is a must; what depends on other stored bookings is a moment. In doubt between guard and must: must.
- Rows for each act (guard / moment / must / set-up): cancel 77/15/14/0, changeInterval 80/33/16/9, setCapacity 66/11/8/0, start 120/54/28/18, return 99/29/16/5, swap 108/50/17/18, pause 70/16/13/0, resume 70/18/7/0, noShow 68/13/4/0, changeQuantity 70/22/8/4, correctActuals 102/60/27/10, recordExisting 71/30/25/10, assignUnit 72/29/5/8, releaseUnit 72/10/5/0, addMember 72/9/5/0, removeMember 72/12/5/1, recordOutage 74/16/12/6, chooseUnit 77/33/6/8, changeCount 74/17/6/3.
- **Drawn again:** 30 places, seed 20261230: 0 sorted differently. The same hand did it within the hour, so this proves little; a second lane should draw its own.
- **Against the tests:** every `booking.*` name in `test/` is in the list, but 7 that belong to no act of mine: `calendarChanged` (hold of a set), `classMemberActive` (merge), `releaseNeedsReadCommitted` (move of the record), `usageLimit`, `invalidUsagePage`, `invalidUsageWindow` (reads), `trackedSlotRequired` (compiler).

## 2. Musts
Sentences are from `refusal-sentences.ts`, else the group in `refusal-words.ts:47`. "Page" = filled in by the button, no box. ✱ = the box is marked. Names at the gateway were pressed (`RAN`) for every act that has a button without stock or groups; others `READ`.
| Value | Acts | Under | Who gives it | Code, and what a person reads |
|---|---|---|---|---|
| record and its state as read | all | always | Page | `booking.endpointUnavailable` (`X:809`); changed since: `staleOwnerRevision` |
| which booking | all that change one | always | Page | `booking.endpointUnavailable` (`A:348`, `C:1272`): "This booking is not this Job's, or it can no longer be found" |
| the booking as it was read | the same | always | Page | left out = 0, so `staleRevision`: "This booking changed since you opened it" |
| start and end | changeInterval; recordOutage, recordExisting (no button) | always | ✱ "New dates" | both out: `invalidInterval`; **one out: `invalidCalendar`** (`0050:130`). The second reads "The application is not set up for this step yet"; the page stops both before |
| end after start and now; start not past | the same, new end | always | the same box | `elapsedInterval`, `startInPast` |
| which of the two | the same | that hour falls twice, or never | the page asks then | `unresolvedBoundary` |
| dates of the record follow or not | changeInterval, start late | the role's dates follow | Page | `datesReviewRequired` (`X:2181`) |
| new end | start | role goes out late, booked end passed | box, **not marked** (`W:10072`, `:7823`) | `newEndOnly`; given when not needed: `newEndNotNeeded`; role never late: **`endpointUnavailable`** (`X:809`), below it `unsupportedBinding` |
| when it happened | start, return, swap, pause, resume | only if stated: not later than now, not more days back than the role allows (0 unless chosen) | box, may stay empty = now | `invalidEffectiveTime`, `effectiveTimeOutsideBound` |
| reason | start, return, swap, pause, resume | the time stated is earlier than now | "Note", **not marked** (`booking-slot.ts:1509`, `-pause.ts:440`, `-stop.ts:292`, `-moments.ts:372`); ✱ for down and stop | `backdateReasonRequired` |
| reason | swap | the company asks one | ✱ then | `exchangeReasonRequired` |
| reason | correctActuals, addMember, removeMember, setCapacity, recordOutage | always | ✱; none for the last two | `correctionReasonRequired`; `reasonRequired`; `invalidCapacity` |
| the other one, not the same | swap | always | ✱ | left out **`endpointUnavailable`**, empty **"execution failed"**, the same `invalidSwap` |
| why it is down, one fixed word | pause | always | Page | `invalidPause` |
| until | pause | if given: after the start; refused for a stop or a collection | box, may stay empty | `invalidPause` |
| which entry, as it was read | correctActuals | but for a moment entered late | Page | `staleEvidence` |
| exactly one of: start, end, never happened, taken off, outcome | correctActuals | by button; `losses` only takes back, `pauses` only takes off, `moments` only start or taken off | the time box, **not marked** (`W:10072`, `:7600`); the rest Page; outcome: nobody | `invalidCorrection`; both ends of a unit in stock: **`correctionNotLast`** (`A:305`) |
| which moment | correctActuals | entered after the return | Page | `invalidCorrection` (`F:122`) |
| how many came back | return | only if given: up to what is out; 1 for stock; all for a class | nobody | `invalidQuantity`, `classPartialReturn`; no number: **"execution failed"** |
| the day it was lost, no number | return | reported lost | the step of the action | `invalidEffectiveTime` (`A:296`) |
| item and both places as they were read | start, return, swap, correctActuals | the thing is stock | Page (review) | `stockReviewRequired`, `stockReviewChanged` (`X:1240`) |
| which one | chooseUnit; assignUnit may leave it out | always | ✱ | `kindPickRequired`; empty **"execution failed"** |
| which one | addMember, removeMember, recordOutage, setCapacity, recordExisting | always | ✱; none for the last three | **`endpointUnavailable`** |
| which one | releaseUnit | always | nobody | **`classUnitNotAssigned`** |
| onto which line | chooseUnit | if given: of the same record | box, may stay empty | `kindOtherRecord` |
| the one it replaces | assignUnit | if given: another one | nobody | `unsupportedBinding` |
| membership as read, or "as it is now" | addMember, removeMember | always | Page for a kind; **nobody for a class** | `staleRevision` |
| how many | changeCount | whole, 1 to 100000, not the same; **1 only without lines** | ✱ | `invalidQuantity`, `kindNeedsLines` |
| how many | changeQuantity, setCapacity | above 0; 0 or more | nobody | `invalidQuantity`; `invalidCapacity`: "not set up for this step yet"; no number: "execution failed" |
| capacity as read | setCapacity | one was said before | nobody | `staleRevision` |
| source key, evidence, state, earliest day, interval, how many, what happened with start, end, kind, which, how many, why | recordExisting | always (list may be empty) | nobody | mostly `invalidImport`: "An internal check stopped this"; then `invalidQuantity`, `invalidPause`, `inconsistentTimeline` |
| group, every member with record, booking, step; company for a set | cancel | the booking is one of a group | Page of the set | `invalidGroup`, `incompleteSlotSet`, `invalidGroupOwner`, `endpointUnavailable`: "Something that was filled in is missing or cannot be read" |

## 3. Set-ups (a value on another page)
| Value | Acts | Page, who | Code and sentence |
|---|---|---|---|
| business calendar: zone, start of the day | recordOutage, recordExisting, dates that follow; every hold | **no page**; `provision_inventory_scope`, whoever installs | `SELECT INTO STRICT` (`A:230`, `C:1202`), so `endpointUnavailable`: "This booking is not this record's". `READ` |
| the same of the company, for stock | start, return, swap, correctActuals with stock | as READ.md B4 | `calendar.undeclared` (`0073:170`). `READ` |
| the field that must match, on record and thing | changeInterval, swap, start, assignUnit, chooseUnit, changeCount, changeQuantity, recordExisting, recordOutage, taken-back return | both record pages, who may edit them | `resourceIneligible`: does not say what is empty. `RAN` |
| status of the thing | those that put it to use | page of the thing | `invalidResourceBlock`: "fill it in afresh", but the box is not on this page |
| plan (hours, days off, capacity): its fields are still there | the same | Customize | `invalidResourcePlan` |
| a day off that ends before it starts | the same, and all of the class | page of the day off | `invalidResourceTimeOff`: does not say whose |
| capacity of a pool | start, changeQuantity, recordExisting | act setCapacity, **no button** | none = 0, so `noLongerAvailable`, "was taken for part of these hours" |
| the unit's item, its place, its place when out, two different ones | start, swap | page of the thing, who may edit it | `stockItemEmpty`, `stockLocationEmpty`, `stockOutLocationEmpty`, `stockSameLocation`: good sentences |
| item has a unit; item and places not archived | start, swap | page of the item or place | **`INVENTORY_DOCUMENT_UNAVAILABLE`** (`document-stock-custody.ts:327`): "You may not do this here, or what it needs is not there any more" |
| which field is its number; the number | start, swap | Customize "Stock moved"; page of the thing | `stockNumberNotLinked`, `stockNumberEmpty` |
| same kind on both | swap | page of the thing | `exchangeOtherKind`: says so |
| belongs to the kind or class | chooseUnit, assignUnit, recordOutage | page of the kind, its edit right; a class has no button | `classMemberRequired` |
| an action with a step for the loss, and one for its stock | return, correctActuals (losses) | Customize, who may change the app | `lossNeedsAction` (`RAN`), `lossStockRequired` |
| the role still moves stock | return, swap, correctActuals | Customize | `stockLinkRemoved` |

## 4. Who, in which stage, and what it does
- **Right to press:** the edit right of the record for all but: exchange (a right of its own, given by name), corrections and taking down time off ("Correct ... hand-overs and returns"), add and take out of a kind (edit right of the kind). **Asked inside too:** read the record, read the thing (`A:129-138`); the stock right when it is stock (`X:1213`); the right to correct for down time entered later than a hand-over may be (`A:290`); the right to change dates for a new end (`A:320`).
- **Stage:** only changeInterval, a new end, changeCount and chooseUnit ask the role's stages; a cancelled record refuses these and an exchange (`X:589`). Cancel, return and the rest go in any stage. All need a yes.
- **Does:** start, return, swap, corrections move stock where the role is linked, both or neither. Those, pause, resume and moments change what is billed; no invoice is changed. A hand-over or exchange may ask that bills are paid (`X:1984`). None writes to the books itself.
- **Where it ends:** the posting of the pair of stock movements (`postUnitTransfer`, `postUnitExchange`, `postUnitCorrection`); the record's own edit for dates that follow (`X:2230`: every must of that record can refuse there); the move of the unit's own stage at an exchange (`X:2358`); the bills rule (`bills-paid-fact.ts`). Not opened there.

## 5. Choices in the code
**Choices:** handed over or only scheduled (`F:205`); days a time may be typed back (`A:297`); goes out late with a new end; dates follow the record; moves stock; status that blocks, now or later; must match; plan; reason for an exchange, same kind; which times are recorded (`records`: down, charge stop, collected, lost, or all); by kind: stop or only tell, from which day it counts, ended; bills paid before it goes out; stages. **Inside a guard:** how long back a correction reaches (31 days, fixed by the drafter: `booking-slot.ts`, `DEFAULT_CORRECTION_AGE_DAYS`). **Nothing:** class or kind (two ways to say one thing: a class has nine steps and no button, a kind has eight and seven).
**Wanted, not there.** Very small: exchange or return without any note box; one button "back" that does not ask when; no yes for a return; a fixed reason list. Very large: a reason that is a must for cancel or for changed dates (changeInterval takes no reason at all); part of it comes back; several at once; "nobody came" by hand and put right; limits for each role on how far dates may move; taking over what is out on the first day; days for corrections chosen by the company; a second person for corrections.

## 6. Faults of today
| | What | Where |
|---|---|---|
| 1 | **Dead end.** "Change how many ... by kind" on a record without lines: 0, 0.5, 1, 2, 3, 100000, nothing: all refused. `RAN` | `X:511`, `C:1143`; the button is written for every record, `booking-slot-kind.ts:946` |
| 2 | **Need on another page.** Empty shop on the job, longer dates: `resourceIneligible`; with the shop filled in again it goes through. `RAN` | `0091:49`, `:61`, `:144` |
| 3 | Musts not marked: time of a correction, new end, note for an earlier time | `W:10072`, `W:7654` |
| 4 | A box asked that has one right answer: "How many" at "Hold by kind" without lines | `booking-slot-kind.ts:884` |
| 5 | No door: setCapacity, noShow, changeQuantity, recordExisting; and outcome of a correction. No button: assignUnit, releaseUnit, recordOutage, members of a class. `READ` | searched `packages/customization/src`; `booking-class.ts:330` writes steps alone |
| 6 | Page full: with dates, exchange, down, stop, collection and "by kind", corrections: "The Jobs page has no room for three more actions". `RAN` | `apply/shared.ts:157` |
| 7 | A role linked to stock can never take over a booking from before | `A:77` |
| 8 | A unit marked down cannot be booked out for its repair: its status is asked for that booking too. `READ` | `0293:1029` |
| 9 | 8 values told under a wrong name (bold in table 2). A value left out reads as a fault of the design (`invalidCalendar`, `invalidCapacity`, `classUnassigned`) or of the program (`invalidImport`) | `refusal-words.ts:160-240` |

## 7. For the next lane, and wishes for `refusals.mjs`
- **`start`, `swap`, `correctActuals` are three acts each** under one name (with stock, without, class or by `records`). State them by `records` and `stock`; else the check meets needs that exclude each other.
- **What the script did not see, added by hand:** `SELECT INTO STRICT` that finds nothing; a text that is no number or no id; a code picked by `CASE` beside `'refused'`; a code returned as text in TypeScript; the second code of a `? :`. **What it sees too much:** every branch of a SQL `CASE`, code after a `RETURN` in a branch that is taken, older functions with another number of arguments. It knows no `IF` inside a `CASE`, so its `guard` is empty there.
- **Wishes:** a rule by place (`at`); the kinds `set-up` and `not this act`; two readings for one place. Without them the `sorted` rules in the `.json` sort 145 of 3,526 places to the stricter kind; the `.tsv` is right, not a new run of the script.
- **Not checked:** stock and groups at the gateway; class acts at the gateway; the calendar left out; the pages by eye (boxes were read in the design and in `W`).
- **Minutes:** all places opened in 9; with presses, draw and this text 16. They were opened once for all acts, so there is no honest figure for one act (`clock.tsv`).
