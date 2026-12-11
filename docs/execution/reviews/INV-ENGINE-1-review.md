VERDICT: FIX

Read of origin/packet/INV-ENGINE-1 @ 5f2e81ea (base origin/packet/TRAIN-3 5ea65f0f, 13 files, +3509). Read-only, from a
git archive in /tmp/claude-1000/inv-engine-1-review. Run there: the two unit files (28/28 pass, 1.2 s); all 19 manifest
controls applied by hand (each `original` occurs once, each reds with its declared text, each restores green); tsc
--strict on the costing folder (clean); 25 mutations of my own; a wider engine-vs-oracle fuzz (3000 seeds x 2 methods,
fractional and 18-decimal quantities, CAD+JPY, `total` costs, mirrors inside multi-line documents). Not run: full
test:unit, PostgreSQL, architecture, CI. No float anywhere in the production files; money is BigInt minor units.
`E/` = packages/domain/src/inventory/costing/.

FINDINGS

1. GATES MERGE. PRODUCTION, silent. A document that mixes a mirror with an issue of the same item is valued on a scratch pool that
   has already gone negative, and the result commits.
   Where: E/engine.ts:603-630 (the mirror is applied to the scratch with no check), :705-708 (unvalued share =
   unvalued x q / onHand, not capped at q), :713 (`if (!positive(pool.quantity)) continue;` silently skips a pool
   the mirror drove negative), :876 (`assertValid` looks only at the end state).
   Failing example (moving average, item A, run): receive 4 at unknown cost; receive 2 @ 1.00; issue 3 (held, state
   on hand 3, unvalued 2, CAD 1 unit / 100c). Then ONE document: mirror of the 2 @ 1.00 receipt, issue 1, receive
   2 @ 1.00. Result `ok`, outcome held; the issue fact is quantity -1 with unvalued -2 and no component; the book is
   on hand 2, unvalued 0, CAD covered 1 unit / 100c. The two unknown-cost units are gone from "unvalued" and one
   unit on hand is neither covered nor unvalued. The next issue of 1 is `posted`, disposition `complete`, 50c,
   covered quantity 1/2 (claim 5 and I3/I6 broken: unknown cost now posts as known). Posted one line per document,
   the same three lines behave correctly: the mirror is refused COST_POOL_INVALID.
   The wider fuzz hit "on hand != covered + unvalued" after a committed document in 5 of 6000 runs, every one in a
   document containing a mirror; the one I inspected (seed 303) is a mirror of a part-consumed receipt followed by
   an issue of the same item, with a second currency instead of unknown cost. With mirrors alone in their documents
   (4000 seeds, ~128 000 documents) engine = oracle and every invariant held.
   Fix: after each line (at least after each mirror) check the scratch item exactly as `assertValid` does (on hand,
   unvalued, every pool quantity and minor >= 0) and refuse COST_POOL_INVALID; or refuse a document that mirrors an
   inflow and also moves the same item. Add the example above as a golden test plus one expected-red control.

2. Does not gate (announces itself; one filed line). PRODUCTION. The same mixed documents make the engine throw a plain Error instead of returning a
   refusal, so `applyCostDocument` breaks its own contract ("Refuses before computing anything it cannot compute").
   Where: E/allocate.ts:146 COSTING_RELIEF_UNALLOCATABLE, :151 COSTING_RELIEF_NEGATIVE, :162, :170
   COSTING_BUCKET_OVERDRAWN are `new Error`; E/engine.ts:481-491 converts only `Refused`.
   Failing example (run): receive 5 @ 0.40, receive 5 @ 1.60, issue 4; then one document [mirror of the second
   receipt, issue 1] throws `Error: COSTING_RELIEF_NEGATIVE`. Fuzz: 384 thrown documents (207 OVERDRAWN, 146
   UNALLOCATABLE, 31 NEGATIVE), all with a mirror in the document; nothing commits. Also E/engine.ts:379:
   `minorUnits: { CAD: -1 }` throws a raw RangeError.
   Fix: finding 1's per-line check removes the cause; additionally map allocator errors to a typed refusal. One line
   for P4A if not fixed here: the kernel must treat a throw as a refusal.

