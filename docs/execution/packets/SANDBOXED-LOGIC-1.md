# SANDBOXED-LOGIC-1 — Owner-written calculations as pure, example-checked logic blocks through Customize

Status: Built (merged at bf36866a7); integrated batch-243 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Branch `packet/SANDBOXED-LOGIC-1` from `claude/batch-240` at `3071170a5`. No migration, no grant or permission change, no new AI authoring exception (still six).

## Design (what existed, what was missing, what this builds)

- Existed: the workflow isolate (`workflow-isolate.ts`, `workflow-isolate-worker.ts`): QuickJS in a worker, fixed WASM memory, 4 MiB guest heap, CPU interrupt, hardened globals, TypeScript compiled under a ban list (`workflow-compile.ts`), fixtures replayed twice; a forked sandbox for tenant compiles (`customization/src/sandbox.ts`). But a workflow holds operation and approval effects, so it cannot be the shape for a tenant calculation.
- Missing: a pure calculation an owner or the AI could add without a platform change, with no authority at all.
- Built: one new Customize kind `saveLogicBlock` (no existing kind could carry it without widening a workflow's authority): declared typed inputs and outputs (whole numbers, text, yes/no, dates, and lists of those; money in cents, no fractions), a plain-language description, a TypeScript body, 1-16 examples. It is an optional v6 member `logicBlocks` in the application definition, so it is versioned in the Customize lineage (saving the same ID is the next version) and replays on upgrade.
- The sandbox gives every guarantee asked; nothing was weakened, so no STOP.
- Follow-ups (not built): a consumer binding so a calculated field, price, condition or proposed document lines take a block's outputs (`SANDBOXED-LOGIC-2`); a grid editor for examples; sharing one hardening prelude between the workflow and logic-block workers.

## Claims

1. A block receives only its declared inputs, copied from what the caller already holds; an undeclared field or column never reaches it (`projectLogicBlockInput`, then the type check of the projected input).
2. A block cannot use the clock, randomness, globals, code generation or I/O: refused at compile (ban list, a superset of the workflow list) and absent in the isolate (only pure language globals remain; checked by enumeration).
3. Same inputs, same outputs: every evaluation runs twice in fresh isolates; differing outputs are refused (`LOGIC_BLOCK_NONDETERMINISTIC`).
4. An endless loop is stopped by the isolate's CPU deadline (50 ms); a 1 s watchdog terminates the worker if the engine ever fails to. The engine is warmed before the 50 ms guest clock starts (commit 91f9c241b); the limit is unchanged.
5. Examples run at draft (form and assistant) in the forked sandbox; a failing example records nothing. Approval by the separate approver runs every added or changed block's examples again and refuses on any failure; the parent recomputes each verdict from the returned values, never the child's word.
6. A block has no authority: the code that runs it imports nothing that reads, writes, posts or approves; it returns frozen plain values only.
7. The AI drafter emits the same member the form saves (no exception); a failing example goes back to it as a repair diagnostic.

## Controls (silent-harm claims; `test/evidence/SANDBOXED-LOGIC-1.expected-red.json`, all 5 run red and restored in lane)

- `logic-block-undeclared-input` (claim 1), `logic-block-nondeterminism` (3), `logic-block-endless-loop` (4): `test/unit/logic-block.test.ts`.
- `logic-block-approval-example` (5): `test/postgres/logic-block-customize.test.ts`.
- `logic-block-no-authority` (6): `test/architecture/logic-block-authority.test.ts`.

## Gates (lane)

Typecheck clean; eslint and prettier clean on all touched files; `regen-shared --check` current; `check-expected-red.sh` valid; 9 touched unit files 270 pass, 0 fail; `test/postgres/logic-block-customize.test.ts` 1 pass (117 s); all 5 expected reds reproduced and restored; language-coverage preflight green with `decisions/SANDBOXED-LOGIC-1.json`. Architecture suite: every file passes except lock, unwritable-lease and planted-container tests that need a non-root host with Docker (the lock and lease ones fail the same way on the base commit here).

## Edits outside the topic (minimal)

`customization-service.ts` (draft check, approval check, `checkLogicBlock`), `customization/src/sandbox.ts` (one worker kind), `apps/api/src/composition-root.ts` (test seam `sandboxLaunch`), `workflow-compile.ts` (exports its ban list for the superset test), `customize-screen.ts` (the calculation form, its entry and its route; kept in this module by the surface seam).

## Test it yourself

```
node --import tsx --test test/unit/logic-block.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/logic-block-customize.test.ts
```

In plain terms: open Customize, "Pages, buttons and calculations", "Set up a calculation". Write the rental charge (weekend rate, two-day minimum, customer discount; `test/helpers/logic-block-fixture.ts` has a full example to paste), list its inputs, outputs and two examples, press "Run examples": each shows Passed or Failed with what it returned. Change an expected charge by one cent and run again: it fails and "Draft calculation" is refused. Fix it, draft: the review shows the description, inputs, outputs, examples and code. A different person approves; the examples run again first.

## Decisions

- A new kind, not a widened `saveWorkflow`: a workflow carries operation and approval effects; a block must carry none.
- No floating values: integers only for amounts and counts, so results are exact and identical everywhere.
- Body stored inline (16 KiB cap) in the definition, so no storage table and no migration.
- `saveLogicBlock` is a single change, not a change-set member, in this slice.
- Eval coverage is scored offline by the scripted drafter (eval-case entry dated, owner `SANDBOXED-LOGIC-2`); a live-scored case needs the consumer binding.

## Integration (batch 243)

Batch-243 integrator: the PostgreSQL test moved to shard 115. Behavioral: no Critical path touched.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SANDBOXED-LOGIC-1", "base": "3071170a5acda7a1bd0b53bcec4081c6be1a32cc", "head": "0b3fe8c780a3003233046c032515c9c22f1e5fb6", "changedPaths": ["apps/api/src/composition-root.ts", "apps/web/src/customize-screen.ts", "docs/execution/audits/AI-COVERAGE.md", "package.json", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/logic-block.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/schemas.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/workflow.ts", "packages/customization/src/index.ts", "packages/customization/src/logic-block-draft.ts", "packages/customization/src/logic-block-review.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/sandbox.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/logic-block-compile.ts", "packages/postgres-provider/src/logic-block-draft-worker.ts", "packages/postgres-provider/src/logic-block-isolate-worker.ts", "packages/postgres-provider/src/logic-block-verification.ts", "packages/postgres-provider/src/logic-block.ts", "packages/postgres-provider/src/workflow-compile.ts", "test/agent/build-eval-cases.ts", "test/architecture/logic-block-authority.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/SANDBOXED-LOGIC-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SANDBOXED-LOGIC-1.json", "test/helpers/logic-block-fixture.ts", "test/helpers/reachability-producers.ts", "test/postgres/logic-block-customize.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/logic-block.test.ts"], "symbols": [{"path": "packages/canonical-model/src/logic-block.ts", "name": "LogicBlockDefinitionSchema"}, {"path": "packages/canonical-model/src/logic-block.ts", "name": "projectLogicBlockInput"}, {"path": "packages/postgres-provider/src/logic-block.ts", "name": "evaluateLogicBlock"}, {"path": "packages/postgres-provider/src/logic-block.ts", "name": "checkLogicBlock"}, {"path": "packages/postgres-provider/src/logic-block-compile.ts", "name": "compileLogicBlock"}, {"path": "packages/postgres-provider/src/logic-block-verification.ts", "name": "changedLogicBlockIssues"}]}
```
