# CHANGE-KIND-SCAFFOLD-1 — Declare Customize change kinds once, derive the registries, scaffold new kinds

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/CHANGE-KIND-SCAFFOLD-1` from `claude/batch-240` at `3071170a5`. No migration, grant, permission, AI exception or owner-visible change.
CI tier: pending full

## Today, missing, slice, follow-ups

- **Exists.** Each change kind is hand-registered in about 13 places. Five recent kinds show it: `addTimelineViewRevision` (`f1d542a6c`, 25 files), `declareLineFill` (`5d24e8a0c`, 19), `declareItemFlow` (`715c5d0e2`, 17), `declareStructure` (`3e85773c2`, 22) and `declareDocumentMatch` (`eb8873909`, 15).
- **Common boilerplate.** `ai-draft-kinds.ts` (DRAFTER_KINDS, selection schemas), `ai-draft.ts` (convertMember), `apply.ts` (import, switch, supersession, board check), `apply/shared.ts` (refusal union), `authoring-rules.ts`, `patch.ts` (member union and PATCH_KINDS), `targets.ts` (interface and offers), `upgrade-diagnostics.ts`, `upgrade-replay.ts` (supersession, board, refusal), `index.ts`, REPAIRABLE in `customization-service.ts`, `customize-screen.ts` (review label and form) and three test registries (AI gates, upgrade replay cases and eval cases), plus AI-COVERAGE.md.
- **Missing.** No single declaration. Each registry was hand-copied and could drift.
- **Slice built.** One descriptor per kind lives in `packages/customization/src/change-kinds/`. Thirteen registry entries derive from `CHANGE_KINDS`. Five kinds were migrated: board, calendar, resource-row calendar, timeline and booking set. A declarative builder form submits the drafter input, and the kind's own `toMembers` turns it into a patch through the same path the AI drafter uses. `scripts/new-change-kind.mjs` scaffolds a kind that starts green.
- **Follow-ups (listed, not built).** (1) The five migrated kinds keep their bespoke Customize forms (`customize-screen.ts` timeline, calendar and board forms), so the generic form is used only by kinds that declare `builder.fields`. (2) `render.ts` release-diff sentences remain per surface. (3) The member schema union in `patch.ts`, the refusal-code union and the `CustomizationTargets` interface stay hand-written as the type authority, and the generator inserts those lines. (4) More kinds can be migrated, one PR each, and each must be checked byte for byte.

## What derives from a descriptor (no edit for a new kind)

The derived entries are DRAFTER_KINDS, DRAFTER_SELECTION_SCHEMAS, AUTHORING_RULES, REPAIRABLE_REFUSAL_CODES, UPGRADE_PATCH_KINDS, CUSTOMIZATION_PATCH_KINDS, the `customizationTargets` offers, the `applyOne` dispatch, board-revision supersession in both apply and replay, replay refusal classification (`replayBlockingId` and `replayEntity`), drafter `convertMember`, the review label, the declarative form (`?customize&changeKind=<kind>`) and the parity test rows (`test/unit/change-kind-descriptors.test.ts`). `inRegistryOrder` keeps each migrated kind at its historical position in order-sensitive registries (the drafter prompt and rules text). New kinds are appended after them.

## Byte identity (five migrated kinds)

- **Static outputs.** Before and after hashes match for the drafter kind names, every `describeDrafterKind` line (67), catalog lines, the full drafter tool schema, member and patch kinds, coverage, upgrade set, authoring rules, change-member kinds, and the runtime REPAIRABLE set (26 codes, `6f5df478…`).
- **Recorded outputs.** The run used temporary wrappers that were never committed. It seeded `randomUUID`, then recorded inputs and outputs of `applyCustomizationPatches`, `parseCustomizationPatch`, `replayCustomizationPatches`, `customizationTargets` and `renderReleaseDiff` across 16 unit files, including the board, calendar, resource-row, booking-set, timeline, upgrade, AI drafter, screen and three discovery walkthroughs. All 3,736 recorded outputs were identical to the base, and two runs of the base matched.

## Line and file counts

- **Registry files.** 268 hand-written per-kind lines were removed from the ten registry files and 181 lines were added. The additions include the generic form wiring (+44 screen) and the generic replay branches (+37). Most removed lines moved into the five descriptors (299 lines: guidance, rules, conversions).
- **New shared code.** `descriptor.ts` 246, `builder.ts` 71, `index.ts` 81, `draft-ids.ts` 15, `change-kind-form.ts` 64, generator 476.
- **Files per new kind.** Before: 15 to 25 files touched, with per-kind entries hand-written in about 13 registries. After: 4 files created and 8 files edited automatically at checked anchors. A person writes only the TODOs in 2 files (descriptor and apply).
- **Trial.** In a discarded commit, `declareRecordTag` scaffolded in 2 s. Typecheck took 42 s. Its own test passed 3 of 3, parity 26 of 26, AI gates 11 of 11, upgrade 106 of 106 and coverage audit 4 of 4. Its generated expected-red control reproduced red.

## Silent-harm controls (`test/evidence/CHANGE-KIND-SCAFFOLD-1.expected-red.json`, run red then restored)

- `described-apply-dispatch`: each kind is applied by its own apply. Dispatching to another kind's apply fails 4 dispatch rows.
- `described-repairable-authority`: the AI drafter may repair exactly the refusals a descriptor declares repairable. Inverting the filter fails 5 registry rows.

## Decisions

- I treated the generator's `EVAL_CASE_EXCEPTIONS` entry as an eval-scoring record, not an AI authoring exception. The kind is scored offline by its scripted test, as `declareDocumentMatch` is. DRAFTER_EXCEPTIONS is unchanged.
- The generic form is opt-in (`builder.fields`), so existing bespoke forms render the same.
- The scaffold's apply stub makes no change and refuses record types the owner did not build and retired record types, so a new kind cannot write onto a first-party record.
- Edits outside this topic: one import plus one spread in REPAIRABLE (`customization-service.ts`) and one branch plus one route in `customize-screen.ts`.

## Test it yourself (under 10 minutes)

1. `node scripts/new-change-kind.mjs declareRecordTag --title "Record tag" --dry-run` lists the 4 files it would create and the 8 it would edit, and writes nothing.
2. `node --import tsx --test test/unit/change-kind-descriptors.test.ts test/unit/new-change-kind.test.ts` should pass 22 and 3 tests. One test drafts a board through the declarative form and through the scripted AI drafter and gets the same member.
3. Open Customize and add a timeline, calendar or board view. The forms and review lines should look as before.