3. GATES MERGE. CLAIM 9 not proven: "an incomplete or mixed-currency pool holds" (WIP). Missing tests: the
   mixed-currency hold has none, and neither hold on close is tested. Missing controls (the brief asks one per
   invariant; AGENTS 5 asks one per silent-harm claim, so these are the weaker half): any WIP hold, WIP_RECORD_CLOSED.
   Where: E/wip.ts:269-270 (completion), :303-304 (close), :175 (closed). Tests: test/unit/inventory-costing.test.ts
   :514-526 covers only the coverage hold on completion; :528-546 covers closed; the manifest has neither.
   Mutations I ran against both test files: deleting `if (live.length > 1) return held('mixedCurrencies')` at :270
   SURVIVES (28/28 green) - a completion then relieves only the first currency and the finished good gets that cost.
   Deleting both holds at :303-304 SURVIVES - by the code, a close with CAD 5.00 and USD 5.00 in WIP then moves only
   CAD to variance, marks the record closed, and USD 5.00 stays in a closed pool for good (I7 "a closed record's
   pool is zero"). Deleting the coverage hold at :269 or the closed check at :175 is killed by a test, but no
   control is declared for either, and both are silent harm (a completion invents a cost; WIP lands on a closed
   record).
   Fix: tests for mixed-currency completion, and for close under each hold; controls for the coverage hold, the
   mixed-currency hold and WIP_RECORD_CLOSED.

4. GATES MERGE (silent). WIP inflow with an empty currency loses the money. E/wip.ts:215-231 takes any string; :119 `if (fact.currency)`
   drops a fact whose currency is ''.
   Failing example (run): `applyWipStep(pool, {kind:'inflow', id:'i', currency:'', minor:500n, complete:true})`
   returns ok / `posted`; `wipState(pool).balances` is empty; a completion is then refused WIP_COMPLETION_ZERO and a
   close is `zeroValue` with no variance. 5.00 entered WIP and is nowhere.
   Fix: refuse an inflow whose currency is not `^[A-Z]{3}$` (the stock side already does, E/engine.ts:371-378) and
   compare `fact.currency !== null` at :119.

5. Does not gate here; must be closed before P4A reads facts from SQL. `replayCostBook` trusts the caller's row order for the append-order guard. E/engine.ts:270 sets
   `state.last = fact.order` to the last fact applied, not the greatest; E/engine.ts:909-925 never checks order.
   Failing example (run): two receipts of item B at positions 1 and 3; replay the stored facts in the order [3, 1];
   a receipt at position 2 is then ACCEPTED, where the live book refuses INVENTORY_DOCUMENT_COST_ORDER (claim 7,
   "only after the pool's last stored position"). P4A will build the book from SQL rows, so a query ordered by
   anything else disarms the guard without any error.
   Fix: in replay, refuse a fact whose order is not after the item's `last` (or keep the maximum), with a test.
   The same function never checks the method against the facts (run: moving-average facts replayed as `fifo` give
   on hand 2 and no value, no error); state that in its contract or check it.

6. Does not gate. Guards with no test at all (each mutation SURVIVES both files, 28/28 green):
   - E/engine.ts:532 `mirroring.has(...)`: the same original mirrored twice inside one document. Control
     ie1-mirror-once removes only the `book.mirrored` half.
   - E/engine.ts:511 `seen.has(...)`: one movement twice inside one document. Control ie1-once-only removes only
     the `book.facts` half.
   - E/engine.ts:526 mirror of a mirror; :413 negative unit cost; :518 order key not ending in the movement ID.
   - E/wip.ts:240 a WIP inflow mirrored twice (by the code, labour un-approved twice under two step IDs takes the
     cost out twice while WIP stays >= 0); :216 negative WIP inflow.
   - E/wip.ts:278 `last`: replacing it with `false` survives, because completing more than the remaining plan
     (q > N - C, design `max(N - C, q)`) is never exercised.
   Fix: one refusal test each. Controls for the two in-document halves and the WIP double mirror are the brief's
   per-invariant reading; AGENTS 5 does not strictly owe them.

7. The property test is narrower than the record says, which is why finding 1 passed. Record: "with lots, unknown
   costs, mirrors and multi-line documents". test/unit/inventory-costing-property.test.ts:87-95 puts a mirror only
   in a document of its own (one line); :104,:114 whole units only; :121 CAD only; no `total` cost; :257-265 the I11
   check compares component minor units only, not covered quantity or consumptions.
   The oracle (test/helpers/costing-oracle.ts) shares no import with the engine but is the same algorithm step for
   step (scratch copy, capacity map, emptied/open split, two-pass commit, same row IDs), and it agrees with the
   engine on finding 1's wrong result; it also posts one document the engine refuses (issue 4 of
   4.000000000857723984 then mirror of the 0.000000000857723984 receipt: oracle ok, engine COST_POOL_INVALID).
   Engine = oracle is weak evidence; the hand goldens are the independent check. Remainder placement (largest
   remainder, then row ID) has no hand golden and no control: my two mutations of E/allocate.ts:111-113 (ignore the
   remainder; reverse the ID tie-break) are killed only by the oracle-equality tests.
   Fix: generate mirrors inside multi-line documents, fractional quantities, a second currency and `total` costs;
   assert `on hand = covered + unvalued` and `sum of fact minor = pool value` directly, not through the oracle; add
   one hand-computed multi-line golden that pins which row takes the residual cent.

