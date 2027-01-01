# PARTS-2 STATEMENT describes what belongs to a part

Status: READY FOR JOIN
CI tier: pull request
- A kite shop can describe a field that needs both Mending and Lending. Having Mending in the first company and Lending in the second leaves the field out of both. A field that accepts either is available in each.
- A record can still show the actions that finish existing work when a part is ending. The registered list decides which actions qualify. A draft cannot make an ordinary action a finish.
- Nothing opens for customers. No real part is registered with a company or item scope. There are no new permissions, logins, tables or migrations. The existing rules for money, stock and tax are unchanged.

## How it works
- `EnginePart` adds the source of open work, a question and answer for one item, and the conditions that depend on this part. A field or link shared by two parts names its partner and whether both are needed. Both registrations must agree on the field, its value and that rule.
- The register refuses an unknown width, an unguarded action, an invalid or repeated finish, an open source without a finish, an invalid item answer or duplicate condition. Existing restrictions on actions reached another way stay in force. An operation belongs to a part only when the registration identifies it as its own.
- `partAwayOf` writes the release entry that the existing `part_go_live` reads. The compiler compares it with the registration, including its pages, queries, open source, fields, choices, conditions, acts, finishes and item answer. A shared field read by another box or an engine without a company check cannot be company-specific.
- Ordinary designs keep the same bytes. A scoped field stays in the release and never appears in the list of fields absent everywhere. An outside program cannot set it independently. The compiler accounts for the field when judging whether a change can be undone.
- The release reader loads the two-part rules and the box names in one SQL statement using existing functions. It passes paired IDs only. A record read, mixed-company selection or total needs both parts in the same company for an “and” field. Unspecified sharing retains the earlier “or” rule.

## Integration and limits
- `0292fc778d` adds only the accepted PARTS-2 record to `f515024317`. Merge `87165794f9` brought in first slice `f65a484314` and regenerated both matrices. The executable claim starts at that merge. Keep provisional operation reader 424 after 423 and renumber against the final base. It applies only to designs using the extension.
- Individual choices require a design-wide part until the stored contract can guard each option. An “or” pair must use the same scope. BEGIN-END owns the company choice, review and activation, including stale approvals. Future actions and readers must meet the same registration checks before any real part can use them.
- Local checks passed nine registration and door tests, eight read tests, four compiler and declaration checks, and a separate rerun with both partner IDs stripped. The no-part test compared release roots byte for byte. Formatting, lint, regeneration and 10,472 live targets in 887 manifests passed.
- Independent read accepted `7f6ad174a0` from `87165794f9`. At `0da76badca`, run 53121953931 passed registration and read tests, unit distribution, compiler and PostgreSQL. The test type check found that the callback lost a verified array type in the older mixed-company probe. Commit `f8ae4a4246` retains its checked array.
- In 53121958353 five controls passed. The writer break survived because an ordinary write also checks whether another action needs the field. The new draft case reaches the independent guard. It passed normally and refused the deliberate break locally.
- On `7f6ad174a0`, 53122980257 passed the build, type checks, `module-runtime` and `parts-away`. Run 53122984521 killed the revised `part-statement-writer` break for the expected reason.
- No full browser, timing, restore or entire-suite run here. To reproduce, run `test/architecture/part-doors.test.ts`, `test/unit/parts-away.test.ts`, `test/unit/part-reads.test.ts` and `test/postgres/part-reads.test.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PARTS-2-STATEMENT", "base": "87165794f9e8076909fdae48576918464dcf6803", "head": "7f6ad174a06ad2dc7f1431494097e150533ef291",
 "changedPaths": [
  "packages/canonical-model/src/app-alone.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/engine-parts.ts", "packages/canonical-model/src/part-statement.ts", "packages/canonical-model/src/parts-away-schema.ts",
  "packages/canonical-model/src/parts-away.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/reversibility.ts", "packages/postgres-provider/src/part-read-states.ts", "packages/runtime/src/part-reads.ts",
  "test/architecture/part-doors.test.ts", "test/evidence/PARTS-2-READS.expected-red.json", "test/evidence/PARTS-2-STATEMENT.expected-red.json", "test/helpers/unit-part-seconds.json", "test/postgres/module-runtime.test.ts",
  "test/postgres/part-reads.test.ts", "test/unit/part-reads.test.ts", "test/unit/parts-away.test.ts"
 ],
 "symbols": [
  {"path": "packages/canonical-model/src/part-statement.ts", "name": "statementOf"},
  {"path": "packages/canonical-model/src/part-statement.ts", "name": "statementProblem"},
  {"path": "packages/canonical-model/src/parts-away.ts", "name": "companyBoxIds"},
  {"path": "packages/canonical-model/src/engine-parts.ts", "name": "registerEnginePart"},
  {"path": "packages/runtime/src/part-reads.ts", "name": "companiesWith"}
 ]
}
```
