# FIT BOOKING: booking, hand-over, what falls due, places on a map

For the owner, in plain words:

- **The good news.** Booking is already built the way you want. In an empty company there is no booking anywhere: I opened 140 addresses in a new company and found no menu place, list, button, field, right or report line for it. A company makes its own record book another, and only then the buttons come. The extra parts (exchange, down time, lost, collected, and so on) are added one by one.
- **What a small business meets all the same.** Five places, all in Customize or in the assistant. The two worst: the link "Company address and map settings", with a page that speaks of "Demo Maps" and a limit in US dollars; and two long forms for booked things that stand in Customize of every company, whether it has anything to book or not.
- **What hurts a business that does book.** This is the bigger half.
  1. **It can never stop.** Once something can be booked, that can not be taken off again. The app answers "Retire every role that books Kiln first", and there is no way to do that.
  2. **It can not grow.** A company that began with simple appointments and later wants to record hand-over and return must start a second booking beside the first one.
  3. **It can not bring its running business in.** A thing that went out three months ago can not be entered with its true day. I tried 90 and 20 days back; both were refused.
  4. **The driver gets the office.** Who may record a hand-over may change the whole order as well: 13 of the 17 booking actions hang on one right.
- **What the biggest one lacks.** A set of bookings that is handed over together, more than one place in use at the same time, and forms for four parts that only the assistant can make today.

**What I propose, with one example.** Mira has a pottery with two kilns that friends book by the hour. She writes "let a firing book a kiln". She is asked two things: what books, and what is booked. From then on a firing has one button, "Book", with a day and a kiln; one yes and it is done. Today she gets Hold, then Confirm, and a hold that quietly runs out after 15 minutes. A year later people begin to take small kilns home. The first time she writes "taken home" the assistant says once: "Do you want to record when a kiln goes out and comes back?" She says yes. Her old bookings stay as they are, new ones get "Hand over" and "Return", and the two kilns that are out already are entered with their true day. Three years later she stops lending. She presses "Stop using this". The two open loans can still come back; after the last one the buttons are gone and every old loan can still be read.

**Order:** first the way out and the way to grow, then the driver's own right, then the five places a small business should not see.

*Questions for you are at the end: four.*

---

## How this was proved
Main `412a72fd20`. `RAN` = run and seen, `READ` = read in the code at that place.
- **Empty company, real server and PostgreSQL** (`startComposedApplication`, seed `blank`): 140 addresses fetched as the owner (many are the same page with other filters or items), by following links from the first page, and every visible text searched for booking words. RAN.
- **Customize drawn for five designs** (empty; two own record types; a timed booking; a tracked booking; one with eight extra parts), with a made-up business: a firing books a kiln. No shipped code names either. RAN.
- **A live booking on PostgreSQL**, plain and with extra parts, and hand-overs dated in the past. RAN.
- Full list of places, with `file:line`: `BOOKING.json` (27 parts, 61 places, 41 of them RAN).

Short names below: `slot.ts` = `packages/customization/src/booking-slot.ts`, `cust.ts` = `apps/web/src/customize-screen.ts`, `reg.ts` = `apps/web/src/component-registry.ts`, `0059` = `db/migrations/0059_booking_fulfilment.sql`.

## 1. The core
**One record books one named thing for a time.** Nobody else can book that thing for the same time. The promise is kept by the engine under a lock, in every way in.

| Asked today before the first booking | Truly needed? |
|---|---|
| A record type that books, one that is booked, each with a name and a list | Yes. The one to be booked could be made in the same step, as the form of the real sign-in does (`reg.ts:3452`) |
| "Record that books", "Record it books", "Name of the booking" (`cust.ts:10753`) | The first two yes. The name can be that of the booked thing |
| "Track hand-over and return" and the late days, on the same form | No: they are the part "hand over and take back" |
| A name that is permanent, and tracked or not that is permanent (`cust.ts:10753`, said on the form) | No: section 5 |
| How long a hold lasts, 15 minutes (`slot.ts:127`) | Filled in by itself, and shown nowhere on the form. It is there for a part ("keep it for me") |
| The company's clock | Filled in at installation (`apps/api/src/composition-root.ts:170`). Handed to COMPANIES |
| A booking belongs to one company (`slot.ts:528`) | Yes; filled in by itself when there is one company |