8. Design gap, not a code error (amendment 7 names FIFO only): under moving average a part-consumed receipt can be
   reversed whenever the pool stays non-negative, and the remaining stock absorbs the difference.
   Example (run): receive 5 @ 0.40, receive 5 @ 1.60, issue 4 (pool 6 units / 6.00); mirror the first receipt alone:
   `posted`, pool 1 unit / 4.00, though nothing ever cost more than 1.60. Cents are conserved and I11 holds. File
   for P4A/P6A: refuse as FIFO does, or route the difference through revaluation.

9. One line each, no action needed before merge: test/unit/inventory-costing.test.ts:166-168 comment says four other
   layers of 2 cents and three issues, the code has two layers of 1 cent and two issues. A completion can round to
   0 (WIP 0.01, plan 3, complete 1: `zeroValue`, finished good at 0.00) while "completion at zero WIP" is refused.
   `poolLockKey`/`wipLockKey` carry company only, not tenant or environment (the design pool key has both); the
   caller must scope them. Record head in `record-claim` is b00af959, branch tip is the later docs commit 5f2e81ea.

NOT RE-RUN HERE
test:unit (1465), rental-customize-discovery, regen-shared --check, expected-red validate, architecture, full CI.
"28 pass", "1680 documents" and 19/19 controls match what I ran; scope is new files plus the three test lists.

FOR THE OWNER
1. The cost arithmetic is exact to the cent in every normal case I ran, but one unusual combination (undoing a receipt
   and issuing the same item in a single document) can make stock of unknown cost look fully costed, and two checks
   on work-in-progress in mixed currencies have no test. These are small fixes and should land before the engine is
   wired into real postings.
2. Nothing here touches live data yet: the engine is a library that no screen or posting calls until the next packet.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-7 and 9 adopted; 1, 3 and 4 are blocking money defects (a corrupt book from mixed documents; untested WIP holds; WIP money in no balance). (2) Every refusal is typed, never a plain Error. (5) Replay sorts by the stored append order itself and refuses out-of-order facts; never trust caller order. (7) Widen the property test to mixed documents, fractional quantities and two currencies, with a hand golden for remainder placement and an oracle independent of the engine's algorithm. (8) Filed for P4A/P6A as an amendment: reversing a part-consumed receipt under moving average must not leave a unit costed above anything received. (9) Lock keys include tenant and environment. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15). The fix lane runs every control and records that each reds.
