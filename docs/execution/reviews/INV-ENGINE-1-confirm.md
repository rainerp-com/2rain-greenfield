VERDICT: MERGE

Confirming read of origin/packet/INV-ENGINE-1 @ e17845c83 (fix round = feea5b74b..tip; 608129c55..tip is the record only).
Read-only, from a git archive in /tmp/claude-1000/inv-engine-1-confirm-2259585. E/ = packages/domain/src/inventory/costing/.
Ran there: the two costing test files (45/45, 1.0 s); all 37 manifest controls by hand; tsc --strict on the costing folder
(clean); the first review's failing inputs replayed; 23 mutations of my own; my own fuzz that checks the rules directly
(not through the lane's checker): 3000 seeds, 20 750 committed documents, 4 762 of them with a mirror mixed into a
multi-line document, both methods, CAD+JPY, unknown and total costs, fractional and 18-place quantities.
FINDINGS OF THE FIRST REVIEW
1. F1 fixed (E/engine.ts:314-359 checkItem, :838-842 called after every line). The review's document (mirror + issue +
   receipt of the same item) and the two-currency variant are now refused COST_POOL_INVALID at the mirror line; the book
   is untouched and the next issue still holds as partial. Fuzz: 0 cases of "on hand != covered + unvalued", 0 negative
   pools or layers, 0 money at zero quantity, facts always sum to the pool/layer value, shuffled replay = book every time.
2. F2 fixed (E/allocate.ts:14-15, E/refusal.ts, E/engine.ts:390-404). Nothing but a typed refusal came out of
   applyCostDocument in 48 000 fuzz documents (posted and refused); minor-unit scales -1, 1.5, 19, NaN and a string are all refused.
3. F3 fixed (E/wip.ts:243-248, :310, :343). Mixed-currency and incomplete pools hold on completion and on close, no fact
   written, record not closed. Each hold and the closed check has a control; removing either use site alone is killed too.
4. F4 fixed (E/wip.ts:153, :257-261). Empty, lower-case, 4-letter, null and undefined currencies are refused.
5. F5 fixed (E/engine.ts:972-1009). Replay sorts by the stored order key; after replaying [3,1] a receipt at 2 is refused.
   Facts of the other method are refused in both directions, duplicates and a second mirror too.
6. F6 fixed. Every survivor the review listed is now killed: both in-document halves and the WIP double mirror by
   controls; mirror-of-mirror, negative unit and total cost, order-key suffix, negative WIP inflow and `last` by tests.
7. F7 fixed. The oracle (test/helpers/costing-oracle.ts) imports nothing from the engine, judges refusals as well as
   postings, and checks rules instead of recomputing. The generator's reach is asserted and real (posted mixed-mirror
   documents: 77 moving average, 106 FIFO). The residual golden A 33, B 67, C 0, D 1 is right by hand (floors 99 of 101;
   cents to 2/3, then the lower row ID of the 0.5 tie).
8. F8 filed for P4A/P6A in the record, as ruled. F9 fixed: both lock keys carry tenant and environment
   (E/engine.ts:187-193, E/wip.ts:94-99).
CONTROLS
9. 37/37: each `original` occurs once; run on the declared test pattern each kills exactly its declared tests with the
   declared text; each restores to 45/45. The 5 removed manifest lines are the two lock controls re-pointed at the new
   key shape; no pre-existing assertion or golden number was loosened (removed test lines are lock setup and a comment).

NOTES, NOT GATING (test gaps and dead code in the fix; no wrong cost, quantity, company or grant found)
10. test/unit/inventory-costing.test.ts:1098-1129: the tenant/environment scoping is proven for the key functions and
    for the engine's tenant only. Hard-coding the environment at E/engine.ts:572-574, or the tenant or environment at
    E/wip.ts:187-190, survives all 45 tests. One wrong-environment and one wrong-tenant WIP refusal test would close it.
11. E/engine.ts:352-356: the two FIFO consistency checks inside the new per-line check (unvalued = unknown-cost layers,
    on hand = sum of layers) have no test; deleting either survives. They never fired in the fuzz.
12. E/engine.ts:1001-1007 and :601 are unreachable after the sort (equal order keys mean the same movement, refused
    earlier as a duplicate). Harmless. 13. ie1-residual-tie is killed only by the hand golden; the property documents
    never produce a tied remainder. The golden is the stronger evidence.
14. Carried, already filed: replayCostBook, allocateRelief and poolView throw CostingRefused; P4A must catch it.
    E/allocate.ts:91 (emptied bucket must hand over exactly) still has no killing test, as before the fix.

NOT VERIFIED
test:unit 1587 (a regex count of the listed files gives about 1344 static tests, so the figure is plausible, not
checked), eslint, prettier, check:boundaries, regen-shared, the repo's own expected-red runner, architecture, full CI.
Record head 608129c5 is two docs-only commits behind the tip e17845c8.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read. Items 10-14 are not gating and are filed: the engine and WIP environment-scope tests, the FIFO consistency tests, the dead code in replay, a property generator that produces ties, and P4A catching CostingRefused. Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical money packets (Mythos unavailable until Dec 15); after that, it rides the next train.
