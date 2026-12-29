# ROUTES-3A: check a route

Status: BUILDING
CI tier: pull request

**Which blocks make this, and can a company build the same without us?** Its own two record types with a link, a number, addresses and dates with a time; "Work plan: the work is at a place"; "What fits"; a list over an engine's rows; a rule on an action. Yes: all in Customize, by hand or through the assistant, changed and taken off there.
First slice of [ROUTES-3](ROUTES-3.md); refusals, closed places and reasons stand there. Base: main 0e3b8857d with ROUTES-2.

## Rights and grants
None new: no function, login, role, permission or table. Migration 0404 (provisional) writes one line more into the list of closed parts.

## What a company sets up, and what a person reads
- **Work plan at a place** (`declarePlacePlan`) and **What fits** (`declareLoadLimits`, one thing at a time), stored as `placePlans`. Taken off: exactly the design of before.
- **People put stops in order with ordinary edits.** The list "…: order and times", ready to take over: turn, drive, straight line, arrives, done, waits, late by, on board after it, leaves at the latest, all of it (holds, does not hold, not known), what to look at. Two columns beside the trip.
- **"Set off" waits until the trip holds**, or warns: condition `planHolds` of `guardMove`, one more fact, in the same words as the list.
- Straight lines at the company's own speed, and it says so. Only pins a person set. Empty is "not known", never zero; no lines yet is "not known" too.

## The design read (REVISE), answered
- **Must 1:** the whole plan rests on every list and field it is worked out from. Who misses one gets no list and no figure; a refused action says "waits for something you cannot see". Judged for each person (`planTold`), also where a role hides one field.
- **Shoulds 1 and 2** are in. **Should 3** cannot come up: the platform keeps no type with an address to a person's own records. Should 4 is in the page of slice 2, Should 5 in slice 3.

## Done when
| | |
|---|---|
| Worked figures of section 8 that need no booking or search | `test/unit/place-plan-route.test.ts`: finish by 10:00, leave late, pulling limit, two decks, one load over both, all together, after each stop, collected first, back to load, moving aside, no weight, a made-up type without load |
| Two trades and one made-up type on the database | `test/postgres/place-plan.test.ts` (haulage, house calls, and Zorbs on Flims with their lines) |
| Set up, changed, taken off, by form and assistant | `test/unit/declare-place-plan-customize.test.ts` |
| A second company sees and gets nothing; who may not read one part is told nothing | the same database test, with every list taken away in turn (`one-list-away`) |
| Somebody changes a stop at the moment of leaving | the same: nobody waits, it is said, nothing changes |

## Controls (rights only; `test/evidence/ROUTES-3.expected-red.json`)
`rt-every-part-its-right`, `rt-refusal-says-no-part`, `rt-fields-judged-for-the-person`, `rt-closed-in-sign-in`. No bookings are made in this slice. 22 older controls that quote the list of closed parts point at 0404 now; none dropped.
CONTROLS_RUN

## Measured
Arithmetic for 1,000 trips of five stops with two limits: 0.13 s. One page of 4,953 stops, database and all, on this machine beside other work: 0.68 s.
More than 5,000 stops of the last days are refused in words; the list goes back 7 days, up to 366.

## Gates
GATES

## Limits
- A stop is a record of its own, not a line. Bringing and collecting at one place are two stops.
- The most a piece may be is asked of what one stop brings, not of each of its lines.
- Two trips of the same name that leave at the same moment stand mixed in the list.
- The Leave rule asks at that moment only. What is changed afterwards shows in the list.
- A stop added at the very moment of leaving is not seen, as one added just after.
- Shared record types (all companies) cannot be trips, stops or vehicles.

## What opens, and what it means for the owner
Nothing opens with this. When you say yes, each by itself:
- **Work plan at a place** (`declarePlacePlan`): your office can say how work is driven to. It reads where your people go. It books nothing.
- **What fits** (`declareLoadLimits`): your office can say what a vehicle may carry. A wrong number there lets a list say "holds" when it does not.
- **An action waits until the trip holds** (`guardMove`, `planHolds`): somebody can be stopped from leaving. A trip with a missing number cannot leave either, unless the rule only warns.
- **Lists over an engine's rows** stay closed as they are; without them nobody signed in sees the plan.

## Test it yourself
1. Customize: a type "Trip" (Leaves, Back by: date and time; Starts at: address), a type "Stop" (Turn, Minutes: numbers; Until: date and time; Where: address; a link to Trip).
2. "Work plan: the work is at a place", speed 50. "Save a list view", "New list: Stop: order and times".
3. Two stops with pins, turns 1 and 2, one with an "Until" too early: the row says by how much. Change the turn: the times follow.

Filed: a page of the document editor does not say "times are estimates" beside the two columns of a trip; the list does.
