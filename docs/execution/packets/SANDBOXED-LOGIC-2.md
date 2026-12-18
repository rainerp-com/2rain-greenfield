# SANDBOXED-LOGIC-2 — Approved logic blocks used on owner-built records, plus two rounds of review fixes

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SANDBOXED-LOGIC-2` from `origin/packet/SANDBOXED-LOGIC-1` at `bf36866a7`. No migration, no grant or permission change, no new Customize kind, no new AI exception (still six). Edits outside the topic, kept small: `module-runtime-interpreter.ts` (the one write hook, audit classification, pinned read), `composed-application-runtime.ts` (release admission check), `customization-service.ts` (draft and approval checks), `render.ts` (labels), shards 111-113 (`ci.yml`, `run-matrix.sh`, `package.json`, `reachability-producers.ts`, `test-lock-observability.test.ts`), and the G16 manifest entry `header-derived-before-lines` re-pointed at the prepared patch (same mutation, same kills).

## Design (as now built)

- `saveLogicBlock` carries `uses` (record type, input bindings, `sets` always/whenEmpty, `guards`); the form and the AI drafter emit the same member.
- **One shared site.** `applyLogicBlocksToWrite` runs inside `prepareMutationOnClient`, which every writer of a record's fields passes through before any check: create, edit, a move (with arguments, or without when a block reads the state), line fill, template and raised lines, and header-driven line re-derivation. It reads the row once (locked, reused by the rest of the preparation), runs each block, refuses a platform-owned target, re-validates each value against its field and bounds, and adds only values that differ from what is stored. A storage target without the pinned blocks is refused, never skipped.
- **Targets (owner ruling 2).** `logicBlockTargetProblem` (canonical model) refuses the state field, assigned numbers, derived, resolved and quantity-entry fields, fields no create or edit action writes, and (for `always`) create-only fields. It runs on the compiled candidate at drafting and approval and again in the hook on the pinned release. The audit classifies a block-set field as its writers do, so an action whose own field list omits it saves.
- **Optional inputs (owner ruling 1).** A top-level input may be `optional` (`integer?` in the form): an empty field gives `null`; the block must carry an example with it `null` (the review prints it). An empty required input still refuses the save; the review says which field may be empty.
- **Release verification (owner ruling 3).** `ensureReleaseAdmitted` (every install and approval) runs every block's stored program against each of its examples; any failure refuses the release (`RELEASE_LOGIC_BLOCK_EXAMPLE_FAILED`). Synthetic verification writes still skip blocks.
- **Budget and cap.** Instruction budget 128 interrupt ticks (about 1.3 million guest operations; a loop spends it in about 10 ms idle here, so the budget, not the 1 s watchdog, stops a loop on a host ten times slower; the watchdog bounds one long native call). Evaluations take a slot: 2 per tenant, 8 per process, at most 16 waiting per tenant for at most 5 s, then refused as busy (so at most 8 x 48 MB of isolates, per serving process).

## Review items -> what changed (second review, REVISE at 76bbd72a0)

- S1 (four writers skipped the block): hook moved to the one shared site above; one PostgreSQL test per path (`logic-block-move`, `-line-fill`, `-template-lines`, `-rederive`, plus `-record` for create/update), each with a control that removes the shared call; `logic-block-move-kind` removes moves. "Extend sets Days to 90, 60-day guard" is the move test and its control.
- S2 (platform-computed targets): refused at apply (numbered field), at drafting and approval (compiled candidate), and in the hook; review lines show labels (`sets Charge (northstar.app:field…)`). Unit test and control per class (state, assigned, derived, resolved, quantity output, unwritten, create-only), `logic-block-target-hook`, and PostgreSQL `logic-block-targets` (derived Deposit and create-only First day refused while drafted) with `logic-block-draft-target-check`. Field missing from an operation's list: classified from its writers; proven on the move whose only argument is Days while the block sets Charge (a narrow edit operation has the same shape).
- S3 (unchanged value added): a value equal to the stored one (decimals compared canonically) stays out of the change unless typed; unit and PostgreSQL (`changes` holds Reference only); control `logic-block-unchanged-value`. A locked-state edit is not testable on an owner-built type (no state lock exists for them); the change-document check is the observable effect.
- S4 (-0): the guest encoder writes 0; test and control `logic-block-negative-zero`.
- S5 (no drafting check): `logicBlockUseFieldProblem` (kind, decimal places against scale) at apply and on the candidate at drafting and approval; unit, PostgreSQL and control `logic-block-use-field-check`. Empty optional input: owner ruling 1.
- Exhaustion: per-tenant and per-process cap above; control `logic-block-tenant-cap`. Evaluation still happens under the row lock, bounded by the cap and the budget.
- Budget not what stops a loop: lowered to 128 and the comment corrected; a new test proves `cpu-limit` with a 60 s watchdog; control `logic-block-instruction-budget`. The old 4 s assertion is kept (now ~0.1 s per run).
- Loaded-host test used `wallMs: 30_000`: a new test runs 20 trivial blocks under the production 1 s watchdog.
- Long native call: bounded by the watchdog only; said in the budget comment.
- Pinned definition refuses a missing or mismatched digest: unchanged; full CI must confirm no fixture trips it (not verified in lane).
- Release verification skipped blocks: owner ruling 3 above; unit and PostgreSQL tests, controls `logic-block-release-examples` and `logic-block-release-admission`.
- Raw JSON uses box, no prefill; approval re-check under the release lock; per-process check-in-flight set; not a change-set member, no migration, no reader rung: unchanged, follow-ups.

## Controls (`test/evidence/SANDBOXED-LOGIC-2.expected-red.json`, 29 entries)

All 29 run red and restored in lane (`check-expected-red.sh --run`): the 6 first-round entries; 16 unit entries (optional null and example, unchanged value, -0, use-field check, target hook and one per target class, release examples, instruction budget, tenant cap); 7 PostgreSQL entries (shared site on create/update, line fill, template lines; re-derivation and moves each switched off for that writer alone; drafting target check; release admission). The SANDBOXED-LOGIC-1 manifest: 5/5 red again. A whole-site control on the move test reds first on its create assertion, so the move is proven by `logic-block-move-kind` instead.

## Gates (lane)

- Typecheck clean; eslint and prettier clean on touched files; `regen-shared --check` current; `check-expected-red.sh` valid (3912 entries).
- Unit and architecture: the logic-block files plus `customization-ai-draft-gates` and `logic-block-authority`, 43/43. Shard, hygiene and lock architecture files: 53/56. The 3 failures are the lease/lock tests that need a non-root host (noted on base by SANDBOXED-LOGIC-1). `customization.test.ts`: 68/78. All 10 failures `git show` commits that this shallow clone does not have.
- PostgreSQL, each 1/1: `logic-block-record` (254 s), `-targets`, `-release`, `-move` (338 s on a loaded host), `-line-fill`, `-template-lines`, `-rederive`.
- Language coverage: obligation kinds for `inputs[].optional` added to `decisions/SANDBOXED-LOGIC-2.json`. The full check needs a reachability run token, which this lane does not have, so it is not verified here.
- Not verified here: full CI, including whether any fixture or migrated release trips the digest-checked pinned read.

## Later commits on this branch (another session)

`dd65711` and `bb69b32` ("second review: N1, L1, L2") were pushed by another session on top of this lane's head `83b60fc` while its controls ran. The record claim stops at `83b60fc`; this lane's PostgreSQL and expected-red gates cover only that head. On the combined tip, typecheck is clean, the logic-block unit and authority files pass 36/36, and the manifests validate (3922 entries). Their own record lines, controls and PostgreSQL test (`logic-block-formula`) are theirs to report.

## Test it yourself

```
node --import tsx --test test/unit/logic-block-review-fixes.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/logic-block-move.test.ts
```

In plain terms: on a Rental type with Days, Day rate and Charge, approve a calculation that sets Charge and refuses more than 60 days. Then Extend a rental to 10 days: Charge is recomputed. Extend another to 90: refused with "A rental is at most 60 days." and nothing changes. Leave Discount empty on a calculation whose Discount is optional: the save goes through at the full price. Try to draft a calculation that sets a calculated field (like Deposit = 2 x day rate): refused, naming "Deposit".

## Decisions

- Owner rulings 1-3 taken as given by the orchestrator (recorded above).
- A move without arguments runs blocks only when one reads the state field.
- Shards 111-113 added (existing shards full); `logic-block-record` moved off the over-budget shard 102.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SANDBOXED-LOGIC-2", "base": "bf36866a78f24c1bbd2528bd0829e8ae0c38ca77", "head": "83b60fc4d1b3acc9c61039f826142dc8dd696ed6", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/customize-screen.ts", "docs/execution/packets/SANDBOXED-LOGIC-2.md", "package.json", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/logic-block-use.ts", "packages/canonical-model/src/logic-block.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/apply/workflow.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/logic-block-draft.ts", "packages/customization/src/logic-block-review.ts", "packages/customization/src/render.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/logic-block-binding.ts", "packages/postgres-provider/src/logic-block-compile.ts", "packages/postgres-provider/src/logic-block-isolate-worker.ts", "packages/postgres-provider/src/logic-block-runtime.ts", "packages/postgres-provider/src/logic-block-verification.ts", "packages/postgres-provider/src/logic-block.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "scripts/run-matrix.sh", "test/agent/build-eval-cases.ts", "test/architecture/logic-block-authority.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/test-lock-observability.test.ts", "test/evidence/G16-LINKED-READS-S2.expected-red.json", "test/evidence/SANDBOXED-LOGIC-1.expected-red.json", "test/evidence/SANDBOXED-LOGIC-2.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SANDBOXED-LOGIC-2.json", "test/helpers/reachability-producers.ts", "test/postgres/logic-block-line-fill.test.ts", "test/postgres/logic-block-move.test.ts", "test/postgres/logic-block-record.test.ts", "test/postgres/logic-block-rederive.test.ts", "test/postgres/logic-block-release.test.ts", "test/postgres/logic-block-targets.test.ts", "test/postgres/logic-block-template-lines.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/logic-block-review-fixes.test.ts", "test/unit/logic-block-use.test.ts", "test/unit/logic-block.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "applyLogicBlocksToWrite"}, {"path": "packages/canonical-model/src/logic-block-use.ts", "name": "logicBlockTargetProblem"}, {"path": "packages/canonical-model/src/logic-block-use.ts", "name": "logicBlockUseFieldProblem"}, {"path": "packages/postgres-provider/src/logic-block-runtime.ts", "name": "releaseLogicBlockIssues"}, {"path": "packages/postgres-provider/src/logic-block-runtime.ts", "name": "LogicBlockEvaluationSlots"}, {"path": "packages/postgres-provider/src/logic-block-verification.ts", "name": "logicBlockUseIssues"}, {"path": "packages/postgres-provider/src/logic-block-binding.ts", "name": "applyLogicBlockUses"}]}
```
