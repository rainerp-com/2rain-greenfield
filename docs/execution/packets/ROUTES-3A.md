# ROUTES-3A: check a route

Status: BUILT (gates green in the lane; one independent reader follows)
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

## The read of the code (REVISE at d7b9f30c64), answered
- **Must 1:** the list of the lines stands in what a plan rests on, with every total of lines. Who may not read them gets no list, no figure, and no reason in a refusal.
- **Must 2:** where minutes, leaving, a pin or the order is not known, no arrival, beginning, leaving, wait, late, way back or latest is told; nor, without an order, a drive or a sum on board. Every column is tested for it.
- **Shoulds:** no latest leaving while something of the load is not known; tests over midnight and over both changes of clocks; the limit of 5,000 is said below; a control takes the lines' list away.
- Found on the way, and cured: links that a plan names could not get “set later” (`link-set-dependents.ts` did not know them), so a stop could never be put into a trip after it was made.

## Done when
| | |
|---|---|
| Worked figures of section 8 that need no booking or search | `test/unit/place-plan-route.test.ts`: finish by 10:00, leave late, pulling limit, two decks, one load over both, all together, after each stop, collected first, back to load, moving aside, no weight, a made-up type without load |
| Two trades and one made-up type on the database | `test/postgres/place-plan.test.ts` (haulage, house calls, and Zorbs on Flims with their lines) |
| Set up, changed, taken off, by form and assistant | `test/unit/declare-place-plan-customize.test.ts` |
| A second company sees and gets nothing; who may not read one part is told nothing | the same database test, with every list taken away in turn (`one-list-away`) |
| Somebody changes a stop at the moment of leaving | the same: nobody waits, it is said, nothing changes |

## Controls (rights only; `test/evidence/ROUTES-3.expected-red.json`)
`rt-every-part-its-right`, `rt-lines-their-own-list`, `rt-refusal-says-no-part`, `rt-fields-judged-for-the-person`, `rt-closed-in-sign-in`. No bookings are made in this slice. 22 older controls that quote the list of closed parts point at 0404 now; none dropped.
All five red for the declared reason and restored.

## Measured
Arithmetic for 1,000 trips of five stops with two limits: 0.13 s. One page of 4,953 stops, database and all, on this machine beside other work: 0.68 s.
**More than 5,000 stops in one read: the whole list is refused in words, and nothing of it is told.** 200 trips of 60 stops are 12,000. The list reads from some days back (7, up to 366) and everything planned ahead. A company with more takes a shorter period in the list, which helps with what is past; it cannot leave out what lies ahead, so whoever plans more than 5,000 stops ahead has no such list, only the two columns beside each trip and the rule on the action. 60 stops a trip were not measured.

## Gates
Node 22.24 and PostgreSQL 16 in the sandbox; pins that need Node 22.22.2 were not looked at here.
- Types (both halves), ESLint and Prettier on every changed file, `regen-shared --check`, expected-red validate (8,703 entries), language-coverage preflight: clean.
- Unit: `place-plan-route` 16, `declare-place-plan-customize` 7, `customization-upgrade` 150, `change-kind-descriptors` 280, `customization-ai-draft-gates` 11, `customization-two-stage-draft` 9 (the assistant's first call stays under 16,384 bytes), `staff-review-kinds` 12, `ai-builder-parity` 51, `part-pairs` 116 and `part-pairs-1` 188, `guard-move-customize`, `record-facts`, `role-reads`, `link-start`, `source-lists`, `record-parts` and 12 near files: all pass.
- `part-pairs-generate`: both new parts with every other part of Customize, in both orders: none is refused. `part-pairs-2` to `10` were not run again; the generator had just compiled the same sets.
- Architecture: 22 files. Four tests need a real Docker (`docker ps`) and fail here for that alone: `dependency-boundaries` 17, 18, 19 and `repository-hygiene` 10. 
- PostgreSQL: `place-plan` 12, `step-late` 10, `record-facts-linked` 6, `staff-open-kinds` 1, `guard-move` 7, `source-lists` 12, `migrations` 10: all pass.
- Schema snapshot: made again on a `C.UTF-8` cluster; one function differs, by the new line.
- Not run: the full suites, a real browser, a real model call, `part-pairs-2` to `10`.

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
