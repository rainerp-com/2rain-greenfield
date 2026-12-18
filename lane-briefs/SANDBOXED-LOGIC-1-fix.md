FIX LANE SANDBOXED-LOGIC-1. Continue branch packet/SANDBOXED-LOGIC-1 from its current tip (git fetch origin; git switch packet/SANDBOXED-LOGIC-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L26.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
NOTE: this packet was ACCEPTED at bf36866a7 and is being merged as-is. Do NOT change branch packet/SANDBOXED-LOGIC-1. Work on a NEW branch packet/SANDBOXED-LOGIC-2 cut from origin/packet/SANDBOXED-LOGIC-1 (own record, same rules; line 3 status as usual). Today nothing in the product ever runs an approved block on a real record. Build the consumers: an approved logic block usable wherever a calculated value is accepted on owner-built records (calculated field, default, condition/guard, price input), evaluated at save/compute time, value re-validated on the host (type, scale, bounds) before it is stored, NEVER a write and never inside the posting kernel (a posted amount is the stored, validated value). Tenant TypeScript must be compiled at approval/activation time, not in the serving process; the time limit must be CPU time or an instruction budget so a loaded host does not refuse a trivial block; fix the upgrade-replay key skip so it applies only to this patch kind; descriptions must not be able to forge reviewer lines; replace the two weak controls (undeclared input; no authority) with ones that remove the named protection. PostgreSQL test end to end: AI drafts a block, independent approval, a real record computes with it, a hostile block is contained.

===== REVIEW =====
VERDICT: ACCEPT bf36866a78f24c1bbd2528bd0829e8ae0c38ca77

Reviewed: origin/packet/SANDBOXED-LOGIC-1 at bf36866a78f24c1bbd2528bd0829e8ae0c38ca77, merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). The record's claim head is 0b3fe8c78; the only later commit changes the record file. Read-only review. You (the fix lane) have not seen this review.

Framing check: the template's money/posting question does not fit this packet (nothing here posts). I answered the ESCAPE question instead, by reading and by running probes against the tip's isolate worker file in a scratch copy.

## Reachability, said plainly

- AUTHORING is reachable: Customize change kind `saveLogicBlock` (`patch.ts`), screen form and "Run examples" route (`customize-screen.ts`), AI drafter entry (`ai-draft-kinds.ts`, same member, still six exceptions), draft check and approval re-check (`customization-service.ts:2404-2416`, `:3114-3127`), one PostgreSQL test (`test/postgres/logic-block-customize.test.ts`).
- EVALUATION is a LIBRARY ONLY. `evaluateLogicBlock` (`packages/postgres-provider/src/logic-block.ts:219`) has no caller outside tests. No calculated field, price, condition or proposed line can use a block's output. An owner can write, check, get approved and activate a calculation, and nothing in the product will ever run it on a real record. The record defers this to SANDBOXED-LOGIC-2; the brief asked for outputs "a calculation, price, condition or proposed document lines can use".
- The form route itself (POST with `kind=saveLogicBlock`, `intent=check|draft` through `renderCustomizeScreen`) is not driven by any test; only the editor HTML, the text parser and the service method are tested. The form never prefills from an existing block or an AI proposal, so "the owner can edit examples and re-run" works only for what was just typed.

## Escape: what I checked and found

Read `logic-block-isolate-worker.ts`, `logic-block.ts`, `logic-block-compile.ts`, `sandbox.ts`, and ran 23 raw executables past the compiler against the worker (QuickJS 0.32.0), so only the isolate was under test.
- Network, filesystem, process, host objects: none reachable. Guest globals are exactly the pure-language list; `Function`, `eval`, `Proxy`, `Promise`, `Date`, `WeakRef`, `Atomics`, `console`, `std`, `os`, `performance` are undefined; function, generator and async constructors resolve to `Object`; `this` is undefined.
- Clock and randomness: none (`Date` gone, `Math.random` deleted). Remaining observable state (`Error().stack`, `Symbol.for`, `toLocaleString`) is the same on every run.
- Other tenants' data, platform internals: the worker gets a JSON string and returns a string; `logic-block.ts` imports only the canonical model, the compiler and Node worker modules.
- Hang / exhaustion: endless loop, catastrophic regex, string doubling, array bomb, unbounded recursion and a 300k-element sort were all stopped (CPU interrupt, 4 MiB guest heap, fixed 16 MiB WASM memory, 1 s worker watchdog, 60 s / 512 MB on the forked child).
- Result re-validation: getter, async, callable, oversized and prototype-carrying outputs are refused in the guest; the host re-validates the parsed output against the declared ports (`logicBlockValuesProblem`) and the approval parent recomputes every example verdict from the returned values. `String.prototype.toJSON` / `Number.prototype.toJSON` poisoning had no effect; `Object.prototype`, `Array.prototype` and the input are frozen.
No escape found. Nothing is stored or posted from an output, because nothing consumes one.

