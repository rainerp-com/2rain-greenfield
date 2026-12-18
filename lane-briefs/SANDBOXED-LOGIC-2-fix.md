FIX LANE SANDBOXED-LOGIC-2. Continue branch packet/SANDBOXED-LOGIC-2 from its current tip (git fetch origin; git switch packet/SANDBOXED-LOGIC-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/SANDBOXED-LOGIC-1-fix.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
This fix is for branch packet/SANDBOXED-LOGIC-2 (its charter is the NOTE paragraph of that original brief; rules in lane-briefs/L26.md). ORCHESTRATOR RULINGS (owner delegated; record as taken): (1) an empty OPTIONAL bound input does not refuse the save: the block receives null and must declare what it returns for null (the form shows this), while an empty REQUIRED input still refuses; (2) a block may never target a platform-computed, numbered, posted or system field: refused at draft with a readable message, with a control; (3) release verification must exercise every block against its declared examples, and a block that fails its own examples cannot activate. The calculation and its guard must run on EVERY write path that can change a bound input: moves with arguments, line fill, template lines, header-driven line re-derivation, as well as create and update (one shared site, proven per path, with the 'Extend sets Days to 90, 60-day guard' case as a test and control). Enforce the instruction budget itself (not only the wall-clock watchdog) and cap concurrent evaluations per tenant.

===== REVIEW =====
VERDICT: REVISE 76bbd72a07bd177efbf5dfc436468f8cf30ea827

Reviewed: origin/packet/SANDBOXED-LOGIC-2 at 76bbd72a07bd177efbf5dfc436468f8cf30ea827. Diff read: only what lies beyond the predecessor tip origin/packet/SANDBOXED-LOGIC-1 bf36866a78f24c1bbd2528bd0829e8ae0c38ca77 (the branch's merge-base with it is exactly that commit). Merge-base with origin/claude/batch-240 is 3071170a5acda7a1bd0b53bcec4081c6be1a32cc, as expected. The record's claim head is 09312aa6d; later commits were not separately diffed, the whole range was read. Read-only review; you (the fix lane) have not seen it. Everything below is an instruction to you. Continue the same branch; never rebase or force-push.

Framing check: the template's money question fits this packet only at one point (a block's value landing in a field that later posts). The charter's ESCAPE questions were answered by reading and by running 40 raw programs through `runLogicBlockIsolate` / `evaluateApprovedLogicBlock` in a scratch copy of this tip (node 22.22.2, QuickJS 0.32.0, host at load average 7). The framing did not steer the verdict; the verdict comes from the consumer hook, not the isolate.

## Answers to the central questions (so you know what NOT to change)

- ESCAPE: none found. Guest globals are still only the pure-language list (`Reflect`, `Symbol`, `Map`, `Set`, `BigInt`, `RegExp`, `JSON`, `Math` without `random`, no `Date`, `Function`, `eval`, `Proxy`, `Promise`, `WebAssembly`, timers, `process`, `require`, `fetch`). The function/generator/async constructors are not callable. `import('node:fs')` yields an inert object and the result is refused as output. `Object.prototype` and the input are frozen; `toJSON` poisoning has no effect. Each evaluation is a new worker and a new context, so nothing carries from one run to the next or between tenants. String bomb, array bomb, runaway recursion, catastrophic regex, `try/finally` and `catch` loops, a getter that loops, a thrown object with a looping `toString`, a 70 000-character output and the deep-`JSON.parse` engine abort all came back as typed refusals and the host process stayed alive.
- Compiler in the serving process: no. `logic-block-runtime.ts` and `logic-block-binding.ts` import only the canonical model and node worker modules; the save path reaches neither `logic-block.ts` nor `logic-block-compile.ts`. (`customization-service.ts` still imports `logic-block.ts`, which loads the `typescript` package into the serving process as before; it only compiles in the forked child.)
- Stored program: drafting overwrites `compiled` with the child's output (`customization-service.ts:2466-2469`); approval recompiles and refuses a difference (`logic-block-verification.ts:141-147`); the runtime refuses a block without one (`logic-block-runtime.ts:241-247`). Sound.
- Re-validation before storing: sound in what it checks (`logic-block-binding.ts:162-210`): safe integers only, exact decimal text, precision/scale, length, choices, declared bounds; 1.5, NaN, -0, 2^53, strings, extra and missing keys are all refused before the binding sees them.
- Unapproved or superseded block: the hook reads blocks only from the definition of the release the request is pinned to, digest-checked against the manifest (`module-runtime-interpreter.ts:14760-14799`), and it runs inside a business write, which holds the exact live generation (pointer, release, fence) until commit (`write-fence.ts`, `MODULE_WRITE_RELEASE_MOVED`); a write pinned to a draft or a replaced release stores nothing. Traced by reading only; the Customize preview paths were not exercised.

## Silent defects

### S1 (medium) — "calculated on every save" is not every write: four writers skip the block and its guard

- Where: `packages/postgres-provider/src/module-runtime-interpreter.ts`. `applyLogicBlocksToSave` is called at one site (`:2247`) and returns the change untouched for anything that is not a create or update (`:4624-4625`). The other writers that derive stored values never call it: line fill (`:1696`), template / raise-from-source line creation (`:2453`), header-driven line re-derivation `rederiveLine` (`:5023`), and every move (`transitionStateEffect`), although a move may carry arguments that write fields (`parseMutationInput`, `:15061-15087`; the compiler gives a move with arguments a writable field set, `packages/compiler/src/projections.ts:3671-3674`).
- Failing scenario A (stale amount): Rental has Days, Day rate, Charge; an approved block sets Charge "on every save". The owner adds a move "Extend" with the argument Days. A clerk extends a 3-day rental to 10 days. Days becomes 10; Charge stays 400.00. The invoice raised from the rental bills and posts 400.00. Nothing says the calculation did not run.
- Failing scenario B (guard bypass): the same type has the guard "A rental is at most 60 days". The move "Extend" with Days = 90 succeeds. So does a line created by line fill or from a template on a line type that carries a guard.
- Failing scenario C: a block on a line type reads a value the platform re-derives when the header changes; the header edit re-derives the line (`rederiveLine`) and the block's field keeps the old result.
- The review text promises more than the code does: `logic-block-review.ts` prints "on every save" and "refuses the save unless".
- Fix expected: run the same hook in every path that writes fields of a record type with a use: moves with arguments, line fill, template/raise lines, and re-derivation (or refuse, at drafting, a use on a record type that has any such writer, naming the writer; a refusal is acceptable only if the reviewer is told). One PostgreSQL test per path showing the value recomputed and the guard enforced, and one expected-red control per path that removes the call.

### S2 (medium) — a use may target a field the platform computes or assigns, and the block's value wins

- Where: `packages/customization/src/apply/workflow.ts:28-56` checks only that each `sets` field exists on the record type and is not retired. The hook runs AFTER `deriveStoredDecimals` and after `assignDocumentNumbers` (`module-runtime-interpreter.ts:2247-2276`) and adds its value over whatever they produced; `prepareMutation` re-derives only when the operation has quantity entries (`:5295`, `:5378`). The audit classifier accepts any field in the operation's `fields`, `assignedFields`, `derivedFields` or quantity outputs (`fieldClassification`, `:15858-15880`), so those targets are written.
- This one was found by reading, not by running PostgreSQL; write the test first and report what it shows.
- Failing scenario: an order line has Extended amount, declared as quantity × unit price (a derived field, ADR-0094). A block is approved with `sets: [{port: 'charge', fieldId: <extended amount>, when: 'always'}]`. Every line save stores the block's number in a field whose declared meaning is quantity × price; the header total and the posting read that stored number. The next header edit re-derives the line and silently puts the formula's number back. Two different amounts for the same line, depending on which write came last. The same applies to a numbered field on create (the block's text replaces the assigned document number) and to a resolved-price field.
- What the reviewer sees is only a raw field ID ("sets northstar.app:field.x from charge on every save"), with nothing saying the field is platform-computed.
- Fix expected: at apply (`saveLogicBlock`) and again in the hook, refuse a `sets` target that is a state-machine field, an assigned/numbered field, a derived, resolved or totalled field, a quantity-entry output, an open-item core-written field, a create-only field on update, or a system column; show the field's label, not only its ID, in the review lines. Test and control for each class refused.
- Related, fails closed but check it: a `sets` field that is not in the saving operation's input contract makes `fieldClassification` throw `MODULE_SEMANTIC_CONTRACT_UNSUPPORTED` ("pinned operation lacks canonical field classification"). So once a block sets Charge, every update operation of that type whose field list does not include Charge refuses every save with that sentence. Either classify block-set fields from the definition, or refuse at drafting a use whose target is missing from any create/update operation of the type. Add a test with a two-field "edit notes" operation.

### S3 (low) — a value is added to the change even when it did not change

- Where: `logic-block-binding.ts:300-301`. On every update the block's fields join the patch, changed or not. Result: one audit change row per set field on every save, and on a record in a state whose write invariant locks that field, an edit of an unrelated, still-editable field is refused. Add the value only when it differs from the stored one (compare as stored text), and test a locked-state edit of another field.

### S4 (low) — `-0` refuses the save

- A block returning `Math.round(-0.4)` or `0 * -1` is refused as "something other than plain values" (probe: `return {charge: -0}`), so one rental with a small negative rounding cannot be saved. Normalise `-0` to `0` in the guest encoder or on the host. Test it.

### S5 (low) — no check at drafting that ports and fields can meet

- Where: `workflow.ts:28-56`. Port type against field kind, `decimals` against the field's scale, and a required input bound to an optional field are checked only at save time (`readPort`, `logic-block-binding.ts:87-138`). An approved, activated block can therefore refuse every save of its record type ("needs a value", "is not a number field"). Check compatibility at apply and at approval against the candidate definition; and decide, with a line in the record for the owner, whether an empty optional input should refuse the save or skip the block.

## Announce-themselves issues (one line each)

- Exhaustion: each save runs each block twice, each run a new worker (32 MB heap + 16 MB WASM), while holding a database connection and the record's row lock (`applyLogicBlocksToSave` takes the `FOR UPDATE` read first); nothing caps concurrent evaluations per tenant or process. A block that fits the budget may still use about a second per run. Evaluate before the locked read or cap evaluations per tenant, and state the bound.
- The instruction budget is not what stops a loop on a loaded host: at load 7, `while(true){}` came back `time-limit` (the 1 s watchdog) four times out of four with default options, and `cpu-limit` only with a 20 s wall; 1024 ticks is roughly 10 million loop iterations, not "about 25 ms". The loop is stopped either way. Correct the comment at `logic-block-runtime.ts:23-29` and the record, and lower the budget or say the watchdog is the practical bound.
- `test/unit/logic-block.test.ts:146-165` asserts `cpu-limit` within 4 s; on this host the same call took 4.6 s. Expect it to flake on a busy CI runner.
- The "loaded host never refuses a trivial block" test passes `wallMs: 30_000`, so it does not prove the production 1 s watchdog; 20 concurrent trivial blocks with default options did all finish here.
- A long native call inside the budget (`indexOf` over a 1 MB string in a loop) is bounded only by the watchdog; fine, but say so.
- `pinnedLogicBlockDefinition` (`:14760`) now refuses EVERY read and write of a release whose stored definition is missing or does not hash to the manifest digest, where the earlier code tolerated it. Confirm in full CI that no fixture or migrated release trips `MODULE_STORAGE_TARGET_MALFORMED`.
- Release verification skips blocks (`:4617`): a release whose block refuses every save still verifies and activates.
- "Where it is used" is a raw JSON box in the form; no prefill from an existing block.
- Approval still runs the sandbox child under the release lock (recorded as S5 of the first review; unchanged).
- The check-in-flight set is per process; with more than one web process it does not bound anything.
- Still not a change-set member; no migration, no reader rung claimed.

## Controls

- `logic-block-host-revalidation`, `logic-block-guard`, `logic-block-stored-program`, `logic-block-review-quoting`, `logic-block-replay-scope`, `logic-block-serving-compile`: each removes the protection it names; genuine.
- Re-pointed SANDBOXED-LOGIC-1 entries: `logic-block-undeclared-input` now removes both the projection and the input check, genuine. `logic-block-endless-loop` is genuine in what it removes, but its test can pass or fail on timing alone (see above).
- Missing: no control shows that a write path other than create/update runs the block (S1), and none shows a platform-computed target is refused (S2). Add them with the fixes.
- The first-review items S2 (replay skip), S3 (forged lines), engine abort, UTF-8 byte count and draft timeout are fixed as the record says; no existing test or limit was weakened.

## Generic?

Yes: any owner-built record type, one Customize member, the same member from the form and the AI drafter, no industry words in runtime code. The gap is coverage of writers, not genericity.

## Rulings the packet made for the owner

- "An empty bound input refuses the save rather than guessing": reasonable for required inputs, harsh for optional ones (a blank Discount blocks the rental). Put it to the owner with the alternative "skip the calculation and leave the field".
- "Release verification's synthetic writes skip blocks": acceptable, but the owner should know a block that refuses every save is not caught before activation.