Steps for one plain booking today: open the record, Hold, choose hours and thing, Confirm, yes. "Book" in one press was planned and is always empty (`book: null`, `slot.ts`, `bookingTaskIds`). RAN: with nothing booked the page shows one button, Hold; held: Confirm and Cancel; confirmed: Cancel and Hand over.

## 2. The parts
Each stands in `BOOKING.json`. "Off" = can it be taken off today.

| Part | Needs first | Not beside | Added alone today | Off |
|---|---|---|---|---|
| One record books one thing (core) | own record types | reserve a number | yes | **no** |
| Hand over and take back | core | booked together | **only when the booking is made** | **no** |
| Booked only in chosen stages | core, stages | | yes | yes |
| A thing in a chosen state takes no booking | core | | yes | yes |
| Working hours, days off, many at once | core | | yes | yes |
| Only what fits the work | core | | assistant only | yes |
| Reserve a number of like things | own record types | core, for the same thing | assistant only | yes |
| Ask for some of a kind | core | reserve a number | yes | yes |
| Several bookings at once or none | core, a calendar | hand over | assistant only | yes |
| The booking takes the dates of its record | core | | yes | yes |
| Change the dates | core | | yes | yes |
| Goes out after its booked end | change dates, hand over | | yes | yes |
| Exchange it for another | hand over | | yes | yes |
| Put a hand-over or return right | hand over | | yes | yes |
| It is lost | hand over | | yes | yes |
| Time it did not work | hand over | | yes | yes |
| The charge stops before it is back | hand over, price by time | | yes | yes |
| It is collected before it is back | charge stops | | yes | yes |
| Handing over moves stock | hand over, stock | booked together | yes | yes, while none is out |
| A reading of a meter | own record types | | yes | **no** |
| Due again | own record types, stages | | yes | yes |
| A stage is late | stages | | yes | yes |
| A small map beside an address | address | | yes | only with its address |
| A list as a map | address, list | | yes | yes |
| Take over what is already out | hand over | | **missing** | |
| Counted things a customer keeps and gives back | own record types | | **missing** | |
| Stop using a booking, keep its history | core | | **missing** | |

"Who has it now", "What this record has now" and "Where it is" (`packages/canonical-model/src/has-now-source.ts:84-100`) are not a part to add: they appear on a record only when something is had. That is right as it is. RAN on the empty company: nothing.

Check on a business that is none of the eight, a choir that lends robes and books a hall: the hall is the core alone; the robes need "hand over" and "ask for some of a kind". Nothing else is met before it is added. It also needs "what is already out", which is missing.

## 3. Everything a part shows
61 places are in `BOOKING.json`. By how they are kept away (counted by the script that wrote the file):

| Kept away by | Places |
|---|---|
| the company adds it | 33 |
| always there | 16: 13 lines the assistant reads, 2 forms, 1 link |
| only with data, or once a fitting record type exists | 10 |
| left out when we compile (no door at all) | 2 |

Looked at and found empty for a company without booking (RAN, 140 addresses): menu, first page, lists, columns, forms, "More details", record pages, buttons, messages, search. READ, each made only from what the design declares: rights (`slot.ts:861`, `:1196`, `:1226`), automation triggers (`packages/canonical-model/src/booking.ts:1375`), sources for lists and reports (`has-now-source.ts`, `due-again-source.ts:285`, `step-deadline-source.ts:80`, `booking-facts-source.ts`, `service-due-source.ts`). No setup step, guide or tour of this lane was found. NOT CHECKED: papers.

## 4. The leaks, worst first
**For A and B: 5.**