## Silent defects

None of medium or higher severity. Low ones — fix or record each:

1. (low, latent) `evaluateLogicBlock` type-checks the tenant's TypeScript in the CALLING process on every call (`logic-block.ts:207-216` -> `compileLogicBlock`, a full `ts.createProgram`). At draft/approval that happens in the forked child with a 60 s wall clock; at runtime it would block the serving event loop for as long as the body's types take (a body may declare its own recursive types). Scenario once SANDBOXED-LOGIC-2 wires a caller: one approved block with a slow type makes every price calculation freeze the server. Fix before any caller exists: store the emitted executable (or its digest) at approval and have the runtime path run only the isolate, never the compiler; add the sentence to the record now.
2. (low) `packages/customization/src/upgrade-replay.ts:104-116`: `description` and `examples` are now skipped by `referencedIds` for EVERY patch kind, not only `saveLogicBlock`. That narrows upgrade conflict detection globally. Fix: skip those keys only when `patch.kind === 'saveLogicBlock'` (or only under `block`).
3. (low) Review text can be shaped by the author: `description` (2000 chars) and labels accept line breaks, and `logicBlockReviewLines` prints the description as bare lines (code lines get a `  | ` prefix, description lines do not). A drafted description can contain a line that looks like a platform sentence ("It cannot read other records..."). Fix: refuse line breaks and control/bidi characters in `label` and port labels, and prefix or quote description lines in `logic-block-review.ts`.
4. (low) `checkLogicBlock` (`customization-service.ts:2245-2261`) records nothing and has no cap: each "Run examples" press forks a 512 MB / 60 s child. Authorization is the same tenant check `#draft` uses, so no wider authority, but there is no concurrency or rate limit. Fix: one in flight per session (or reuse the draft budget), and say so.
5. (low) Approval runs the examples while holding the release scope lock (`approve` -> `#locked`, `:3050`), up to 60 s per changed block. Move the re-check before the lock and compare the candidate digest inside it, or record the bound.

## Announce-themselves issues (one line each)

- The 50 ms limit is wall-clock (`performance.now()` in the worker) and includes the hardening prelude: on this laptop at load average 7 a block that only returns `{a:1}` came back `cpu-limit` on every try. Fails closed, but drafting and approval then refuse a correct calculation depending on host load; measure guest time only, or start the deadline after the prelude.
- Deeply nested `JSON.parse` aborts the WASM runtime in `JS_FreeRuntime`; the parent gets a rejected promise, not a typed refusal (`runLogicBlockIsolate` rejects on worker `error`/`exit`). Map both to `LOGIC_BLOCK_EXECUTION_FAILED`.
- A draft-time sandbox timeout throws `SandboxFailure` instead of returning `invalid`.
- `saveLogicBlock` is not a change-set member (stated in the record); a block cannot ship in the same change as the thing that would use it.
- `encoded.length > maximumOutputBytes` counts UTF-16 units, not bytes.
- No migration and no reader rung claimed; an older reader meeting `logicBlocks` in a v6 definition is not addressed — decide whether a rung is needed when a consumer lands.

## Controls

- `logic-block-nondeterminism`, `logic-block-endless-loop`, `logic-block-approval-example`: genuine.
- `logic-block-undeclared-input`: not genuine for its claim. With the projection replaced by `{ ...readable }` the next line (`logicBlockValuesProblem`) still refuses the undeclared key, so the field still never reaches the block; the test reds because the result became a refusal, not because the block read the field. Either remove both protections in the mutation or restate the claim as "an undeclared field is dropped, not refused".
- `logic-block-no-authority`: genuine as an import-graph check, but it does not prove the brief's control ("a block's output used to post without the platform's normal checks"): there is no consumer, so there is no posting path to mutate. Say so in the record and owe that control to SANDBOXED-LOGIC-2.

## Generic?

Yes in shape (any owner or the AI, one member, one path, no industry words in runtime code — the rental example is only in guidance text, tests and a placeholder). Not yet a capability: until a consumer exists it changes nothing an application does.
