# APP-SIZE-1 — one company with everything: about 150 record types of its own in one application

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/APP-SIZE-1` from 610cd3762 (packet/BATCH-274). Migration 0337 (0327 in the lane). No table, role, permission, account or tax rule. Design read: ACCEPT at `d7039e69b`. Code review: **ACCEPT** at `1687ca5ce`, nothing blocking. No question is open.

**In short.** 150 record types of its own fit (it was 55). They were never slow to compile (0.7 s, cold 1.7 s); what hurt was work done again on the whole design. Opening Customize took PROOF-3's company 24 s each time and held up everybody on that server; it takes 5 s once after a go-live; from then on only the page itself is made (1.9 s at 150 types on a busy machine). A company with 90 saved changes could save nothing any more; now it can.

## Before and after
| | before | after |
|---|---|---|
| What Customize can offer, PROOF-3's company (51 types) / 150 types | 24.0 / 63.6 s, at every opening | 5.4 / 9.6 s once for each release, the same offers to the byte |
| Home page, 150 types | 0.52 s | 0.39 s; no request copies the release |
| 90 saved changes compiled again (after a restart, or above 32 changes at every Save) | stopped at 90.1 s, nothing saved | 212 s once, on a busy machine, in parts; then none |
| Compile steps kept in memory | 32 steps: 476 MB at 55 types, 905 MB at 150 | 90 steps: 97 MB; at most 256 MB for each company |
| Record types of its own | 55, and 4,194,304 bytes | about 150 (7,604,752 bytes in the everyday mix; 14.4 MB compiled, the cap is 16.8) |

Measured in this sandbox (4 cores, PostgreSQL 16, Node 22.22.2), one run each. The design's table (`d7039e69b`) has 0 to 150 types: Save 5.5 to 12 s, "Send for review" 46 to 197 s, go live 1.1 s (none), 3.4 s (55), 6.4 to 7.2 s (100 and 150).

## What changed
1. **Work on the whole design once per release.** `readOffers` (`targets.ts`) and `#liveOffers` (`CustomizationService`): one live design is held for each service, by its stored revision; the live pointer is read at every opening. Offers read with a gap are never kept. Trying a pair copies what it writes, not the design (`probedCopy`); boards, reports, links and steps ask the cheap question first. `admitImmutableProjections`: the loader's set is proved frozen once and shared as a whole; person, request and policy are new in each view; every other loader still gets a copy.
2. **Any number of saved changes.** `replayInSandbox`: at most 16 changes for each isolated compile, half as many after one that ran out of time or memory, down to one. Every step's root is proved against its record, kept or new, before the next part starts; two steps are unpacked and proved again. Steps are packed beside the main thread (longest standstill 0.6 s, all in all); a full store drops what was used longest ago and never the beginning of the design in use. An upgrade replay stays one compile under one 90 s.
3. **The worker's claim.** Renewed each minute by its own token (`staff_renew_review_claim`, the verifier's login alone); "no" stops the work before storage is staged or the check starts. One review is claimed at a time; one that was given back is set aside, so it does not hold up the next.
4. **The limits.** Modules 192, surfaces 768, operations 1,536 and, by the owner's "Yes, raise it" of 25 December 2026, both byte limits: **7,667,712, not 7,864,320**. At the full figure the densest design the forms make would compile to 16.9 MB, above the cap that is in every release's digest; at 7,667,712 it gives 16,392,750. ADR-0070 and T10 say it.

**Before a company uses the room:** the web server, the staff worker, the verifier and the isolated compile are all updated first. They take the limits from one constant; an older version cannot open a larger design, and once a real company has one the limits cannot go back.

## What it does not cure
- **"Send for review" still takes about 200 s at 150 types**, a second for each. The renewal does not lengthen the 15 minutes from the request, which are the real stop on a slow machine: at 400 s each, the third request in a row lapses (said openly, it can be sent again).
- **The first opening after a go-live** still holds up the server: 5 s for PROOF-3's company, 10 s at 150 types.
- **Going live, 6.4 s at 150 types:** the design's 19.6 s was one bad run and did not come again. Sampled: about a third is Node reading and proving the stored release again, a sixth the rights of the roles written one by one (1.0 s), a tenth the change of the pointer (0.6 s); nothing grows faster than the design. No cure is proposed.