| | What they meet | Where | Proof |
|---|---|---|---|
| 1 | "New record with a booked period", a folded form with 16 fields and those of a paper to sign, in Customize of the real sign-in. It asks only whether a customer list can be read, and every company has one | `reg.ts:3645`, `packages/postgres-provider/src/staff-design-draft.ts:208` | READ; RAN: an empty app offers Item, Location and Party |
| 2 | "For things you hand over and take back that are also in stock", 7 fields, same page. It asks only whether items and places can be read, and every company has both | `reg.ts:5419`, `packages/postgres-provider/src/staff-field-preview.ts:896` | READ; RAN as above |
| 3 | "Company address and map settings" and its page: "Demo Maps", "Google Maps (supported non-EEA demo)", "Provider account reference", "Monthly spend limit (USD)", with no address field anywhere | `cust.ts:3733`, `:8023` | RAN twice: real server and drawn page |
| 4 | "Let one record book another", as soon as the company has two record types of its own, whatever they are | `cust.ts:10743` | RAN: not there with none, there with two |
| 5 | The assistant reads 13 lines about this lane before each change: 13 of 109 lines, 1,824 of 13,015 letters | `packages/customization/src/ai-draft-kinds.ts:970`, `ai-draft.ts:2071` | RAN, counted with `drafterCatalogLines()` |

**For those who do book (C, D, F): 4 more.**

| | What they meet | Proof |
|---|---|---|
| 6 | Twelve new forms in Customize at once, the moment the first tracked booking is made (39 forms before, 51 after). None is explained by a need | RAN |
| 7 | Hold and Confirm as two steps, and a hold that ends after 15 minutes, for somebody who only wants to book | RAN |
| 8 | One right carries 13 of the 17 booking actions, and it is the right to edit the whole record (`slot.ts:1097`). Exchange has its own; 3 corrections share one | RAN, counted from the design with eight extra parts |
| 9 | "Retire every role that books {X} first." (`slot.ts:705`): advice nobody can follow | RAN |

## 5. What stays guarded when it is not seen
- **The lock on time** never goes away: two bookings of one thing, archiving a thing that is booked (`booking.activeAllocation`), a hand-over while it is still out (`booking.capacityTaken`). They sit in the database, not on the page.
- **A record that is booked cannot be archived** by a person who may not see bookings. They must be told that something holds it, without who. "Who has it now" does this already for a person without the right: it says that it is held, not by whom (`packages/postgres-provider/src/who-has-read.ts`).
- **Hiding would cause wrong money** in two cases. A price that charges from hand-over to return, when the return cannot be seen by who bills. And down time that a rule does not look at. Both are refused when the part is added (`booking-slot-pause.ts:125`, `booking-slot-stop.ts:79`). Keep that.
- **Hiding would cause wrong stock** if the stock link went while things are out. Refused in the database at every change of the design (`0224_unit_stock_books.sql`, `booking.stockUnitsOut`). This is the right pattern for every take-off in this lane.
- **"Due again" is only a note.** A thing that falls due before its booking ends can be booked; the list to choose from does not say it (`test/helpers/block-pairs.ts:1991`). Who chooses must see it: that belongs to the part.

## 6. Adding it later, and stopping
| On that day | What happens | Proof |
|---|---|---|
| Booking is added | Old records stay, without a booking. Good | READ |
| Hand over and take back is added to a booking that exists | Refused: "Firing already books a “kiln”; choose a new role name". A second one beside it works, and then the page has both for ever | RAN |
| What is already out is entered | Hold from 90 days ago: `booking.startInPast`. Hand-over dated 90 days ago: `booking.effectiveTimeOutsideBound`. 20 days ago, with 31 late days allowed: `booking.invalidStart`, because the booking itself can only begin now | RAN |
| Due again is added | Every old record needs its last day once, else it reads "not known". That is honest. A file import of the two start fields does it | READ |
| Reading of a meter is added | Old readings count. A drop nobody explained reads "not known" from that day | READ |
| A booking is no longer used | Not possible (`slot.ts:92`, `:274`, `:304`). The thing stays bookable, the buttons and the rights stay | RAN |
| A meter reading, a placed map is no longer used | Not possible: the change has no such choice (`change-kinds/add-meter-reading.ts`; `apply/map.ts:37` only adds) | READ; RAN for the meter |
| Any extra part is no longer used | Works, and says what stays. Tested off and on for eight of them | RAN |

