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
3. As much work as possible, the highest priority first: one urgent piece goes before ten ordinary ones. Then the lowest sum of what the company says matters. For how even the days are, somebody who could go out and does not has a day of nothing. Then fewer runners. What is still equal after that is settled the same way every time.
4. Work marked "keep" stays with its runner at its time. It may change its carrier. `planRoutes` takes the plan the day had, and what is kept begins from that. Where a kept piece no longer works it is named, and that runner gets nothing new.
5. What is already on board stays with its runner.
6. Back to the base to load again is a stop it may add by itself.
7. Same input, same answer, whatever order the input is in. It counts steps and reads no clock; when they are used up it gives the best it has. For one piece with one runner it thinks of at most 4,000 orders and checks at most 400, the simplest and shortest first; work of three stops or more goes in together or in two groups.
8. 20 runners and 100 stops at most. More is refused, never cut.
9. What was not placed is named with a reason. "Not even alone" is said only where every way was tried; "no room found" is what a search says, never a proof.

## Left for later

Loading places (how many load at once) couple the runners: slice 2. Reading a company's records, the blocks, the writer: after batch 283. Company code only feeds `suits` (not allowed, or costs so much) and chooses between routes that passed.

## Proof

- 200 small made-up days (up to 2 runners, 5 stops) against every plan there is: never better than the best, the same in 199, dearer in 1, never less work placed.
- Every plan checked again from its own output alone.
- The design's figures: back to load twice, a kept stop, one urgent piece before ten.
- Largest size, measured on the laptop with 100 stops: the default of 1.5 million steps takes 3 to 4 s, and is hardly better than the first plan (2 to 3 s, always finished, over the budget if it has to). 5 million steps, 11 s, gave a plan 11% cheaper. With fewer stops the default does more. A caller that can wait gives more; one that serves a page has to run it where it holds nobody up.
- To make it fast the checker keeps running sums, and a caller may say that it was read before (`read`). The plan it returns is checked in full once more.

## Review

One independent read, 28 December 2026: REVISE, seven blocking points and six small ones, all mended and each with a test: input that never came to an end; "not even alone" said without having tried; kept work that works but was dropped, with its runner's day; kept work that could not change carrier; a best place that was not the best; standing plans taken that contradict the input; even days rewarded for leaving people idle. What it found sound: no route that breaks a limit, no work lost or doubled, no wrong cost, running sums the same on 40,000 loadings. 1,000 days kept whole and planned again with the plan they had: none failed. The mended code has not been read again.
