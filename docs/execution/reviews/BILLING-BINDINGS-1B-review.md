VERDICT: MERGE — part 1 (S22) admits only a pure NOT NULL relaxation; no production-blocking defect found. Six non-blocking follow-ups below (2 production-latent, 4 nits). Part 2 STOP is correct. One lens is only partly verified: readers of a null Name (see NOT FULLY VERIFIED).

Reviewed: origin/packet/BILLING-BINDINGS-1B 7c6a671cd against origin/main 79fdcdac3, read from git archive (no checkout).
Method: static read only. No tests were run locally (no pnpm). The three CI runs in the record were checked with gh: 47690956109, 47690958635 and 47690960925 are all completed/success on ff57a6df1, the last code commit. Everything else below is from the code.

WHAT I CHECKED AND FOUND SOUND

(1) Pure relaxation only. packages/compiler/src/storage.ts:2912-2926 and 2935-2958.
- The column half requires previous NOT NULL, candidate nullable, neither side requiredAfterTightening, contract required true -> false, and every other lowered property byte-equal after widening: postgresqlType, collation, defaultSemantics, defaultValue, searchMapping, physicalName, the whole fieldContract (bounds, enum option ids, kind, normalization).
- The fingerprint half recomputes the candidate source field as required and compares with the stored fingerprint, which covers fieldType wholesale (length, precision, enum option records and labels), businessKey, collation, default, searchable.
- Business key is refused by name. Dropping the key while relaxing changes the fingerprint, so that is refused too.
- Enum-domain CHECK, dateTime capture CHECK, indexes, unique keys and the folded generated column do not depend on requiredness (storage.ts:535-556, 832-860, 1015-1075; the folded column is always expected nullable, materializer 4337-4358). So no other physical object moves with the relaxation.
- Relax + enum widening, relax + relabel, relax + search-add in one transition are all refused (each exception needs the rest equal). Fail closed.
- A previous column without fieldContract (legacy root), or one created with deferred tightening (already nullable), is refused. Fail closed.
- No fingerprint bypass: validatePhysicalMappingRecords and the check-constraint definition fence are untouched.

(2) Existing rows. The only DDL is ALTER COLUMN ... DROP NOT NULL (materializer 1524-1544). No rewrite, no default change (default must be equal), no backfill element. Stored values cannot change.

(3) Mixed roots. mergeColumns (materializer 5694-5698) keeps the optional member in both orders and for any number of roots as long as the roots differ only by the relaxation. A scope still on the required root keeps refusing blank values itself: the runtime enforces required from its own pinned contract (module-runtime-interpreter.ts:5642, 12441), not from NOT NULL. This is the ADR-0061 position, now for fields.

(4, partly) The new field branch sits in front of the relation path and is chosen by element.fieldId !== null (materializer 1524). The planner writes null explicitly for relation elements (storage.ts:2745-2753) and the type is string | null (protocol.ts:387), so relation elements still reach the relation path.

NOT FULLY VERIFIED

(5) Readers of a null Name and Line number.
- What this packet changes for readers is small: an invoice type bound in its creating change (1a) already has optional Name and Line number and Generate already drafts unnamed invoices with unnumbered lines. This packet lets a type that was live as required reach the same state. Existing rows keep their values.
- Line number, checked: no unique key on it (line-table.ts:130-135), so nulls cannot collide. The document editor numbers the lines it writes itself (module-runtime-interpreter.ts:2073, 2166). The move-approval reader returns early on a null line number (move-approval-service.ts:197-198). The line list sorts by it ascending (line-table.ts:325); in PostgreSQL nulls sort last, so drafted lines list after numbered ones. The readers that parse a line number without a null guard (fulfillment-read-model.ts:351-354, inventory posting) read platform sales and inventory line fields, not a Customize invoice.
- Name, not checked: I did not trace the document, PDF, posting, statement and report paths that show a record's first field as its title (about 60 references to title/name/label field roles across 24 files). Nothing I read crashes on a null, but I cannot rule it out. This is the same exposure 1a already shipped, so it does not block this packet; it should be covered by the owed PostgreSQL journey of S22 (bind onto a live invoice, Generate, open the draft, print it, post it).

FOLLOW-UPS (none blocks the merge)

1. PRODUCTION-LATENT. packages/postgres-provider/src/module-storage-materializer.ts:5694-5717. The merge tolerance does not compose with the two older tolerances.
   Scenario: scope X stays on release 1 (Name required). Scope Y, sharing the table, activates release 2 (relax), then release 3 that makes the same field searchable or adds an option to it. Live roots are now {1, 3}. relaxesColumnRequiredness is false both ways (searchMapping / option ids differ), enumColumnTransition is undefined (nullable differs), the search tolerance fails on contractsMatch (required differs), so mergeExpectedTables throws LIVE_SET_SHAPE_CONFLICT. Every prepare for every scope on that table then fails until X moves forward. If release 2 is still live the result depends on root order.
   The same class already exists on main for enum-widen followed by search-add, so this is not a regression, and the base refused the relaxation entirely. It needs two scopes on one custom table with different lineages, so it is unlikely pre-tenant. Fix later by normalising requiredness before the enum and search comparisons, with a three-root test.

