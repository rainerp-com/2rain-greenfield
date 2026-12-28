# ROUTES-2C: how many can be somewhere at once

CI tier: pull request

Status: BUILDING, 28 December 2026. The loading places of [ROUTES-2](ROUTES-2-design.md), section 7 and slice 2, on top of [ROUTES-2A](ROUTES-2A.md) and [ROUTES-2B](ROUTES-2B.md). Owner, 28 December 2026: "Add loading places".

## What it is

One new pure file, `packages/canonical-model/src/route-turns.ts`, and additions to `route-check.ts` and `route-search.ts`. No page, block, storage, right or migration. Nothing calls it yet.

Something shared has a number: so many may use it at once. A loading place is one case; a washing bay, a customer's gate with one door, or a test bench are others. The engine knows none of these words. A stop, or the base, names what it shares, or nothing.

## Rules it keeps

1. From when a stop begins until it leaves, it uses what it shares. Waiting for a turn does not use it. A stop that takes no time uses nothing.
2. At no moment do more use it than its number says, over all runners together, and with what is taken by others outside this plan (`taken`).
3. `checkRoute` still decides whether one route works. It is told when the shared thing is full, and finds the earliest end around that. Where it finds no turn at all it says `noTurn`; where the turn it finds makes a later stop too late, that stop is named as too late.
4. Who goes first is settled by the search. It may let somebody load earlier or later than alone would be best, never outside a window or a day.
5. A route that is shown says its times and its turns. Handed back as the plan that stands, with its times, they are kept: `fitInRoutes` moves nobody else's turn, and `planRoutes` begins from them.
6. Work that fits nowhere only because there is no turn is named so (`noTurnFound`). That is what a search says, never a proof.
7. Nothing shared: the same plans and the same steps as before.

## Left for later

Where the number comes from (a bookable resource and its bookings), the blocks, the writer that books the turns: after batch 283.

## Proof

- The design's figure: opens 06:30, half an hour each, three go out: ready 07:00, 07:30, 08:00.
- 60 made-up days (2 or 3 runners, 3 or 4 pieces of work, one or two doors) against every way to share out the work, every order, every trip back and every order of turns: never better than the best; 55 of 56 the same, 1 with one piece less placed; the door mattered in 18. (4 left out, for a place that is the base.)
- Every shown route checked again from its own words, and all turns counted together.
- With nothing shared: the same plan, cost and number of steps as before, at 100 stops.
- 24 deliberate faults. Six were seen by no test: two have one now; one part (another order for one runner, where no turn is found) turned out to matter only on large days, 16 pieces of 100 without it and none with it, and has a test at that size; one part was worth nothing at any size and is gone. Two are choices of the search and no rule: how often turns are given out anew, and who goes first. They change a plan by about 1%, and are measured, not tested. How many places are tried (4) is one more such choice, worth 2 to 4%.
- Largest size on the laptop, 100 stops and 20 runners: 4 to 6 s with one to three doors at the default steps. One door for 100 loads of ten minutes is 1,000 minutes for a day of 720: 68 were placed, 72 is the most there could be.

## Known limits

- Who goes first is a search: "no turn was found" may be wrong now and then (1 of 56 above).
- `fitInRoutes` moves no other's turn, so it may say no where a whole day planned again would find room.
- Read once by somebody else; what that found and how it was mended stands in [ROUTES-2B](ROUTES-2B.md), Review.