**The engine is ahead of the doors.** It can already record a booking from before with its true days (`recordExisting`, `packages/postgres-provider/src/booking-capability-executor.ts:152`, ADR-0082 "Record existing booking"), and each booking already keeps for itself whether it is tracked (ADR-0082). A set that is taken off keeps Cancel until the last booking is let go (`booking-set.ts:469`). So growing, moving in and stopping are mostly doors, not new engine work.

## 7. The top end: where it ends for G
| Limit | Where | Meaning |
|---|---|---|
| 24 buttons on one record page | `packages/customization/src/apply/shared.ts:156` | RAN: 4 tracked bookings, or 8 timed ones, fill a page. One with the extra parts tried takes 19 |
| One live booking of a kind on a record | `0129_booking_owner_live.sql:38` | Several things on one order need lines, each with its own booking. Works |
| A set: 2 to 20, timed only, never fewer | `booking-set.ts:29`, `:68`, `:78` | A tent, a pump and a heater can not be handed over as one |
| Many at once is for booking only; one hand-over at a time | `docs/execution/packets/RESOURCE-ALLOCATION-1.md`, said on the form | A hall for 200 that is really in use by two groups |
| Late recording at most 31 days; corrections 31 days, fixed | `booking-binding-schema.ts` (`MAX_BOOKING_BACKDATE_DAYS`), `slot.ts:125`, `:655` | The rule allows 90, no form asks |
| Calendar of things: 20 rows, 31 days | `resource-rows-revision.ts:35`, `resource-window.ts:123` | 400 machines are 20 pages |
| Map: above 512 records nothing is drawn; 100 on a page | `map-page.ts:140`, `:96` | A round of one day is fine, all customers are not |
| Due again: 64 rules and 64 meters in a company; above 50,000 due nothing is told | `due-again-schema.ts:85`, `due-again-source.ts:27` | Enough, if one rule serves many record types. Today a rule is for one type |
| A record shared by all companies cannot book | `slot.ts:1001` | NOT CHECKED: two own companies that share one machine |
| Four parts without a form: what fits, reserve a number, several at once, the calendar of things | no such form in `cust.ts`; the builder entry of two has no fields (`change-kinds/booking-set.ts:45`, `resource-rows-view.ts:47`) | A company that does not ask the assistant never finds them |

## 8. People
In a company of 40: **the office** books, changes dates and exchanges; **a driver or counter** hands over and takes back; **a mechanic** reads meters, says "down" and "works again", sees what is due; **the bookkeeper** sees when it was out, and stops a charge; **the owner** sets it up. Everybody else needs "it is out" at most.

Can the others be spared? *Seeing*, yes: bookings and what is free have rights of their own (`slot.ts:861`, `:1226`). *Doing*, only by hand: every button hangs on the right to edit the record. A driver who may hand over can also cancel, change dates and edit the order. A company can take each action away from each role one by one (`apply/permission.ts:10`): with eight extra parts on, 11 of 13 actions for one driver role.

## 9. The table
| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| One record books one thing | never | never | later | needs | never | later | needs | later |
| Hand over and take back | never | never | never | needs | never | later | needs | later |
| Only in chosen stages | never | never | later | some people | never | later | needs | later |
| A state that takes no booking | never | never | later | needs | never | later | needs | later |
| Hours, days off, many at once | never | never | later | some people | never | later | needs | later |
| Only what fits the work | never | never | later | some people | never | later | needs | later |
| Reserve a number | never | never | never | later | never | later | needs | later |
| Ask by kind | never | never | never | later | never | later | needs | later |
| Several at once or none | never | never | never | later | never | later | needs | later |
| Dates of the record | never | never | later | needs | never | later | needs | later |
| Change the dates | never | never | never | needs | never | later | needs | later |
| Goes out after its end | never | never | never | later | never | later | needs | later |
| Exchange | never | never | never | needs | never | later | needs | later |
| Put right | never | never | never | some people | never | later | some people | later |
| Lost | never | never | never | later | never | later | needs | later |
| Down time | never | never | never | later | never | later | needs | later |
| Charge stops | never | never | never | later | never | later | needs | later |
| Collected | never | never | never | later | never | later | needs | later |
| Moves stock | never | never | never | later | never | later | needs | later |
| Meter | never | never | later | needs | never | later | needs | later |
| Due again | never | never | later | needs | never | later | needs | later |
| A stage is late | never | never | later | later | later | later | needs | later |
| Small map | never | never | later | some people | never | never | some people | later |
| List as a map | never | never | later | some people | some people | never | some people | later |
| Take over what is out | never | never | never | missing | never | later | missing | missing |
| Things kept and given back | never | never | never | missing | missing | never | missing | missing |
| Stop using it | never | never | later | later | never | later | needs | missing |

