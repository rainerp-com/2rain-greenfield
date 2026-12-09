# TIME-CLOCK-1 — Clock in and clock out on any Customize-built record, with the person's own clock in the top bar

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48175611655

Tier Critical (migration `0133`, a writer, two minted permissions). Design `docs/design-notes/TIME-CLOCK.md` slice 1 with the confirm read's A1-A5 and the 2026-12-08 rulings. Base `origin/main` `4588d4711`. Stops taken: none (A1 needed no general skip of `authorizeOperation`; A3 needed no new projection family). Rungs 103 (operation) and 104 (surface); migration and rungs renumbered at integration.

## Claims

1. A1, proved first: `runtime.timeClock.ownClockOut` (app-shell Clock out, `POST /?timeClock=clockOut`) closes the caller's own open entry through `platform.time_own_clock_out`: person from the trusted request context, release and fence of the view, the clock-out operation of the entry's own block chosen in SQL from the pinned catalog, the actor envelope, the four trust rows plus receipt; only the platform boundary permission is asked, never the record type's operation or read permission. Its reply carries no record field. Test `A1 / C20` passes through the serving runtime after the person leaves the record's company (the gateway Task path is refused there).
2. `north_star_internal.time_apply` follows the latest `booking_apply` (0126): principal/request check, `humanOnly`, pointer at the fence, operation from the pinned catalog, rules from the pinned storage payload, closed input keys, request-key advisory lock before the receipt lookup, record row `FOR SHARE` (company = its `legal_entity_id`; a type with no company is admitted as booking admits it, reads then need a tenant-wide membership), policy epoch + version, clock in's operation and record-read permissions in SQL, the linked worker, one `FOR UPDATE` lock per person, the decision, then revisions, head, trust rows, receipt.
3. Storage: append-only `time_entry_revisions` (UPDATE/DELETE/TRUNCATE refused), `time_entry_heads` (no delete; partial unique open-here index), `time_clock_people`, `time_receipts`; forced RLS, no grants; server time only (`time_now()`, injectable in tests), whole seconds, work day from the company calendar.
4. Customize: `addTimeEntries` (block, two o1 operations with the `timeClock` binding, clock permission, Time read and permission, Clock in/Clock out Tasks) and `setTimeClockRules` (added at draft when none exists, A3); entries on the Customize screen (Record types → Time entries; Company settings → Time rules). Slice 1 admits only `refuse` and `none`.
5. Rules live as the `timeClockRules` member of the storage payload (as `accountLinkTarget`), verified at release load; the compiler refuses a block with no rules.
6. T7 `{source:'timeClock', field}` is generic (WORK-LOG reuses it): resolved per viewer from one read; unreadable makes every value unavailable, so no Clock Task is offered; `{timeClock.myName}` in labels.
7. A5: the Time list marks an open entry past the limit "Open too long" and a clock-closed entry longer than the limit "Closed after N h M min"; slice-1 sentences say "Clock out there first." and promise no lead fix.

## Decisions

- Operations are tier `o1` (the gateway admits capability effects at o1 only), not the note's `o0`.
- No `expectedRevision` binding: the gateway accepts it absent; SQL is the one authority on the per-command key list (C1), the executor passes arguments through.
- The Time list is a section rendered from the q2 read (`<own>_time_entries`), not a generic child dataset (a child dataset needs a scoped list); T8 is slice 2.
- Indicator: a top-bar splice in `app-server.ts`, one read per page load, only when the release declares a time block; a record the viewer cannot read is "a Repair order".
- Read binding id is `northstar.time:protocol.entries_v1` (read-model bindings must be canonical ids).
- Time sentences live in `apps/web/src/time-clock.ts` (ADR-0048 forbids interpolated catalog sentences).
- No boot-check change: the tables carry no grants at all (`REVOKE ALL FROM PUBLIC`), only the definer functions touch them.
- Drafter: `addTimeEntries`, `setTimeClockRules` are dated `DRAFTER_EXCEPTIONS` owned by slice 3.
- PostgreSQL: `time-clock.test.ts` in new shard 69 (one world, ~165 s); 65-68 reserved for parallel lanes.

## Controls

