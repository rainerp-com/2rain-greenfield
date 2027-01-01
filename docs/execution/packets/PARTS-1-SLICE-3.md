# PARTS-1 slice 3 lets a company put a part away and add it again

Status: READY FOR JOIN
CI tier: pull request
- When every candle is kept in pieces, putting Units away keeps the stored units. Customize shows the proposed value for future candles. Slice 2 applies that value when a candle is made. If one candle is kept in kg, even in the archive, Units stays.
- The last button takes the part’s fields and answers with it. Restoring the first button brings them back, including positions on a form rearranged meanwhile. Customize names any remaining dependency. If two parts share a check, bring them back in one change set.
- The same engine part, fields, choices, copy links, forms and change sets work on any record type. Tests register invented parts. No shipping part adds fields here. Both the application and database keep putting such a part away and bringing it back closed in staff sign-in.

## Who sees the answer
- A proposed common value or a held choice needs current access to every record of that type in every company. That includes each source connected by an earlier change in the same set. Reviewing an existing proposal checks again, before showing the signed value. A restricted reader gets no count or record name.
- A matching read permission is required even outside staff sign-in. Record IDs shared between companies are left unnamed. An empty common value cannot mask a required field or a database default. The default answer cannot be put away.
- Activation and rollback check again after taking the live pointer. Refusals leave counts, values and record names out. A later write or a count timeout stops the switch.
- Archived checks are omitted only if every change came from release verification and no person was involved. Any human change makes the record count.
- Migration `0512_part_boxes_held.sql` grants execute on the new internal count function to the existing `north_star_runtime` and `north_star_activation_verifier` logins. It returns counts and up to three IDs per question. No new logins or application permissions. The migration extends `staff_member_closed_part` for both directions.

## Review and evidence
- Independent source review accepted `de52bc5ef7` after the permission, grouping, default and switch repairs. This range starts from the accepted first slice at `f65a484314` on batch 307.
- At `2f92b7cd6b` the 13 put-away units passed locally. Run 53117267070 passed `customization-upgrade`, `upgrade-not-locked-out`, `staff-trip-buttons`, `staff-menu` and `staff-upgrade-settles`.
- Local checks passed for the new default and copy-source cases, seven unit distribution tests, lint and formatting on the repairs. The manifest found all 10,422 targets in 881 files at `de52bc5ef7`.
- On the same code, 53119964799 passed the full build, both type checks and the unit and PostgreSQL put-away suites. Run 53119968429 passed all eleven deliberate breaks. Independent reader read_billing also accepted the record at `78f8962b14`.
- Schema replay, browser and whole suites remain for integration. The earlier local release activation check lacked Docker pause. A previous builder reported an accidental temporary npm download from trying to run tsc without dependencies. It was removed and no dependency changed.

## Integration and limits
- Renumber 0512 alongside WALL. Keep both checks in release activation and customization when joining CHANGE-JOIN-1. Keep the common field schema and timings from both slices. A saved list saved again while its column is away loses that column. Only forms keep hidden positions.
- To reproduce, run `test/unit/part-put-away.test.ts` and `test/postgres/part-put-away.test.ts`. Use a single unit on every record, make the proposal, then change one archived record before activation.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PARTS-1-SLICE-3", "base": "f65a4843146d1f02c9ddca7b329c1bba4db25ff7", "head": "78f8962b141ef4ceaf97ee4e5245475eaba4deb3",
 "changedPaths": [
  ".github/workflows/ci.yml", "db/migrations/0512_part_boxes_held.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/engine-parts.ts",
  "packages/canonical-model/src/layout.ts", "packages/canonical-model/src/parts-away-schema.ts", "packages/canonical-model/src/parts-away.ts", "packages/customization/src/apply/declare-engine-part.ts", "packages/customization/src/change-kinds/declare-engine-part.ts",
  "packages/customization/src/engine-part-plan.ts", "packages/customization/src/layout-revision.ts", "packages/customization/src/part-away-words.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/customization-service.ts",
  "packages/postgres-provider/src/part-away-count.ts", "packages/postgres-provider/src/release-activation-service.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts",
  "test/architecture/record-names.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/PARTS-1-SLICE-3.expected-red.json", "test/helpers/reachability-producers.ts", "test/helpers/staff-kind-fields.json",
  "test/helpers/unit-part-seconds.json", "test/postgres/part-put-away.test.ts", "test/unit/part-put-away.test.ts", "test/unit/parts-away-places.test.ts", "test/unit/parts-away-read.test.ts",
  "test/unit/staff-review-kinds.test.ts"
 ],
 "symbols": [
  {"path": "packages/postgres-provider/src/part-away-count.ts", "name": "partReadProblem"},
  {"path": "packages/postgres-provider/src/part-away-count.ts", "name": "assertPartsAwayHold"},
  {"path": "packages/customization/src/part-away-words.ts", "name": "partAwaySentences"},
  {"path": "packages/customization/src/engine-part-plan.ts", "name": "enginePartPlan"}
 ]
}
```
