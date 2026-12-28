# ROUTES-2B: which stops go with whom, and in what order

CI tier: pull request

Status: BUILDING, 28 December 2026. The search of [ROUTES-2](ROUTES-2-design.md), sections 3 and 4, on top of [ROUTES-2A](ROUTES-2A.md). Owner, 28 December 2026: "Build the route search".

## What it is

One pure file, `packages/canonical-model/src/route-search.ts`. No page, block, storage, right or migration. Nothing calls it yet.

- `planRoutes`: a whole day, all runners and all work.
- `fitInRoutes`: one new piece of work beside a plan that stands; nobody else moves. It gives the best place with each runner, the cheapest first.

It knows runners, work, stops, goods and a base (where a runner loads). A company calls them what it likes.

## Rules it keeps

1. It never decides that something fits. Every route it keeps or shows has passed `checkRoute`.
2. A piece of work is placed whole or not at all, all its stops with one runner and in their order.
3. As much work as possible, the highest priority first: one urgent piece goes before ten ordinary ones. Then the lowest sum of what the company says matters. Then fewer runners. What is still equal after that is settled the same way every time.
4. Work marked "keep" stays with its runner at its time. Where that no longer works, that runner gets nothing new, and it is said.
5. What is already on board stays with its runner.
6. Back to the base to load again is a stop it may add by itself.
7. Same input, same answer, whatever order the input is in. It counts steps and reads no clock; when they are used up it gives the best it has.
8. 20 runners and 100 stops at most. More is refused, never cut.
9. What was not placed is named with a reason. "No room found" is what a search says, never a proof.

## Left for later

Loading places (how many load at once) couple the runners: slice 2. Reading a company's records, the blocks, the writer: after batch 283. Company code only feeds `suits` (not allowed, or costs so much) and chooses between routes that passed.

## Proof

- 200 small made-up days (up to 2 runners, 5 stops) against every plan there is: never better than the best, the same in 199, dearer in 1, never less work placed.
- Every plan checked again from its own output alone.
- The design's figures: back to load twice, a kept stop, one urgent piece before ten.
- Largest size, measured on the laptop, three made-up days: 1.5 million steps, the default, take about 3.5 s. Four times as many gave a plan about 6% cheaper on one of them. A first plan of 100 stops takes about 1 million steps, which it always finishes, over the budget if it has to.
- To make it fast the checker keeps running sums, and a caller may say that it was read before (`read`). The plan it returns is checked in full once more.
