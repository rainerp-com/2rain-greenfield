# ROUTES-2A: what is on board, and whether a route works

CI tier: pull request

Status: BUILDING, 28 December 2026. First part of slice 1 of [ROUTES-2](ROUTES-2-design.md). Owner, 28 December 2026: "using engines and general blocks start work on this, as long as it doesn't bother the main session".

## What it is

Two pure files of the routing engine in `packages/canonical-model/src`. No page, no block, no storage, no right, no migration. Nothing calls them yet.

- `route-load.ts`: what stands on each carrier after every stop, in which order, what stands in the way, and which limit it passes.
- `route-check.ts`: one order of stops for one carrier or set of carriers. It gives the times, or says what fails and where.

## Rules it keeps

1. Names no page, trade, block or other engine. A stop, a load, a carrier and a limit are all it knows.
2. **One form for every limit that adds up:** some carriers, what already counts, the most. A deck, a pulled weight and a combined weight are the same thing with other numbers.
3. An empty number is "not known", never zero. A limit nobody gave is refused, or named as not checked, as its maker says.
4. Checked after every stop, never only at the start.
5. It finishes as early as the windows allow, and among those begins as late as it can, so waiting is never invented. It also says the latest beginning that still works.
6. Whole numbers only, in the smallest step of a measure and in seconds. Same input, same answer; it reads no clock.
7. Being late is allowed only where the stop says so, and is then counted, from the end of its last window.
8. What comes off last goes on first, also among what was lifted aside at that stop. This is not the best order in every case: of 1,000 made-up loadings 51 took longer than the best order there is, and 12 were refused although one existed. It never passes what no order can do. The search (slice 3) may look further.

## Left for the next part of slice 1 (after batch 283 is on main)

The blocks (trip and stop, What fits), reading a company's own records into this form, driving times in `engine-sources.ts`, "Must match" from the rule the booking obeys, the facts, the Leave condition, the engine's row in `engines.manifest.json`. Loading places come in slice 2, preferences and the search in slice 3.

The reader of a company's records gives a new load ID each time something goes on again. Collected and brought, "both or neither", is the caller's to keep: the checker sees only the order of the two. Sums are added up anew at every stop (100 stops on one route: about 1 to 4 ms); running sums come with the search, if it needs them.

## Proof

- The worked figures of the design (section 8) that need no booking or search, by hand.
- Many made-up routes, late ones too, against a second, plain way of working them out: every beginning tried second by second, every order on the carrier tried, every load added up anew.
- A made-up case with no load at all: inspectors and wells.

## Review

One independent read, 28 December 2026: REVISE, three blocking points, all mended: a late stop begun between two windows; new loads put on only after what was lifted had gone back, which refused routes that work; ten ways to break the code that no test noticed.

Nothing here can do silent harm yet: no caller, nothing written.