## 10. What I propose
No second, simple booking. The one engine, the one kind of change, with these doors.

**The engine**
1. **Tracked becomes a part of its own** on a booking that exists. Bookings made before it end as they began; new ones are tracked. Widen `addBookingSlotTasks` (all other extras are there). Name and steps stay.
2. **"Stop using it"** for a booking, copied from what a set does: nothing new can be held or confirmed; Cancel, Return and corrections stay until the last one is closed; then the buttons and rights go and the old bookings stay readable. Added again under the same name, it goes on. Widen `declareBookingSlot`. The same small choice for a meter reading and a placed map.
3. **A door to `recordExisting`**: one button, "It is out already", and a file import, with the true day, a reason and the right to correct.
4. **A right of its own for hand over and return.** On the day it comes, whoever may do it now keeps it.
5. **Hold and Confirm in one transaction** as "Book", with one yes. "Keep it for a while first" becomes a part.

**The screens**
1. The two forms of the real sign-in and "Let one record book another" go behind one place, "Things you book or lend", opened by the person or by the moment of need. Not a hide switch: the list of parts is one list, and each says in one line what it is for.
2. "Company address and map settings" appears with the first address field.
3. After the first booking: the parts that fit, by need, one line each, not twelve open forms.
4. Forms for the four parts that have none, with the general form the other kinds use.

**For each part**
| Part | Declared in | Appears when added | Without it the engine | First five minutes |
|---|---|---|---|---|
| Core | `declareBookingSlot` | Book, Cancel, two rights | knows no booking | "What books? What is booked?" Then the first real booking, offered at once |
| Hand over | `addBookingSlotTasks` | Hand over, Return, the time out | ends a booking by the clock | "Is something out now?" and a list to fill in |
| Stages, states, hours, fits, dates | as today | one rule | takes every free time | one question, and an example of a refused booking in its own words |
| Number, kind, together | as today | one more way to book | books by name | the kinds, filled from a choice the thing already has |
| Change, exchange, late, right, lost, down, stop, collected | as today | 0 to 4 buttons each | refuses in words | offered when a person meets that refusal |
| Stock | as today | stock moves with it | moves no stock | fill item and places for all things in one list |
| Meter, due again | as today, meter gets an off | "Due" on the record | keeps the number as a number | "When was it last done?" for every record in one list |
| Late stage | as today | a list | says nothing | choose the stage, see at once what is late today |
| Map | as today | the map | keeps the address | the first address on the map, its cost said before |

**Moments of need** (offered once, in plain words, never added by itself): the same thing named on two records with days that touch → core. "Picked up", "brought back" typed in a note → hand over. A booked thing refused because it is still out → exchange, or change dates. The same job made for one record a third time → due again. A number field that only grows → meter.

**What one shared mechanism must be able to do for this lane**
- Know that a part needs another, and that two cannot stand together.
- **Three states, not two**: not there, there, and *ending* (nothing new, the open ones can finish). Leaving asks the engine "what is still open?" and says it with the number.
- A part that hangs on one booking of one record type, not on the company: a company may track kilns and not halls.
- Bring its buttons, rights, lists, words for the assistant and its form together, and take them away together.
- Ask for what old records lack, all in one list, on the day it is added.
- Say to a person without the right that something holds a record.