`test/evidence/TIME-CLOCK-1.expected-red.json` (19, all killed with the declared reason on CI, run https://github.com/rainerp-com/2rain-greenfield/actions/runs/48043198049): own clock-out needs no record permission (A1/C20), C1 closed keys, C2 person lock (two connections, two records), C3, C5, C6, C7, C9, A5 late mark, C10 replay and C10 key-lock-before-receipt (two connections, A2), C11 duration and interleave, C13, C18, C23 (pinned release stripped past the compiler), C24, C26 (two-company actor), C27. CLASSIFIED 610 → 629.
C4 (through the serving query) and C14 are in the manifest again (fix round 1, item 3); controls run 48127128037 kills both, plus the replay-after-permission control; the other five new controls: run 48121557817.

## Integration

Merged `origin/main` (`de0df95c2`, after PR #218 UNIT-DOWN-1 landed) into the packet at `e24cc41ad`; tip `81f45cca3`.

- The record-claim block keeps the pre-merge range (base `4588d4711`, head `d9813cc1a`, the packet's last code commit before the merge), so its migration path still reads `0131_time_entries.sql`.
- Migration `0131_time_entries.sql` renumbered to `0133_time_entries.sql` (main's top is `0131_booking_member_blocks.sql`); every reference updated: the expected-red manifest `file` fields, this record and both review records.
- Rungs: operation 104 and surface 104 sit above main's tops (103 and 102); `renumber-rungs.mjs` found nothing to move.
- Counts recomputed on the merged tree: CLASSIFIED 636 (main 612), tenant-completeness `expectedTableCount` 237 (main 233 plus the four time tables).
- Shards: main's 66 (unit-down) and this packet's 69 both kept; 55, 65, 67 and 68 stay reserved.
- Schema snapshots regenerated on `e24cc41ad` (evidence run https://github.com/rainerp-com/2rain-greenfield/actions/runs/48139924894): both IDENTICAL to the committed files, nothing to apply.
- Full CI https://github.com/rainerp-com/2rain-greenfield/actions/runs/48144680238 green on `81f45cca3`. A first full dispatch (run 48140977379) failed on one architecture test: shards 67 and 68 had dropped out of the reserved-gap list while resolving the conflict; restored in `81f45cca3`.
- Re-merge after LINKED-STEP-S1 (#220) took 0132: the migration is now `0133_time_entries.sql` (merge `65adcd02d`). The re-merge left the root test script with `test:postgres:69` glued to `check:demo-release`, shard 69 out of the `test:postgres` chain and `expectedTableCount` 234 for 238 classifications; fixed in `bb917f6a8` (tenant table count 238). Full CI https://github.com/rainerp-com/2rain-greenfield/actions/runs/48175611655 green on `bb917f6a8`; the first dispatch on `65adcd02d` (run 48173762772) was red on exactly those two architecture tests.
- Controls (all 19 plus the manifest's entries) re-run on `81f45cca3`: evidence run https://github.com/rainerp-com/2rain-greenfield/actions/runs/48150041741 green.
- Controls re-run on the re-merged tip `02ced8017` (all 25 entries): evidence run https://github.com/rainerp-com/2rain-greenfield/actions/runs/48182284210 green (26 jobs success).
- Local: typecheck, eslint, prettier clean; test:unit 1276/1276; `test-reachability` 20/20. Architecture and PostgreSQL suites not run locally (no Docker).

## Gates

- Full CI on code `0fa2ec1` (later commits: two net-zero probe pairs, the manifest and CLASSIFIED): every PostgreSQL shard (69 included), browser runner, architecture and scan-ancestry job green. Red: (1) quality was cancelled at its 25-minute limit after unit, compiler, integration and agent tests had all passed, the known limit PR #216 splits (not on main at this record); (2) the gitleaks remainder scan finds one leak in UNIT-DOWN-1 history, whose fix (`fix/gitleaks-unit-down-fp`) is not on main; (3) reachability and the CI gate follow from (1). Earlier full run 48045089885 found the indicator costing a view on every page (shards 18, 20, 21, 39, commercial, a browser budget); fixed in `0fa2ec1`.
- PostgreSQL file runs (evidence files mode): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48043192460 green 20/20.
- Schema snapshot: evidence run 48041020461 printed blob `eeb0aa4e5` (+1860 -0, log truncated); regenerated with the repository's capture code on local PostgreSQL 16, same blob; fresh-tenant replay IDENTICAL.
- Local: tsc, eslint, prettier, `check-expected-red.sh`, `expected-red-live-target` 13/13, app release fresh, `test:contracts` 52/52, surface seam and grammar, test-reachability, preflight coverage; test:unit 1165/1184, the 15 failing subtests all the shallow-clone `fatal: path … not in <sha>` environment failure (4 file aggregates). Docker and root-lease architecture tests not run here.

## Fix round 1

Review `docs/execution/reviews/TIME-CLOCK-1-review.md` (FIX). Full CI on `d9813cc1a`: run 48127135412 green; schema snapshot blob `e484119cf` (evidence run 48121550994).

| Item | Commit | Change |
|---|---|---|
| 1 Time read exposes the record | `2abaf14ad` | Gateway also requires the record's read permission for the Time read; test C4b (time-only role refused) and control `time-read-needs-record-read` |
| 2 Receipt before permissions | `2abaf14ad`, `50551680f` | `time_apply` looks the receipt up after policy and permissions (key lock first); test A2 (same-key retry after revocation refused) and control `time-replay-after-permission-checks`; C10 green |
| 3 C4 and C14 controls | `0d1628dab`, `d9813cc1a` | Back in the manifest, C4 via the serving query. Cause: the runner's `String.replace` turned `$$` in the replacement into `$`, so the migration failed in a before hook; mutations no longer carry `$$`. Runner now prints the mutated output tail |
| 4 Nits | `2abaf14ad` | Open here keyed on (type, record); Clock out returns to the same page; outcome sentence from a cookie the post sets; out-of-range `entryRevision` refuses |
| Merge and counts | `098804f24`, `e2efb10c6`, `9294bcead` | origin/main (PR #216) merged; CLASSIFIED 634; snapshot |

## Test it yourself

1. `corepack pnpm dev`, open Customize. Make "Repair order" (Name, Status; belongs to one company). Approve and Activate.
2. Record types → Time entries → Repair order → Add. The preview lists Clock in, Clock out, a Time list, the two permissions, the link sentence and the rules line ("one job at a time; entries open more than 12 hours are marked"). Approve and Activate.
3. Link two sign-ins to Worker parties on the Staff page. As Ana open a Repair order: "Clock in as Ana Ruiz"; press it; the Time list shows her open row and the top bar "Clocked in · RO-1042 · since 08:02".
4. As Ben clock in on the same order. Ana presses Clock out in the top bar. Ben tries a second order: "Ben Okafor is clocked in to RO-1042 since … Clock out there first."
5. Sign in unlinked and press Clock in: "…sign-in is not linked to a worker. Ask an owner to link it on the Staff page."
6. Automated: `node --import tsx --test test/unit/time-clock-customize.test.ts test/unit/time-clock-web.test.ts`; with Docker `test/postgres/time-clock.test.ts`.

## Owed

- Review nits left in Owed: company[0] of an array scope, retired clock-out operation, no-membership person, double viewer read on record pages, whole-payload parse per GET, rules-only floor, calendar join without tenant, titleOf.

- Slices 2-6 (A6-A8 apply there); the switch review variant (A7) and popup admission are slice 3.
- A Critical read is owed (migration, writer, minted permissions); a browser walkthrough and screenshots were not taken.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"TIME-CLOCK-1","base":"4588d471175cd6ef401f51ad62a2ecc0edba4841","head":"d9813cc1acaae72726dd72113e1871217b676bd0","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/api/src/erp-capabilities.ts","apps/web/src/app-server.ts","apps/web/src/customize-screen.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","apps/web/src/time-clock.ts","db/migrations/0131_time_entries.sql","db/schema.snapshot.json","docs/design-notes/TIME-CLOCK.md","docs/execution/reviews/TIME-CLOCK-design-confirm.md","docs/execution/reviews/TIME-CLOCK-design-read.md","package.json","packages/canonical-model/src/booking.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/surface-composition.ts","packages/canonical-model/src/time-clock.ts","packages/compiler/src/compiler.ts","packages/compiler/src/index.ts","packages/compiler/src/projections.ts","packages/compiler/src/storage.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/shared.ts","packages/customization/src/apply/time-clock.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/time-clock.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/package.json","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/serving-gateways.ts","packages/postgres-provider/src/time-clock.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/TIME-CLOCK-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/TIME-CLOCK-1.json","test/helpers/reachability-producers.ts","test/helpers/time-clock-fixture.ts","test/helpers/time-clock-world.ts","test/postgres/time-clock.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/time-clock-customize.test.ts","test/unit/time-clock-web.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/time-clock.ts","name":"createTimeClockGateway"},{"path":"packages/customization/src/time-clock.ts","name":"draftTimeEntries"},{"path":"apps/web/src/surface-composition.ts","name":"withTimeClockIndicator"}]}
```
