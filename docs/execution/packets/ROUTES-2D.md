# ROUTES-2D: wishes for a plan

CI tier: pull request

Status: BUILDING, 28 December 2026. What the engine lacks for "Changing the plan by talking" of [ROUTES-2](ROUTES-2-design.md), section 7, on top of [ROUTES-2B](ROUTES-2B.md) and [ROUTES-2C](ROUTES-2C.md). Owner, 28 December 2026: "Add the chat wishes".

## What it is

Additions to `route-check.ts` and `route-search.ts`. No chat, page, block, storage, right or migration. Nothing calls it yet. The engine is given wishes, never words, and does not know who made them: a chat, a field on a record, or a button.

| Wish | What it means exactly |
|---|---|
| first | its first stop is the first of all stops of its runner's day; a trip to the base may come before |
| last | its last stop is the last of all stops of its runner's day |
| before another | it is finished before the other one begins, also where they go with two runners |
| late by at most so much | beside "may be late" (`lateBy`): later than that it is not done at all |

## Rules it keeps

1. **First, last and before are wishes, never limits.** They count after everything that is placed and before every cost: no work is left out to keep one, no limit is passed over, and no saving buys one off.
2. **A wish that is not kept is named** (`notKept`), never dropped in silence. That is what a search says, never a proof. Where the work itself is not placed, that is named instead. One that cannot be kept takes no other with it.
3. **Late by at most so much is a limit,** as the window is one: the checker holds it.
4. **Before another** may let somebody begin earlier or later than alone would be best, never outside a window or a day. `fitInRoutes` moves nobody else for it, and says for each place which wishes would not be kept.
5. Wishes that go round in a circle (a before b before a) cannot all be kept. `routeWishCircle` names them, so that whoever asks can ask back; a plan is still made.
6. 100 wishes at most; the same one twice counts once.
7. No wishes: the same plans and the same steps as before.

What a wish costs: plan once with it and once without.

## Left for later

The assistant's action, "just today" and "always", and who may say it: after batch 283.

## Proof

- 60 made-up days (2 runners, 3 or 4 pieces of work, one wish of each kind) against every way to share out the work, every order and every trip back: all 60 the same as the best there is, in work placed, in wishes kept and in driving. In 15 of them not all wishes can be kept, in 10 a wish costs driving.
- Which wishes are kept is worked out a second time from the routes alone, for every plan in the tests.
- Without wishes: the same plan, cost and number of steps as before at 100 stops, with and without something shared.
- 25 deliberate faults, 24 seen by a test. The other: that days are never left worse than they came in, a guard no case was found for. A rule for who goes first when a wish is missed was worth nothing in any test or measurement, and is gone.
- Largest size on the laptop, 100 stops and 20 runners: 4 to 6 s with 9 or 15 wishes at the default steps. Of 15 wishes one was named as not kept; with 5 million steps (14 s) all 15 were.

## Known limits

- "Not kept" says that none was found at these steps, not that there is none.
- `fitInRoutes` moves nobody else for a wish, so it may name one that a whole day planned again would keep.
- Read once by somebody else; what that found and how it was mended stands in [ROUTES-2B](ROUTES-2B.md), Review.
