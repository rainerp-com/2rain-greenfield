# TIME-TOTALS-1 — a total of the hours clocked on a record, and a parent's total of them (FAB F4, D04 / row 6)

Status: Restored with TIME-TOTALS-1-JOIN at 0161, query reader 21. Original evidence below.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147
Design `docs/design-notes/TIME-TOTALS-1-DESIGN.md` + read `docs/execution/reviews/TIME-TOTALS-1-design-read.md` (GO, 12
amendments, orchestrator ruling 2026-12-11: hours only, cost stays with INV P10 TIME-COST-1, form in scope); FAB-GAPS-3 §5.
Base `packet/FAB-GAPS-3-S1` `56c3781f` (ruling: relaunched from this branch tip). Critical: `db/migrations/0140_*` (new
SECURITY DEFINER read + grant). Rung: query reader 20. Stops: none.

## Claims
1. `addDerivedValue` `total` takes `source: { kind: 'timeEntries' }` in place of `relationId`: `sum` = hours (`scale` 0-4,
   default 2), `count` = entries. Persisted shape `rollups[].source/scale` (a door, re-baselined pre-tenant).
2. Counted: each entry's head revision that has ended (`seconds`/`ended_at` set) and is not void, in the record's company
   (by fact, not `state = 'closed'`: an approved revision of P10 still counts). Open clocks are not counted; the page says so.
3. Hours = summed seconds / 3600 rounded once, half away from zero, at the total's scale. A roll-up (`total` over a link
   whose `aggregandFieldId` is a time total) sums its records' seconds and rounds once (C-F4d), sum only.
4. `platform.time_seconds_for_records(r, permission, entity, records[], companies[], counted[])` (0140, DEFINER, EXECUTE
   to `north_star_runtime` only): one call per total per get (roll-up ≤ `maximumLines`); each record in its own company
   under the Time list's read permission; no row when withheld, never raises; `counted = false` decides, adds nothing.
5. Withheld = "Hidden", never 0 or a part: a record whose time is withheld, a NULL company, or (roll-up) any record in
   another company than the totalling record withholds the whole total (C-F4a, C-F4c, C-F4e); a roll-up asks for the
   totalling record itself NOT counted: an empty one is Hidden too (review 5), and over its own type (a phase under a
   phase) it adds only its linked records' hours, never its own, at every depth (confirm 1). A derived total reading it
   is withheld. One company is all-or-nothing, so C-F4e reduces to the wall. A company-less totalling type's roll-up is
   Hidden for everyone, empty included (confirm 7, kept: a non-empty one is Hidden by the wall, so 0 would flip).
6. Refused by name: `{Type} has no clock-in to total.`; a rule reading it (`a clock-out does not lock the record`); misc shapes.
7. Query reader rung 20 when any total reads clocked time. 8. Screen: *Add a total* → "Time clocked on this {Type}" (types with Time entries); approval text and drafter (existing
   `timeEntries` catalog, A9; member guidance names the source). Record page: "Hidden" / "· Open clocks are not counted."

## Decisions
- Read placement (A12 kept exactly: runtime-only grant): the module statement only states the records and companies (one
  snapshot with the record); the hours are read right after it in the same read transaction as `north_star_runtime`
  (`MODULE_RUNTIME_READ_ROLE` restore/assume, verified), not inside the module role (which lacks the grant). In a page
  snapshot the switch and the read use the unmemoised client (`unmemoised`), and a failed read is not masked (review 1).
