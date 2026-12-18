FIX LANE SANDBOXED-LOGIC-2. Continue branch packet/SANDBOXED-LOGIC-2 from its current tip (git fetch origin; git switch packet/SANDBOXED-LOGIC-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/SANDBOXED-LOGIC-1-fix.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULING for N1: after an approved block has run, re-run the platform's own formulas and derivations that read any field the block set (re-derive after the block, in dependency order, once; a cycle between a block and a formula is refused at draft and approval with a readable message). Do NOT refuse block targets merely because a formula reads them. Add the four missing controls the review names, and update the packet record (its claim head is stale). The two lows: a staged change must declare block-set fields in what its amendment writes; say plainly in the record that existing records recalculate on next write.

===== REVIEW =====
VERDICT: REVISE a7ff26dd462c5cc542acdeb644f1f20bf7a6690d

Re-review of the fix round. Reviewed: origin/packet/SANDBOXED-LOGIC-2 at a7ff26dd462c5cc542acdeb644f1f20bf7a6690d (the expected tip). Diff read: 76bbd72a07bd177efbf5dfc436468f8cf30ea827..a7ff26dd4 (6 commits, 36 files), plus the callers around it at the tip. Read-only: nothing was run (no pnpm, no tests, no PostgreSQL); every finding below is from reading, so write the test first and report what it shows. You (the fix lane) have not seen this review; everything below is an instruction to you. Continue the same branch; never rebase or force-push.

Framing check: the template's question did steer this round to one place, "can a wrong amount be stored silently", and that is where the one blocking item is. That item (N1) was already present at 76bbd72a0 and the first review missed it; the fix round did not introduce it, but it moved the block's site and restated the claim ("every check below sees their values") without closing it. Whoever reads this verdict should know the REVISE rests on N1 alone; everything the first review listed is fixed.

## What is fixed (do NOT change)

Write paths, enumerated with `git grep` for every `insertRecord(`, `updateRecord(`, `executeMutationOnClient(`, `prepareMutationOnClient` and every `INSERT INTO|UPDATE north_star_module` in `packages/`:

- Every field writer of a record goes through `prepareMutationOnClient` (`packages/postgres-provider/src/module-runtime-interpreter.ts:5310`), and the block now runs there, once (`:5454`, `applyLogicBlocksToWrite` `:4606`): create / update / move (main path `:2284`), line fill (`:1720`), template and raised lines (`:2469`), header-driven re-derivation and restored-line re-derivation (`rederiveLine` `:5053` through `prepare`). A move writes the block's values (`transitionRecordState` uses `columnAssignments` of the prepared input). S1 fixed on every path; there is no separate import writer (imports enter through the operation gateway).
- Writers that do not run blocks, all acceptable: archive, restore and link-set (they write no bound field); a move with no arguments when no block reads the state (`:4648-4656`); release-verification writes (`verifying`); the platform's own SQL writers (posting, custody, card collection: migrations 0079, 0095, 0102, 0108, 0117, 0127, 0154) and the materializer's new-field backfill (`module-storage-materializer.ts:1056`), whose columns a block can no longer target.
- S2 fixed: `logicBlockTargetProblem` (`packages/canonical-model/src/logic-block-use.ts:158`) refuses state, assigned, derived, resolved, quantity-output, unwritten (system / total / core-written) and create-only targets at drafting (`customization-service.ts:2527`), at approval (`:3202`) and in the write hook (`logic-block-binding.ts:322`); labels are shown. The audit classifies a block-set field the action's own list omits (`fieldClassification` `:15961`).
- S3, S4, S5 fixed as asked. Rulings 1 and 3 implemented: optional input is null with a required null example; `ensureReleaseAdmitted` (`composed-application-runtime.ts:2047`) is the single admission site (all six callers) and runs every block's examples through the stored program.
- Sandbox re-probe (by reading the diff of `logic-block-isolate-worker.ts`, `logic-block-runtime.ts`, `logic-block-compile.ts`): the only guest change is `-0` encoded as `0`; no new global, no host object, no shared state between runs. New inputs to a block are `null` for an empty optional field and the move's target state ID: both deterministic. The tenant ID is used only to pick a slot and never reaches the guest. The budget went down (1024 to 128 ticks), not up. No escape and no non-deterministic input opened.
- No existing test, control or limit was weakened. The G16 control `header-derived-before-lines` was re-pointed to the new line and still removes the same protection.

## Silent defects

### N1 (medium) — a field a block sets is not seen by the platform's own calculations on the same write, so a stale amount or quantity is stored

- Where: `module-runtime-interpreter.ts`. The platform derives BEFORE the block runs and never again: `deriveStoredDecimals` / `resolveStoredValues` on the main path (`:2252-2275`), in line fill (`:1701`), in template lines (`:2453`), in `rederiveLine` (`:5088`), and `prepareQuantities` + `deriveStoredDecimals` inside `prepareMutationOnClient` (`:5421-5450`); the block is applied after all of them (`:5454`). `logicBlockTargetProblem` refuses a target that IS derived, but allows a target that a derived field, a quantity entry or a resolved value READS (any ordinary field a create or edit action writes).
- Failing scenario (the record's own "price input" use): a rental line has Days, Day rate and Charge, where Charge is the platform formula Days × Day rate (a derived field). An approved block sets Day rate "on every save" (tiered: 100, or 80 from 7 days). A clerk changes Days from 3 to 10. The platform derives Charge = 10 × 100 = 1000.00 from the old rate; then the block sets Day rate to 80. Stored: Days 10, Day rate 80.00, Charge 1000.00. The invoice bills and posts 1000.00 instead of 800.00. On a later unrelated edit no operand changed, so Charge stays wrong. On create the formula uses whatever was typed into Day rate (or empty), not the block's value. The same holds for a block-set entered quantity feeding a quantity entry's stored outputs (stock), for a header field a block sets that the header's own formula reads (the lines get the block's value via `preparation.input.patch`, the header's own derived field does not), and on every path listed above.
- Fix expected, one of:
  1. After the block adds values, re-run the platform derivations for the fields the block changed (pass them as changed operands to `deriveStoredDecimals`, and re-run the quantity preparation when an entry's input changed), on all paths, i.e. inside the shared site; and refuse at drafting, approval and in the hook a use whose input is, directly or through formulas, derived from one of its own targets (a cycle). Or
  2. the minimum: add a class to `logicBlockTargetProblem`, "is read by a value the platform calculates", that refuses a target named by any derived-field expression, quantity-entry input or resolved-value key of the record type's operations, with the label, at the same three places, and say so in `CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED`'s authoring rule.
- Either way: one PostgreSQL test with exactly the scenario above (update, create, and a move with arguments) asserting the stored Charge, and one expected-red control that removes the new step or the new refusal.

### L1 (low) — an approved staged change writes block-set fields its amendment writer did not declare

- Where: `applyDeclaredChangeWriter` (`:6683-6780`). It checks the ORIGINAL request patch against `writer.fieldIds` and hands that patch to the capability, but `write()` stores the prepared `input`, which now carries the block's fields. The capability (which may post the amendment) never sees them. Either pass the prepared patch to both the check and the capability, or refuse a use whose target is outside the writer's fields on a type with `changeApproval.writer`. Test it.

### L2 (low) — existing records are not recalculated

- A block approved today leaves every stored record with its old value until that record is next written, and a newly added field's backfill does not run blocks. The review line says "whenever a … record is written", which is true; add "records already stored keep their value until next written" to the review lines so the approver is told.

## Announce-themselves issues (one line each)

- The record `docs/execution/packets/SANDBOXED-LOGIC-2.md` was not touched in this round: it still describes `applyLogicBlocksToSave`, a 1024-tick budget and "an empty bound input refuses the save", lists none of the second review's items, and its record-claim head is `09312aa6d`. Rewrite it (each review item -> what changed, the three rulings as taken, final head).
- A save waiting for an evaluation slot holds its database connection and row lock for up to 5 s, and one tenant may have 2 running + 16 waiting: 18 pooled connections from the shared pool. State the bound against the pool size, or take the slot before the locked read.
- `LogicBlockReleaseRefusal` is a plain `Error`; confirm the two approval call sites (`customization-service.ts:3081`, `:3176`) show its sentence rather than a generic failure.
- Admission runs up to 32 blocks × their examples, two fresh workers each, in sequence, on every first admission; say what lock is held meanwhile.
- No test for the first review's "edit notes" case as an UPDATE action (a two-field edit that omits the block's field); only the move covers the audit classification.
- No test for a locked-state edit of another field (S3 asked for it); the unit test covers only the patch contents.
- No test for a move without arguments whose block reads the state (`:4648-4656` and the `toStateId` overlay).
- `applyLogicBlocksToWrite` parses the whole operation catalog on every write of a type with a use; cache it per release.
- No migration, no GRANT/REVOKE/SECURITY DEFINER change, no reader rung; PostgreSQL shards 111-113 are new (renumbered at integration).

## Controls

- Genuine: `logic-block-optional-null`, `-optional-example`, `-unchanged-value`, `-negative-zero`, `-use-field-check`, `-target-hook`, `-target-state`, `-target-assigned`, `-target-derived`, `-target-resolved`, `-target-quantity`, `-target-unwritten`, `-target-create-only`, `-release-examples`, `-release-admission`, `-instruction-budget`, `-tenant-cap`, `-draft-target-check`, `-move-kind`. Each removes the protection it names and names a test assertion that depends on it.
- `logic-block-site-create-update`, `-site-move`, `-site-line-fill`, `-site-template-lines`, `-site-rederive`: all five apply the same mutation (the one shared call removed) against five different PostgreSQL tests. That is genuine per path and is the right shape for one shared site; keep them.
- Missing: nothing removes the approval-time use check (`customization-service.ts:3202-3215`); nothing removes the block-set audit classification (`:15961`); nothing covers the no-argument-move branch; and none exists for N1. Add them.
- Not verified here: that each control actually runs red and restores (nothing was run). The lane's count must be in the rewritten record.

## Generic?

Yes, unchanged: any owner-built record type, one Customize member, the same member from the form and the AI drafter (the new refusal code is repairable by the drafter), no industry words in runtime code.

## Rulings for the owner

- The three orchestrator rulings are implemented as given. One choice the lane made on its own: a REQUIRED input may be bound to a field that can be empty (the save is then refused while it is empty). Reasonable; it should be a line in the record.
- N1 needs a ruling if option 2 is taken: refusing every target that a platform formula reads removes the "block computes the price, platform extends it" pattern. Recommended: option 1.
