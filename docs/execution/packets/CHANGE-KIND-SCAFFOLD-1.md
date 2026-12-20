# CHANGE-KIND-SCAFFOLD-1 — Declare Customize change kinds once, derive the registries, scaffold new kinds

Status: Built (merged at 257402237); integrated batch-243 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Branch `packet/CHANGE-KIND-SCAFFOLD-1` from `claude/batch-240` at `3071170a5`. No migration, grant, permission, AI exception or owner-visible change.

## Today, missing, slice, follow-ups

- **Exists.** Each change kind was hand-registered in about 13 places (five recent kinds touched 15 to 25 files each: `f1d542a6c`, `5d24e8a0c`, `715c5d0e2`, `3e85773c2`, `eb8873909`).
- **Missing.** No single declaration. Each registry was hand-copied and could drift.
- **Slice built.** One descriptor per kind in `packages/customization/src/change-kinds/`. Thirteen registry entries derive from `CHANGE_KINDS`. Migrated: board, calendar, resource-row calendar, timeline, booking set. An opt-in declarative form (`builder.fields`) submits the drafter input through the kind's own `toMembers`. `scripts/new-change-kind.mjs` scaffolds a kind.
- **Follow-ups (not built).** Migrated kinds keep their bespoke forms; `render.ts` diff sentences stay per surface; the member union, refusal-code union and `CustomizationTargets` stay hand-written type authority; more kinds can migrate, one PR each, checked byte for byte.

## Byte identity (five migrated kinds)

- Static outputs hashed before and after match (drafter names, 67 `describeDrafterKind` lines, tool schema, patch kinds, upgrade set, rules, REPAIRABLE 26 codes `6f5df478…`). Recorded outputs: 3,736 identical across 16 unit files, using temporary wrappers that were never committed, so a reviewer cannot re-run that comparison. The reviewer checked the five migrations by reading.

## Counts

- Files per new kind: before, 15 to 25 files with entries hand-written in about 13 registries; after, 4 files created and 6 edited automatically at checked anchors. This is the real gain: fewer places to edit, not fewer lines (268 per-kind registry lines removed, 181 added, 299 moved into the five descriptors).

## Review items -> what changed (fix round)

1. Generator wrote an eval-case waiver -> it no longer touches `build-eval-cases.ts`; it prints the step. Gate (a) is red until a person adds a scored case or a dated exception. Test: `the generator writes no gate waiver…`; control `scaffold-writes-no-eval-waiver`.
2. Generator set `repairable: true` and pre-filled `EXPECTED_REPAIRABLE` -> it scaffolds `repairable: false` and leaves the gates test alone; the Record type fails typecheck until a person adds the line. Test: `the scaffold does not let the AI drafter repair by default`; control `scaffold-repair-default-no` (item 1's test also covers the table).
3. An unfinished scaffold was green -> new `unfinishedChangeKind` gate. The stub apply is wrapped in `unfinishedApply`. Each CHANGE_KINDS row fails on that wrapper or on TODO in guidance, rules, hidden keys, examples or review label. A source scan also fails on TODO in `change-kinds/` or `apply/`. Controls: `unfinished-apply-fails-gate`, `todo-drafter-text-fails-gate`, `gate-reads-every-registered-kind`.
4. AI-COVERAGE row trusted -> each descriptor kind's row is now read and compared with DRAFTER_KIND_NAMES, selection and member schemas (`…its AI-COVERAGE row states what the registries say`). The generator wrote `allowed inside changeSet: no` although the member is in the changeSet union, so it now writes `yes`. Control `coverage-row-is-read`.
5. Anchors -> unchanged; the dry-run test now expects 6 edits.
6. Form errors -> confirmed by reading: `customize-screen.ts` catch shows `Error.message` and ZodError as a refusal sentence (CUSTOMIZE-FORMS-2 path). No change.
7. No `definitionAfter` -> stated in `builder.ts`: kinds whose `toMembers` drafts against the catalog keep a bespoke form.
8. Line counts -> Counts above now lead with files per kind.
- Controls: `described-apply-dispatch` (genuine, thin) and `described-repairable-authority` kept unchanged; the independent repair check is `EXPECTED_REPAIRABLE`, now hand-kept again (item 2). Ruling "eval record, not exception" withdrawn (item 1).

## Trial (throwaway worktree, discarded)

`declareRecordTag` scaffolded. Its own test passed 3/3, upgrade 106/106 and coverage audit 4/4. Red as intended: descriptor gate 2 rows, AI gates (a) and (b), and typecheck (one error: `EXPECTED_REPAIRABLE` missing the code). After a simulated person finished it (real apply, no wrapper, no TODO, table line, dated exception) everything passed: typecheck 0, 3/3, 40/40, 11/11.

## Gates (at `79c6844c3`)

Typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current. Unit: change-kind-descriptors 34/34, new-change-kind 6/6, ai-draft-gates 11/11, customization-upgrade 105/105, ai-coverage-reachability 4/4. Expected-red: 8 of 8 reproduced and restored. `repository-hygiene` 12/13: the matrix-lock test needs Docker (`docker ps failed`) and was not run in this sandbox. No PostgreSQL file touched.

## Decisions

- The generic form is opt-in (`builder.fields`); the scaffold's apply refuses record types the owner did not build and retired ones.
- Stub detection uses a runtime marker (`unfinishedApply`) plus a TODO scan, not a behaviour probe; a person must deliberately delete the wrapper.
- Edits outside topic: one import and one spread in `customization-service.ts`, one branch and one route in `customize-screen.ts`.
- Batch-243: the declarative form (`renderChangeKindForm`, `changeKindSubmission`) moved from `apps/web/src/change-kind-form.ts` into `customize-screen.ts`, the one Customize file the surface seam (SURF001) admits markup in; behaviour unchanged.

## Test it yourself (under 10 minutes)

1. `node scripts/new-change-kind.mjs declareRecordTag --dry-run` lists 4 files to create and 6 to edit and writes nothing.
2. `node --import tsx --test test/unit/change-kind-descriptors.test.ts test/unit/new-change-kind.test.ts` passes 34 and 6.
3. Scaffold for real in a scratch branch: its own test passes, but `change-kind-descriptors` and `customization-ai-draft-gates` fail until you finish it.

## Integration (batch 243)

Batch-243 integrator: the declarative form moved into `customize-screen.ts`, and one CALENDAR-1 expected-red check was re-pointed to follow it. Behavioral: no Critical path touched.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CHANGE-KIND-SCAFFOLD-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"79c6844c35c383855b8dba5b12cfe16fec4a5aca","changedPaths":["apps/web/src/change-kind-form.ts","apps/web/src/customize-screen.ts","package.json","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/change-kinds/board-view.ts","packages/customization/src/change-kinds/booking-set.ts","packages/customization/src/change-kinds/builder.ts","packages/customization/src/change-kinds/calendar-view.ts","packages/customization/src/change-kinds/descriptor.ts","packages/customization/src/change-kinds/draft-ids.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-kinds/resource-rows-view.ts","packages/customization/src/change-kinds/timeline-view.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/customization-service.ts","scripts/new-change-kind.mjs","test/architecture/repository-hygiene.test.ts","test/evidence/CHANGE-KIND-SCAFFOLD-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/change-kind-descriptors.test.ts","test/unit/new-change-kind.test.ts"],"symbols":[{"path":"packages/customization/src/change-kinds/descriptor.ts","name":"unfinishedChangeKind"},{"path":"packages/customization/src/change-kinds/descriptor.ts","name":"unfinishedApply"},{"path":"packages/customization/src/change-kinds/index.ts","name":"applyDescribed"}]}
```
