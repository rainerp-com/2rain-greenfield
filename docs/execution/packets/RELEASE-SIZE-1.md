# RELEASE-SIZE-1 — The compiled release is one small file per recorded release, so GitHub accepts the next change to the app

Status: BUILT (gates green; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/RELEASE-SIZE-1` from `claude/fix-245` at `b8c587ad3`. No migration, permission, grant, `.github/`, AGENTS.md or §4 Critical path change. Release loading changes, so a Critical read is owed on `apps/web/scripts/compiled-release-files.ts`.

**Before.** `apps/web/release/app.compiled.json` held all 15 recorded releases plus the bootstrap: 103,190,387 bytes (98.4 MiB). GitHub refuses a file over 100 MiB; the next change to the app made it 110,256,715 bytes.
**Now.** `apps/web/release/app.compiled/` holds one file per release, named by the SHA-256 of its bytes, and `index.json` (3 KB), which lists them in lineage order with each release root.

## Who reads it, and which entries they need
| Reader | Needs |
|---|---|
| `compile-app-release.ts` (build, `--check`, truncate) | every entry: each is reproduced from its predecessor's root |
| `composition-root.ts`, `staff-publisher.ts` (first install, activation, upgrade, rollback) | the whole envelope goes to `parseCompiledApplication`; predecessors serve replay, upgrade and rollback |
| 106 test and helper files | mostly the head; advancement and rollback tests need predecessors |
| archived-reader tests | the old single file inside pinned old commits: unchanged, on purpose |

## Claims
1. `readCompiledRelease` is the only reader of the directory. Its result stringifies to exactly what the single file parsed to (member order included), so every digest, root, signature input, golden and pin is unchanged.
2. It refuses a missing, altered, unlisted or repeated file, an index that is not the versioned shape, and a file that is not the release the index names. Every earlier check on the loaded envelope still runs.
3. A change to the app adds one file and edits the index; recorded files are never rewritten. `--truncate-invalid-lineage` and `--pre-tenant-rebaseline` remove the files they drop.
4. Any file over 25 MiB fails preflight (`file-sizes`) and `release-size.test.ts`, naming the file and what to do.

## Sizes
| | before | after |
|---|---|---|
| largest release file | 103,190,387 B | 7,060,875 B |
| largest file after ACCOUNTING-WIRING-1 recompiled | 110,256,715 B (refused) | 7,062,675 B |
| files touched by one app change | the whole file | 1 new file (about 7 MB) and 4 index lines |
| what git sends for that change | not measured | 819,311 B (thin pack) |
The directory still totals about 103 MB on disk; all releases pack to 2.8 MB in git.

## Controls (`test/evidence/RELEASE-SIZE-1.expected-red.json`, 3 reproduced and restored)
- `release-part-altered`, `release-part-missing`, `release-part-unlisted` (claim 2): each makes the loader accept the bad directory, and the named test fails with "Missing expected exception".

## Proof with ACCOUNTING-WIRING-1 (throwaway merge, not pushed, deleted)
Merged `origin/packet/ACCOUNTING-WIRING-1` (one conflict, `package.json`, resolved by `regen-shared`), recompiled, `--check` green, `release-size` 7/7. `inventory-definition` 15/15, including the X9 release-root pin that lane recorded under the single-file layout: the new layout gives the same root.

## Gates
At `81cd15d42` (the last executable commit):
- Hosted preflight, 17 steps green: https://github.com/arpabove/arp/actions/runs/50542294012
- Hosted PostgreSQL, 45 pass: `composed-application-verification` 19, `request-runtime-view` 21, `declared-list` 2, `staff-worker-link` 2, `composed-application-advancement` 1: https://github.com/arpabove/arp/actions/runs/50541767353
- Hosted PostgreSQL, 7 pass (`rollback-edges` 2, `relation-install` 2, `staff-guided-refund-review` 2, `report-company-reader-bytes` 1) and the browser file `composed-application.spec.ts` 20 pass: https://github.com/arpabove/arp/actions/runs/50543227865
- Laptop: typecheck, eslint and Prettier clean; 65 changed or related architecture, compiler, integration, contract and unit files, 1365 pass, 0 fail; `check:boundaries` passes.
- The compiled `dist/` build loads the release through both readers (`readCompiledApplication`, `readStaffRelease`).
- NOT verified: full CI; the other changed PostgreSQL files, which only had the same read call replaced and are typechecked.

## Test it yourself
```
node --import tsx --test test/architecture/release-size.test.ts     # 7 pass, about 5 seconds
ls -lS apps/web/release/app.compiled | head -3                      # nothing over about 7 MB
mv apps/web/release/app.compiled/7f80*.json /tmp/ && corepack pnpm check:app-release   # refused: "part 7f80….json is missing"
git checkout -- apps/web/release/app.compiled && corepack pnpm check:app-release       # passes again
```

## Decisions (one line each)
- New path, old file deleted: a reader that was missed fails on a missing file instead of reading something else.
- Identical sub-artifacts are not shared between releases: it would cut a change from about 6.9 MB to 4.6 MB on disk, for a third layer of references to verify.
- No lineage entry dropped. ADR-0066 allows a re-baseline to one entry (about 7 MB in total); that stays the orchestrator's choice and is no longer urgent.
- `NORTH_STAR_APP_COMPILED_PATH` and `STAFF_COMPILED_APPLICATION_FILE` now name the directory; a deployment that sets the second must point it there (the old value fails at start). `docs/operations/staff-signin.md` says so.
- Files are two-space JSON outside Prettier, so a Prettier upgrade cannot change their digests. `apply-split-digests` hashes the index (its pin was already stale).
- The 25 MiB limit is new; the next largest tracked file is 6.8 MB.
- No packaging change: no Dockerfile copies the release (`analysis/image` does not); `start-production.mjs` links the whole `release` directory.
- For the batch: a lane that still carries `app.compiled.json` gets a modify/delete conflict. Delete it, take this directory, run `build:app-release`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RELEASE-SIZE-1","base":"b8c587ad38a7f4c29eb18e35db430eeaa8298780","head":"81cd15d427c364ef5500f34bd0642495d1e8a210","changedPaths":[".agents/skills/git-workflow/SKILL.md",".prettierignore","apps/api/src/composition-root.ts","apps/api/src/staff-main.ts","apps/api/src/staff-publisher.ts","apps/web/release/app.compiled.json","apps/web/release/app.compiled/06d74025a4291d91c88feeee994142d12a45accb52bfa0fc89eee0500b66e8f4.json","apps/web/release/app.compiled/1608ecb8ae499d66c502510118d97ff6a990078e6b83973e575dd128bf2c88cc.json","apps/web/release/app.compiled/273fb43a505bb74393a2b34bdf2fd978364c023ded8d7dda98bddb996333adb9.json","apps/web/release/app.compiled/3342f26a354c112816f7f0805ef964f238cd51eafb6dfa94387ed01447f51f6e.json","apps/web/release/app.compiled/45a0be35056a9db2361129910ccfb1b4cc7e789b0f5599ab7352373a963fc2d2.json","apps/web/release/app.compiled/51694bd0b2451e28b92bc9a3b69943c420a334535d86c8f18139bc5a6f39e09b.json","apps/web/release/app.compiled/5ff6b314f698ddb0790f433d67280960fc55b6f5e85525a4af523ea6589df5e5.json","apps/web/release/app.compiled/7f80aa5ae0bf249d63aa0c02acc3c0e021ba4a4b0006fd8f4b915aae968b7e1b.json","apps/web/release/app.compiled/9620b9d4ebcb5257a2f5d8fdaef6e8418a0c213a82dc7aa820a3be6dca2da41e.json","apps/web/release/app.compiled/a5c669ab0691d38263179b7a9c10c207a4ceaa3f35705a1e1c78a391968d2dd4.json","apps/web/release/app.compiled/b5a6ee40dc10aca95ae4364d373c47cbdca303dbe1b781ecd83dce7bc6d35f39.json","apps/web/release/app.compiled/b96ee9e1f12f0c71db9f6a368b6bea7a230f2c626886b462bded1c2f9893eb77.json","apps/web/release/app.compiled/cb72e585d8ae9e9ee972d891d72b6d4781d2cdb3125532bee24657c53c44c23d.json","apps/web/release/app.compiled/d58e2845b45098eff23c7b7cce11b55b26d1b3330d2d4dec90951105ed28c64b.json","apps/web/release/app.compiled/dae4839d779c9ad43c31249710ee613397e1a73e5243c62444cdd6ea7e8d15db.json","apps/web/release/app.compiled/faf8f97b7f835bace8211f484cf282cd75a7351bcdeff06ad663d8cb1fdc8ff5.json","apps/web/release/app.compiled/index.json","apps/web/scripts/compile-app-release.ts","apps/web/scripts/compiled-release-files.ts","apps/web/test/browser/composed-application.spec.ts","apps/web/test/surface-runtime-contract.test.ts","docs/operations/staff-signin.md","packages/canonical-model/src/constants.ts","packages/customization/src/release-envelope.ts","packages/postgres-provider/src/customization-service.ts","scripts/preflight.mjs","scripts/tracked-file-sizes.d.mts","scripts/tracked-file-sizes.mjs","test/agent/compiled-view.ts","test/architecture/ledger-journal-core.test.ts","test/architecture/preflight.test.ts","test/architecture/record-state-writers.test.ts","test/architecture/release-size.test.ts","test/architecture/repository-hygiene.test.ts","test/compiler/compiler-semantic-profile.test.ts","test/compiler/g2-module-conformance.test.ts","test/compiler/report-analysis.test.ts","test/compiler/report-company-access.test.ts","test/compiler/reversibility-census.test.ts","test/evidence/RELEASE-SIZE-1.expected-red.json","test/helpers/application-before-stock-count-workflow.ts","test/helpers/billing-drafts-fixture.ts","test/helpers/booking-rule-fixture.ts","test/helpers/booking-states-fixture.ts","test/helpers/combined-business.ts","test/helpers/composed-application-suite.ts","test/helpers/custody-fixture.ts","test/helpers/customization-fixture.ts","test/helpers/dispatch-definition.ts","test/helpers/dist-discovery-steps.ts","test/helpers/document-stock-fixture.ts","test/helpers/filtered-aggregates-fixture.ts","test/helpers/generate-fresh-tenant-full-replay-schema.ts","test/helpers/governed-storage-target.ts","test/helpers/handyman-discovery-steps.ts","test/helpers/line-stock-fixture.ts","test/helpers/line-totals-fixture.ts","test/helpers/link-set-fixture.ts","test/helpers/linked-move-controls-fixture.ts","test/helpers/linked-move-fixture.ts","test/helpers/linked-step-fixture.ts","test/helpers/open-item-fixture.ts","test/helpers/record-import-fixture.ts","test/helpers/rental-discovery-steps.ts","test/helpers/role-binding-fixture.ts","test/helpers/staff-ai-writer.ts","test/helpers/staff-browser-fixture.ts","test/helpers/time-clock-fixture.ts","test/helpers/time-totals-fixture.ts","test/helpers/work-log-fixture.ts","test/integration/field-kind-round-trip.test.ts","test/integration/surface-data-binding.test.ts","test/postgres/bank-receipt-ai-provider.test.ts","test/postgres/booking-slot-tracked.test.ts","test/postgres/booking-slot-ui-tasks.test.ts","test/postgres/booking-start-guard.test.ts","test/postgres/communication-threads.test.ts","test/postgres/composed-application-advancement.test.ts","test/postgres/composed-application-relation-install.test.ts","test/postgres/composed-application-reversal.test.ts","test/postgres/composed-application-rollback-edges.test.ts","test/postgres/composed-application-verification.test.ts","test/postgres/customization-world.test.ts","test/postgres/declared-list.test.ts","test/postgres/inventory-posting.test.ts","test/postgres/price-lists.test.ts","test/postgres/reservation-live-read.test.ts","test/postgres/resource-allocation-writers.test.ts","test/postgres/resource-allocation.test.ts","test/postgres/staff-guided-refund-review.test.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-refund-draft.test.ts","test/postgres/staff-worker-link.test.ts","test/postgres/unit-down.test.ts","test/postgres/workflow-engine-fact.test.ts","test/unit/apply-split-digests.test.ts","test/unit/billing-binding-customize.test.ts","test/unit/booking-slot-tracked.test.ts","test/unit/booking-slot-ui-states.test.ts","test/unit/booking-slot-ui.test.ts","test/unit/compile-chain-work.test.ts","test/unit/compile-perf-combined.test.ts","test/unit/customization-booking-set.test.ts","test/unit/customization-booking-slot.test.ts","test/unit/customization-calendar.test.ts","test/unit/customization-display-limits.test.ts","test/unit/customization-map.test.ts","test/unit/customization-resource-rows.test.ts","test/unit/customization-sandbox-step-cache.test.ts","test/unit/customization-timeline-view.test.ts","test/unit/customization-upgrade.test.ts","test/unit/customization.test.ts","test/unit/dev-environment.test.ts","test/unit/fab-project-discovery.test.ts","test/unit/guard-move-customize.test.ts","test/unit/inventory-definition.test.ts","test/unit/learn-guide.test.ts","test/unit/learn-tour.test.ts","test/unit/line-rows.test.ts","test/unit/link-set-later.test.ts","test/unit/linked-step-move.test.ts","test/unit/linked-step-return.test.ts","test/unit/linked-step.test.ts","test/unit/logistics-discovery.test.ts","test/unit/party-definition.test.ts","test/unit/report-field-bindings.test.ts","test/unit/reservation-place-figures.test.ts","test/unit/resolved-values.test.ts","test/unit/resource-allocation.test.ts","test/unit/staff-role-selection.test.ts","test/unit/surface-presentation.test.ts","test/unit/time-clock-customize.test.ts","test/unit/unique-scope.test.ts","test/unit/unit-down.test.ts","test/unit/work-log-customize.test.ts","test/unit/workflow-conditions.test.ts","test/unit/workflow-triggers.test.ts"],"symbols":[{"path":"apps/web/scripts/compiled-release-files.ts","name":"readCompiledRelease"},{"path":"apps/web/scripts/compiled-release-files.ts","name":"writeCompiledRelease"}]}
```
