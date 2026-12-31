# ROUTES-3B-1: all that is booked together moves together

Status: BUILT (read: REVISE at 544525f117, three musts, cured here; the same reader reads the difference)
CI tier: pull request
**Since then:** the right “Change times of (a set)” may be given to a role, by the owner's yes of 31 December 2026; `times` and `links` stay closed. See [OPEN-FOUR-1](OPEN-FOUR-1.md).

**Which blocks make this, and can a company build the same without us?** Bookable things, roles of a record, a calendar and a booking set: all there. Widened: the set (`declareBookingSet`), in Customize by the form or the assistant, changed and taken off there. No new block, page or change kind.
Part of slice 2 of [ROUTES-3](ROUTES-3.md), whose page holds the reasons. It knows no trip and no route: any set of any company has it.

## For whoever joins this to main (nothing is renumbered here)
- **Files:** 0404 to 0407 are taken on main, 0408 to 0411 on packet/BATCH-291. Next free on 30 December: 0412 for 3A's file, 0413 for this one. Look again at that moment.
- **`staff_member_closed_part`: take the NEWEST text on main** (today 0407) and add only the lines of 3A (`guardMove`: `kind=planHolds`) and of 3B-1 (`times`, `links`). With the text here, four newer lines would be lost: `noOther`, `posts`, `field` on a linked step, `stockBack`. With the numbers as they are, 0407 runs last and opens ours.
- **`booking_apply_kit`** is still the text of 0141 there, so it can stay as it is.
- **`booking_record_hours`** is written whole again by 3B-2: the text of 0292, still the last on main and in batch 291, with five values more. Look again at that moment.
- **Reader numbers:** operations 285 and 3A's surfaces 292 are taken. Give new ones. Then the schema snapshot and `regen-shared` again.

## Rights and grants
- **One new right for each set that turns this on, NOT approved yet:** “Change times of <set>”. Given by name only, so no role has it until the company gives it to one; the owner's seat has it, as it has every right. Each role's own right to change its hours is asked as well.
- No function, login, role, grant or table is new. Migration 0405 (provisional) replaces two functions that are there: `booking_apply_kit` (text of 0141, with the lines of this packet) and the list of closed parts (text of 0404, two lines more). Both keep who may call them.

## What a company sets up, and what a person does
- **“The times of all it books can be changed together.”** On the record's page a button “Change times of …” shows each role with its time now; a person changes them, reads it and says yes. All move or none, each to its own time.
- **“This role is what that link names”**, always, or left out while the link is empty. When all are booked together nobody chooses it by hand. The role's own Hold can still book another one: it does not look at the link.
- Taken off: the act goes, bookings stay. A retired set keeps Cancel alone.

## How it holds
- Same group, same locks in one order, each member's stage limit, the free time asked without its own old time, one receipt; the same press twice answers the same.
- Two roles with the same thing one after the other move in the order that lets both pass.
- The link is read from the locked record at hold, confirm and change. It names another one, or none, or one where none is booked: refused in words. Cancel is never kept back. What was agreed at hold is pinned, so a later revision of the set changes nothing for it.
- The record's own two dates follow where one role's dates follow today: written once, for all. Two roles that stand by one date and would get two times: refused. An issued invoice does not change.
- A booking begun in the past keeps its start, as for one booking.
- **Working hours set or changed after the hold:** a set is still confirmed and still moved, held to the hours of today. The writer's compare with the history leaves out only the plan that it writes anew. (Confirm had this fault since 0141.)
- A link that has to be filled and is empty is said when the page of Hold opens, before anyone fills in times.

## Done when
| | |
|---|---|
| On the database, on a made-up type | `test/postgres/booking-set-times.test.ts` (9) |
| By the record's own page; working hours published between hold and confirm, and between hold and move | `test/postgres/booking-set-times-page.test.ts` (2) |
| Said, changed, taken off, by form and assistant alike | `test/unit/booking-set-times-customize.test.ts` (5) |

## Controls (`test/evidence/ROUTES-3B-1.expected-red.json`)
`bt-link-says-what-is-booked`, `bt-each-members-right`, `bt-right-by-name`, `bt-one-date-one-time`, `bt-closed-in-sign-in`, `bt-new-hours-still-moved`, `bt-new-hours-still-confirmed`.
All seven red for the declared reason and restored; so are the five older ones whose lines moved (`hc1-dates-unread`, `hc1-dates-order-left-behind`, `x17-s4b1-h3-one-permission`, `x17-s4b1-h6-retire-keeps-cancel`, `dispatch-reviewed-hours`).
Older ones that quote what moved point at 0405 or at the lines as they stand; none dropped.

## Gates
Node 22.24 and PostgreSQL 16 in the sandbox; pins that need Node 22.22.2 were not looked at here.
- Types (both halves), ESLint and Prettier on every changed file, `regen-shared --check`, expected-red validate (8,711 entries), language-coverage preflight: clean.
- PostgreSQL, all pass: `booking-set-times` 9, `-page` 1, `booking-set-customize` 2, `-retire` 1, `-blocks` 1, `booking-slot-ui-states-set` 1, `dispatch-exact-set` 14, `-serving` 2, `booking-commitments` 44, `booking-serving` 5, `hire-dates` 6, `hire-corrections` 7, `-dates` 1, `going-out-late` 5, `migrations` 10, `staff-open-kinds` 1.
- Unit, all pass: `booking-set-times-customize` 5, `customization-booking-set`, `staff-review-kinds`, `change-kind-descriptors`, `ai-builder-parity`, the assistant's first call (still under 16,384 bytes), `step-buttons`, `kind-count`, `part-pairs` and `-1`, and seven near files.
- Architecture: 54 files. Four tests need a real Docker and fail here for that alone (three of the matrix guard, one of the matrix lock).
- Schema snapshot made again on a `C.UTF-8` cluster: two functions differ.
- Not run: the full suites, `customization-upgrade` to its end (it passed the 97 cases it reached in nine minutes), a real browser, a real model call. `scripts/check-records.sh` needs older history than this shallow clone holds.

- After the cures, run again: `booking-set-times` 9, `-page` 2, `booking-set-customize` 2, `-blocks` 1, `dispatch-exact-set` 14, `booking-commitments` 44, `booking-serving` 5, `place-plan` 12, `migrations` 10; types, lint, both generated checks; the two new controls. The five others were not run again: what they quote did not change.
- Also cured from 3A: `place-plan.ts` had a second check of its own for “a whole list”; it is written as the other readers of a design write it now (`canonical-contracts-purity` was red).

## Limits
- At least two roles are left; with one, that role is booked by its own Hold and Confirm.
- Something that has to give its time to another of the same set in both directions at once (a true swap) is refused as not free.
- Another set, or a role that joins a booked set, is a new booking.
- The set's page says that a time is not free, and not whose it is.

## What opens, and what it means for the owner
Nothing opens with this. When you say yes, each by itself:
- **The times of a set can be changed** (`declareBookingSet`, `times`): whoever you give the new right moves a vehicle, a trailer and a person at once.
- **A role books what a link names** (`links`): when all are booked together, what the record names is what is booked. The role's own Hold can still book another one.

## Test it yourself
1. Customize: a type with two roles in a booking set. “What it books together”: “the times of all it books can be changed together”.
2. On a record: Hold and Confirm the set. Give your role “Change times of …”.
3. Press it, change one time so that it meets another booking: nothing moves. Choose a free one: both move.