- Company wall is also structural (a link's key carries the company); the PG test forges past it. Time totals skip the
  gateway's dependent read (SQL decides per record); a narrowed reader still withholds. `maximumLines` pinned on a time
  roll-up only. No `approvedOnly`/void option beyond `state <> 'void'` (A8). G16-S2 merges after this lane (am. 9).
- Base has two `0138` migrations (am. 8): ours takes 0140; renumbering is the integrator's. One slice. Cost out (am. 6).

## Controls (`test/evidence/TIME-TOTALS-1.expected-red.json`, 12 entries, → claims)
- `time-totals-company-predicate` (C-F4a) → 2, 5; `time-totals-rollup-company-wall` (C-F4a roll-up) → 5;
  `time-totals-open-entries` (C-F4b) → 2; `time-totals-permission` (C-F4c) → 4, 5;
  `time-totals-round-once-entries`, `time-totals-round-once-rollup` (C-F4d) → 3; `time-totals-withheld-whole`
  (C-F4e, returned-count clause only, killed via the C-F4c case) → 5; `time-totals-empty-rollup-permission` → 5;
  `time-totals-self-link-sql`, `-self-link-runtime` (confirm 1) → 3, 5; `-page-call-site` → 8; `-older-reader` → 7.

## Gates (fix round 2, local sandbox, code head `cdd94dd2`; round 1 at `56940b3f` passed the same set)
- typecheck, eslint (changed files), `prettier --check .` green. `test:unit` 1551: 1550 pass (11 min 49 s); 1 red,
  "import controls each identify one live production target", only from the record edited mid-run (TREE_NOT_FROZEN),
  5/5 re-run clean. `rental-customize-discovery` 52/52, isolated-worker compile 24.7 s (unchanged 90 s limit).
- PostgreSQL `time-totals.test.ts` 9/9 in 92.5 s (estimate 150 s unchanged). Expected-red replay 12/12 red for the
  stated reason and restored (33 min). Both ran on local-only `0db73f17`, which is pushed `cdd94dd2` plus only
  `renumber-migrations.mjs --base f7375bdf` (open_item 0138→0140, ours 0140→0141; never pushed): the pushed tree
  carries the base's two `0138` files, which the loader refuses (finding 6, renumbered at integration).
- Schema snapshot: the function's 4 lines, generated locally (its `attest_booking_approval` overload swap not taken);
  fresh-tenant snapshot unchanged; `regen-shared.mjs` `CLASSIFIED` 693→694. Lineage untouched. Full CI: not run.

## Reviews: 1 FIX (page snapshot + PG case, gates, control split, cell/floor tests, empty Hidden, merged `672fc27d`);
2 (confirm ruling 1, 5, 7): self-link excluded (SQL + runtime), page call site, older reader, each a test and control.

## Owed notes: P10 owes the control "an approved entry still counts in the hours total" (am. 3); TIME-COST-1's read:
hours beside cost on a one-worker record reveals the pay rate (am. 6); TIME-CLOCK slice 2's footer reuses the function (am. 7).

## Test it yourself
- Customize: Phase linked to Project, Time entries on Phase; *Add a total* → "Time clocked on this Phase"; ask "Project
  actual hours = sum of the phases' actual hours". Clock 3 x 20 min: Phase `1.00 · Open clocks are not counted.`,
  Project `1.00`; an open clock changes nothing; without "See Phase time": `Hidden` on both.

## Filed: MFG block 10 = "hours total (TIME-TOTALS-1); labour cost (TIME-COST-1 then P11)"; D04 flips after the train.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "TIME-TOTALS-1",
  "base": "56c3781fdcf509690991ffe9999d4b7014b67265",
  "head": "cdd94dd2539714855790451ef786158a8725f324",
  "changedPaths": ["apps/web/src/customize-screen.ts", "apps/web/src/surface-composition.ts", "db/migrations/0140_time_seconds_for_records.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/formula-validation-bindings.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/line-totals-schema.ts", "packages/canonical-model/src/line-totals.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/time-totals.ts", "packages/compiler/src/compiler.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/derived-value.ts", "packages/customization/src/derived-value.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/runtime/src/semantic-query-gateway.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/TIME-TOTALS-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/helpers/time-totals-fixture.ts", "test/postgres/time-totals.test.ts", "test/unit/fab-project-discovery.test.ts", "test/unit/time-totals.test.ts"],
  "symbols": [{"path": "packages/canonical-model/src/time-totals.ts", "name": "timeTotalRead"}, {"path": "packages/canonical-model/src/time-totals.ts", "name": "TIME_TOTAL_QUERY_READER"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "resolveTimeTotals"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "unmemoised"}, {"path": "apps/web/src/surface-composition.ts", "name": "clockedTotalCells"}]
}
```