2. PRODUCTION-LATENT, already half-recorded. composed-application-runtime.ts:937-944 runs materializer.prepare (the DROP NOT NULL). The preparation row that makes the target a live root is inserted later, inside approveModuleRelease (insertReleasePreparation, composed-application-runtime.ts:2677-2766; live roots are the active pointer plus open preparations, 0033_definer_search_paths.sql:376-449). If admission or approval fails in between (ensureReleaseAdmitted at 946-954 can throw), the column is nullable while every live root says required. The catalog check compares nullable exactly in both directions (materializer 3285-3301), so the next prepare by any scope on that table reports a managed-column mismatch until the same relaxation is prepared again and activated. Read from the code, not run. The record's Decisions line covers the window but not the failed-activation residue. ADR-0061 accepts the same residue for relations; this packet makes it reachable from an owner's Customize action. Worth one PostgreSQL case (prepare, fail, prepare something else) before the first tenant.

3. RECORD GAP (point 4 of the brief). The record presents the change as S22 only. The planner change is general: any required non-key field of any type on any released entity now relaxes. One other Customize member already makes that move: declareOpenItemApplication sets every field but the amount to optional (packages/customization/src/open-item-role.ts:443-449). Run on a record type from an earlier change, the storage planner no longer stops it and would drop NOT NULL on all of those fields at once; I did not check whether another compile stage refuses it first. Storage-safe by the same rule, but unclaimed and untested. Hand-written modules get it too. The reach is narrower than "any optional field": only a presence-only flip is admitted. A field that also moves defaultSemantics from none to nullable, which is what field-definition.ts:59 writes for a field created optional, is still refused. Add one test and one sentence in the record.

4. NIT, stale text now false. packages/compiler/src/storage.ts:3880-3883 and docs/decisions/ADR-0061 lines 109-110 say requiredness of a field-origin relation column "must move through the column path, which refuses it today". The column path no longer refuses. For pinned inventory reference fields the relation's nullable comes from the pinned rule (storage.ts:1486-1488), not from field presence, so a relaxed field would leave a relation that still says required over a nullable column. I believe the conformance pins stop such a field changing presence, but I did not verify that and no test in this packet does. Correct the two comments and add a refusal test or an explicit exclusion.

5. NIT, controls weaker than claim 2 reads.
   a. test/compiler/g2-module-storage.test.ts:1749 (length, collation, search, default) accepts any COMPILER_STORAGE_ code, and all four cases are already caught by the fingerprint half. Deleting the column half (the call at storage.ts:2919) turns nothing red at the planner. Its only unique content (requiredAfterTightening, the type override, the contract) has no control. In the merge, where it is the sole authority, only the positive direction is tested; there is no "required vs optional plus one more difference still conflicts" case.
   b. The materializer guard NON_WIDENING_RELAX_NOT_NULL for fields (materializer 1536-1538) is never exercised.
   c. test/compiler/g2-module-storage.test.ts:1836 (re-tightening) lowers the candidate without a previous target, so it skips the real path where the candidate comes out nullable with requiredAfterTightening (storage.ts:806-810). By reading it is still refused (presence is required, fingerprints differ), but the test does not prove it.
   d. test/postgres/module-storage-transition.test.ts:5529 verifies tenant A only. Verification merges every scope's roots so the result is the same, but the claim is about B.

6. NIT. billing-binding.ts:465-471 relaxes the document's first field by order, not a field called Name. If the owner made that field unique, S22 onto a live invoice still fails with the raw COMPILER_STORAGE_RETYPE_UNSUPPORTED. The 1a record owed a plain message for this refusal; the gaps table dropped that debt when it flipped S22 to yes. Keep it in Owed.

RECORD CLAIMS
- Claims 1, 3, 4: consistent with the code.
- Claim 2: true in effect. "Two checks must both pass" is accurate; "each with a test" is true for the outcome, but see 5a: the tests do not separate the two checks.
- Decisions, "between prepare and activation verifyLiveCatalog reports drift for a tenant on the required root": consistent with the production order (prepare before approval). Note verifyLiveCatalog has no caller outside tests; the catalog check that actually bites is the one inside another scope's prepare (item 2).
- "No migration": correct, relaxNotNull is already in the element CHECK (migration 0022) and that CHECK does not constrain field_id.
- Nothing in the record is false; items 3 and 6 are omissions.