## Filed
- **What holds every Customize save of a company while a review is prepared:** `#prepareRequest` runs whole inside the release lock (`#locked`), the check of about 200 s included; after 10 s the person reads "Another change is being checked". Smallest cure: hold the lock while the request is examined and its storage staged, let it go for the check, take it again to compare pointer and fence and insert; the inserting function already asks both under its own row locks.
- Thirty database functions read a part of the release as text for each call: 34 ms at 20 types, about 100 ms at 150.
- Fields that stand on no page (no form makes them) cost six bytes of output for one; such a design is refused openly, as before.
- `queries` (1,024) is the next count: 819 are needed at 150 types.
- The row of this gap in PROOF-3's record and its test `proof3-refusals` ("holds 55") were turned over at the join (batch 276).
- From the code review: a replay that always runs out of time tries 16, 8, 4, 2 and 1 changes, up to 7.5 minutes before it says so. A company near the byte limit can have a later platform upgrade refused, openly: a warning before the limit is near is owed. If the database fails while a request is set aside, it waits up to five minutes with an attempt spent. `replayInSandbox` does not count the steps of an answer that no caller can get today. Some `catch` in offer builders do not call `noteUnreadOffer` (they read only the frozen design). After one very large design the head start may stay off until a restart.
- **At the join:** 0327 is taken by BATCH-275: the next free number, in both renewal controls too, then the snapshot, the shard and `CLASSIFIED` again. BATCH-275 changed `buildGeneration` as well: run the unit file `app-size-once`, which fails if a write is forgotten.

## Controls (`APP-SIZE-1.expected-red.json`)
`shared-release-is-one-whole-load` (a go-live that only adds "price minus cost" withholds it at once), `every-kept-release-is-proved`, `renewal-by-its-own-token`, `renewal-is-the-workers-alone`: all four run red and restored. All 7,759 older entries still name live text. Three older tests were changed with the limits they state: 513 surfaces is now one more than the limit, the byte boundary is the new number, and 33 changes in a store for 32 compile one again, not 33.

## Gates (final tree, sandbox, Node 22.22.2)
- Types, eslint and prettier on touched files, `regen-shared --check`: clean.
- Unit 6,627 of 6,627, walkthroughs 511, `compile-perf-combined` 5 of 5, integration 480, compiler 241, agent 110, web contracts 92. In `compile-perf-combined` one line changed: a kept step is compared byte for byte, no longer as the same object.
- Compile budget at the new size, alone on a quiet machine: 846 ms for 6,651,889 bytes, 1,261 ms for the most fields; allowed 5,000 ms. Page budget 1 of 1.
- PostgreSQL: `app-size-once` 1, `staff-review-requests` 1, `customize-ready-to-draft` 1, `customize-release-switch` 2, `item-cost-hidden` 16, `request-runtime-view` 21, all green.
- Architecture 448 of 455; one of the seven was this packet's and is cured (`expected-red-live-target` 13 of 13). **To be run by the orchestrator, they need a real Docker or a user who is not root:** "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "matrix pre-lock guard does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition", "matrix lock and legacy-process waits fail busy at their bounded deadline", "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- Database snapshot: the same set as the committed one; in this sandbox the two `attest_booking_approval` come in the other order, so `check:schema` is red here. The file keeps the committed order with the one new function.
- Not run: full CI, the browser journeys, an upgrade file on PostgreSQL.

## Test it yourself
1. `node --import tsx --test test/compiler/app-size-limits.test.ts`: 150 record types compile; it prints both sizes.
2. `node --import tsx --test test/unit/app-size-replay.test.ts`: ninety changes, a wrong release refused.
3. In Customize of a company with many record types: open the page twice; the second time it is there at once. Make a change live and open it again: the new record type is offered.

## Decisions
- The offers are kept for each company's service, not for all companies together.
- 16 changes for each compile: starting one costs about 3 s, so fewer would be slower.
- 256 MB of kept steps for each company's service; several services in one process add up.
