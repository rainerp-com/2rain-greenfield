# BOOKING-SET-FORM-1: a new set of bookings is made by a form

Status: BUILT (gates green in lane; two reads, the second ACCEPT at 16c63cad3c; full CI rides batch 310)
CI tier: pull request
Branch `packet/BOOKING-SET-FORM-1` from `packet/OPEN-MORE-1`. Critical: rights only by what a signed-in page may send. No migration, table, right, login or kind. The open note it answers: `open-booking-set-form`.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The set of bookings and the calendar with a row for each booked thing were there; only the assistant could make them. Now the form in Customize does, on every record type with two or more bookings. Proven on "flims" and "norps", which no line of the program names.

## For the owner
Several things that are needed together (who drives, and what is driven) are booked, confirmed and cancelled as one: all of it or nothing. Until now a company could change such a set by a form and could not make one. *Try it:* Customize, "Flims: what it books together", choose "A new set: book several together", give it a name and choose what belongs to it; then, in the same form, "the times of all it books can be changed together", and tick the button "Book the new times". *The worst:* a set with the wrong things in it. It books nothing by itself, a second person approves it, and a set can be ended by a later change. Its name stays.

Behind the real sign-in it needs two words of the installer: one of the words for trips, and `addCalendarResourceRowsRevision` for the calendar that comes with it. Nothing opens by this packet.

## How it is made
- **One press, two changes.** A set is refused without a calendar that shows what it books. Where none does, the press also makes one, of the same name and with exactly the chosen bookings; where one does, the set alone. No calendar that stands is changed.
- **The same change as the assistant's.** The form goes through `draftBookingSet` and `draftResourceRowsRevision`, as the assistant does, and a test compares the two.
- **A form may be given the live design** (`fromDesign`, `outOfDesign`). Until now a form had the listed offers alone, so a kind that is worked out of the whole design could have none. General: any kind can say it. The service runs the work on the design and answers for it: what is thrown there and names a type the person may not read reaches them as one general sentence.
- **As many places as there are choices** (`asMany`), for any form that puts things in order.
- **Only what was offered.** The form carries out one of its listed choices, for the bookings this person was shown. Another act written into it by hand (make, add to or end a set) is refused before the design is looked at.
- **A type that is hidden hides its bookings.** Whoever may not read a type is not offered a booking of it or by it, nor a set with such a booking, and no change of theirs, of any kind, may name one (`hiddenIds`).
- **A key from every name.** A name in another script, or that begins with a number, gets a key worked out of it.
- **On the signed-in page** the calendar and the set may go in one change, where each is open. That its times may be changed is still said alone. The database said so already; the program said otherwise for a change made by hand, and now says the same (`everyKindOpened`).

## Cured after the first read
The first read said REVISE: with the whole design behind it, the form could tell the name of a type the person may not read, and end a set of it, by a request made by hand; and a set with such a booking could be made by the form itself. The three points above that begin with "A form may", "Only what" and "A type that" are the cure.

## Limits
- Without the word for the calendar the person fills in the form and reads only that this kind of change is not open yet.
- "Book the new times" moves what the work plan names by a link, as before. Another booking of the set keeps its hours unless it follows the same dates of the record; the review says so before the yes.
- What a set books is added to, and a set is ended, by the assistant alone, as before.
- The form for a booking can be used only by whoever may read both types, as before.

## Proof
| | |
|---|---|
| Two bookings, the plan, the set, its times, the button and the press, all by forms in the real sign-in; not without the word for the calendar, not by who may not change the application; who may not read what is booked is told nothing of it, by form or by hand | `staff-booking-set` |
| Form and assistant alike, the calendar only where it is missing, refusals in words | unit `booking-set-times-customize` |
| What may go in one change | unit `staff-customize` |

## Controls (`test/evidence/BOOKING-SET-FORM-1.expected-red.json`)
`bsf1-only-the-roles-that-were-offered`, `bsf1-times-are-said-alone`, `bsf1-only-what-the-form-lists`, `bsf1-a-hidden-type-hides-its-bookings`, `bsf1-no-error-names-a-hidden-type`. An older one quotes the list that got longer and points at it again: `part-open-set-of-parts-alone`.

## Gates
In the lane, pinned Node and locked libraries: build, both type checks, lint and prettier on the changed files, the naming check, `regen-shared --check`, `check-expected-red`; the two controls and the older one red and restored. Units: the 88 files that name a form of Customize or the layout code, 1,446 tests. PostgreSQL: `staff-booking-set`, `staff-trip-buttons`, `staff-trips-from-nothing`, `staff-open-kinds`. Architecture: reachability and general blocks green; in `dependency-boundaries` three tests of the container guard are red here alone, for they ask `docker ps` and this machine has a stand-in without it. Run again on the cure: `staff-booking-set` with its new part, build, both type checks, naming check, `regen-shared --check`, five controls, 1,049 units (every form of Customize), `staff-customize-page`, `programs-signed`. Left to the full run: `customization-upgrade`, cut off by a time limit.

## For whoever joins
- After OPEN-MORE-1, which it stands on. Suite 911 is provisional.
- `placesOf` takes the offer now: a caller that another piece adds needs it too.

## Test it yourself
The *Try it* above, as an owner who signed in, with a second person who approves.