**My hardest case.** H sells its rental side on 1 June. 14 machines are out, 3 of them in stock, 2 with a running price, 5 sets are reserved for July, and a workflow starts at each return. "Stop using it" must refuse new bookings at once, let the 14 come back with stock and last bill, name the 5, say that the workflow will have nothing left to start it, keep three years of history for the books and the tax, and leave the clocked hours and repairs of the same machines untouched.

**The order** (most taken from the eyes of A and B for the least work)
1. The address and map link, and the two forms of the real sign-in: shown only where they fit or are asked for. Screens only; no risk for bookings. Takes away leaks 1, 2 and 3.
2. The assistant's list and "Let one record book another" behind one line, "book or lend things". Leaks 4 and 5, and 6 for D. Risk: the assistant must still find it when asked; test with ten requests.
3. "Stop using it", and hand over as a part added later. Nothing for A and B to see, but it makes saying yes safe. Risk, Critical: a thing left out with no way back (cure: the count under the lock, as for stock); a price that counts from a hand-over that old bookings do not have (cure: refuse the price rule for them by name).

The driver's right comes next. Risk: somebody gains or loses a right on the day of the change. Cure: it is given to exactly those who have it now, and the approver reads their names.

**One test for each part**, on a made-up company of kilns and firings: *with the part not added, its words, buttons, rights, sources, triggers and assistant lines are in none of the pages, the catalogues or the assistant's text; with it added they are; with it stopped they are gone again and the old records read the same.* For each part, the word looked for:
core "Book" · hand over "Return" · stages "can be booked on" · states "cannot be booked" · hours "available" · fits "allowed for this" · number "Reserve" · kind "by kind" · together "all at once" · dates of the record: Hold asks for both times · change "Change dates" · late "Until when it is out now" · exchange "Exchange" · put right "never happened" · lost "lost" · down "is down" · charge "Stop the charge" · collected "is collected" · stock: a hand-over moves none · meter: a lower number is stored without a question · due again "Due" · late stage "late" · small map and list map: no request leaves for a map · moving in "out already" · kept things "still has" · stop: with one thing out it says "1".

## 11. New parts on their way (records pushed since 28 December)
- `GOING-OUT-1` (in main): out after its booked end, and paid before it goes. Both as parts a company adds.
- `ROUTES-3` (paused, not in main): trips and stops, and "change times" of a set, with a new right that waits for the owner. As parts, closed.
- `DATES-CREDIT-2`, `CANCELLED-CHARGES-1` (in main): charges after corrected or cancelled bookings. For everybody who bills by time; nothing new to see.
- `BUILT-IN-OUT-1` (in main): no order or invoice of our own any more. For everybody, and it is why an empty company shows no booking.
- `CURRENCY-1` (not in main) speaks of a register of parts, `engine-parts.ts`. The lane for the shared mechanism should start there. READ in its record only.

## 12. Handed over
- **RECORDS**: "New address field" stands in Customize of an empty company (RAN); how an address field or record type is taken off.
- **SCREENS**: the calendar of booked things (20 rows, 31 days, assistant only).
- **ASSIST**: all 109 lines go to the assistant for every company, not only ours.
- **PEOPLE**: one Customize page with every form; taking actions from a role one by one.
- **COMPANIES**: the company's clock is set at installation.
- **BILLING**: the real time out as a figure, and the price rules that read it.

## 13. Not checked
The two sign-in forms in a browser. Whether each booking button can be taken off by the button block. Maps with a real provider. Speed with many bookings. One machine shared by two own companies. Papers. Some older database limits may have been replaced by later files.

## 14. Questions for the owner
1. **May "hand over and take back" become a right of its own?** It changes who can do what. *I recommend yes; everybody keeps what they have on the day it comes.*
2. **How far back may a company enter what is already out when it starts with us?** Today 31 days at most, and in fact not at all. *I recommend any past day, only when moving in, only for who may correct hand-overs, with a reason.*
3. **One press "Book" with one yes, instead of Hold and then Confirm?** You decided that a person confirms every booking step but the hold. *I recommend yes: it stays one yes by a person, and who wants to hold first adds that.*
4. **When a company stops using a booking, may its old bookings stay readable for those who could read them?** *I recommend yes, always; nothing is deleted.*
