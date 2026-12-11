VERDICT: FIX

Review of origin/packet/ME-2a @ 1324faf0a (base origin/packet/TRAIN-3 5ea65f0f). Read-only.
(The brief says MERGE/FIX, the launcher says GO/FIX. FIX is the same word in both.)

FINDINGS

1. Claim 4 is not true for several surfaces: the map names controls that do not prove a company boundary.
   test/architecture/company-access-walk.test.ts:51-57, 58-61, 99-102, 139, 159, 181, 184, 191-197.
   - `aggregate` (invokeAggregate, query type `aggregate`) -> two G13 controls. Both kill a test about a RULE
     reading a total during a WRITE ("a grant in another company read the order's total"). Neither runs
     invokeAggregate. Amendment 7 names "count" as a surface; the walk has no count/aggregate case.
   - `rollup` -> ROLLUPS-S1:rollups-inner-list-authorized. Its claim is a permission ("withheld unless the reader
     may list the inner total's lines"), not a company.
   - `workflowReads` (and runtime member `recordApprovals`) -> WORKFLOW-1:workflow-approval-company, a decide
     (write) control: "a company-scoped approver cannot decide a shared plan". No read is proved.
   - `previewEligibility` -> recordRead. That control mutates a SQL predicate; eligibility runs no SQL, so it
     cannot red the eligibility test (the manifest lists no such kill). It belongs under `policyScope`.
   - `erp_plan`, `erp_verify` and five read models (commercial, fulfillment, inventory-count,
     inventory-valuation, receiving) -> recordRead, but the walk calls none of them.
   I listed every entry of the three manifests: none of the 21 G13, 6 ROLLUPS-S1 or 6 WORKFLOW-1 controls is a
   company control for an aggregate query read, a rollup read or a workflow read. So a remap inside those
   manifests is not available; new cases or other packets' controls are needed.
   Failing example: remove the company predicate from the aggregate lowering only. The structural test still
   passes and no ME-2a test reds, while the map says aggregate is proved.
   Cause: the test checks only that the named control kills some test in the named file, not what that test is.
   Fix: add walk cases with their own kills for an aggregate read (inventory_movement_on_hand is the released
   one), a rollup read across companies, a workflow read, erp_plan/erp_verify and one read model; move
   previewEligibility to policyScope. Or map each to a control whose claim is that surface's company boundary.
   Then word claim 4 as what is proved.

2. The migration's comment states a proof that does not exist.
   db/migrations/0145_company_may.sql:8-13 says the walk "proves this predicate equal to each of" eight
   definers: ledger_may, ledger_may_read, tax_granted, document_granted, booking_company_visible,
   address_company_access, card_may_operate, record_import_in_scope.
   test/postgres/company-access-walk.test.ts:142-146 compares the first four only. The record (claim 1) also
   says four, so the record and the migration disagree.
   Harm: a later lane trusts the comment, turns booking_company_visible or card_may_operate into a one-line
   wrapper "without a behaviour change", and nobody has checked they are equal.
   Fix before landing: applied migrations are checksummed (packages/postgres-provider/src/migrations.ts:316), so
   the text cannot be corrected later. Cut the comment to the four compared, or add the other four to the
   equivalence test with a control.

3. Guard-by-name note (not a confirmed defect): the report path still decides an unscoped source list with a
   company operand, the pattern claim 3 removes from `invoke`.
   packages/runtime/src/semantic-query-gateway.ts:782-787 builds `{legalEntityId: company}` for the report's
   source list even when it declares no scope, and :859-873 decides it with the general policy kind, not the
   company-list kind. A tenant-scoped report source gets no company predicate
   (packages/postgres-provider/src/grouped-report.ts:137-138; tenant sources are allowed,
   packages/canonical-model/src/declared-report.ts:172). The link targets on the same path are handled
   correctly (:897-912). authorizeOpenItemDetail is fine (:996 uses the company-list kind).
   Example if reachable: a grouped report whose source is the company master's list; pa (A only) opens it with
   company A and gets a row for every company. That is the harm claim 3 names.
   Why it is not reachable today: the first-party company list surface has no `list` declaration, so
   declared-report.ts:155 offers no report source for it (checked in app.authored.json; the company fields are
   all `reportable`, so this one missing declaration is the only thing in the way). I did not establish whether
   Customize can add that declaration.
   Fix: decide the source list with the company-list kind when isCompanyListQuery(list) and keep only the
   permitted companies, or refuse the company master as a report source by name at compile. Add the test and a
   control. If ruled out of scope, put it in the record's "Filed" list; it is not there now.

4. Amendment 1 is not met, and claim 5 is supported by four PostgreSQL files.
   docs/execution/packets/ME-2a.md:13, 29, 35.
   - Amendment 1 asks for the packet's own "single-company unchanged" control with a red. The record says
     "claim 5 rides the unchanged suites". There is no control.
   - It asks for before/after discovery timings for steps 48/49/50. The record says "unaffected", unmeasured.
   - Claim 5 says all PostgreSQL suites that pass a company operand still pass. Four PostgreSQL files were run
     locally; full CI is pending.
   - The operand case runs as pa only (test/postgres/company-access-walk-records.test.ts:331-362). Nothing
     pins what an all-companies principal gets on the changed path. Example the code now refuses for pall,
     which it answered before: `legal_entity_get {recordId: B, legalEntityId: A}`
     (semantic-query-gateway.ts:1355-1359; the exception needs operand = record id). No product caller sends
     it, but no test says so.
   Fix: add pall cases to the operand test (no operand, and the anchor form `{recordId: A, legalEntityId: A}`,
   both answering as before) with a control that reds if the refusal catches them; give the timings or say
   they were not measured. Do not land before full CI.

5. Four walk hits are filed, not fixed. Amendment 7 says every hit is fixed with a red.
   docs/execution/packets/ME-2a.md:43-48.
   - staff_review_choices (0092) applies LIMIT 64 before the per-company filter: a reader in A sees fewer rows
     when B is busy. Invariant 1 forbids a count signal by name.
   - time_my_open_entries (db/migrations/0133_*.sql:372-388) checks no membership: after a person's membership
     in B is revoked it still returns their open B entries with record id and company id.
   - time_entries_for_record / work_log_for_record trust a permission id passed by the caller.
   - staff_record_link_state checks no permission.
   Deferring may be right (they are other lanes' definers, and amendment 6 says not to touch those), but that
   is the orchestrator's ruling, not the lane's. Fix: record the ruling and the packet that owns each.

6. The walk covers one family and one of the interpreter's two company predicates.
   - Amendment 7 and O1 ask for every entity-owned family and one company-owned tenant type. The walk reads
     sales_order only (test/architecture/company-access-walk.test.ts:359-361 states the reasoning). No type
     added by Customize is covered, and the declares-a-scope check reads apps/web/release/app.authored.json only.
   - The control mutates the row predicate (packages/postgres-provider/src/module-runtime-interpreter.ts:13905).
     The join predicate (:13925; labels, rollup lines, figures, linked rows; 13 call sites) has no ME-2a
     control, and the walk reads no joined value.
   Failing example (by reading, not run): `OR true` on line 13925 leaves all 8 record-walk tests green.
   Fix: add one case that reads a joined company-owned value across companies with a control on :13925, and
   one company-owned custom type; or state both limits in claim 2.

7. Small gaps in the new check's own proof.
   - unscopedCompanyOperandAdmitted (packages/runtime/src/semantic-query-gateway.ts:139-180) has no unit test.
     The PostgreSQL case covers a top-level operand and one nested object. Not covered: an operand inside an
     array, the `*_legal_entity_scope` and `legal_entity_id` key forms, two operands, and the exception's
     case-insensitive match. Removing the `queryType === 'get'` or source-entity condition from the exception
     reds nothing.
   - Revoked role and revoked grant have oracle cases but no control (test/evidence/ME-2a.expected-red.json has
     one for the revoked membership only).
   - The refusal is thrown at :1355, before the per-query policy decision at :1366. A principal with no
     permission on the query now gets "malformed" instead of "denied" and no denial is recorded. No company
     data leaks; the audit trail changes.
   Fix: a unit test table for the function; one more control; a line in the record or move the check below
   the decision.

For the orchestrator (not a finding against this packet): with no operand, current policy needs an
all-companies membership (packages/postgres-provider/src/current-policy.ts:355-360), and the web sends no
operand on unscoped queries (apps/web/src/surface-runtime.ts:3909-3923). So a member scoped to one company
cannot open customers, items or locations through `invoke`. That was already so before this packet; the fix
closes the one server-side way around it. Design note 3.1 says shared masters are visible to every company.
ME-2b needs a ruled way to grant that.

CHECKED
- Read: AGENTS.md, the record, design note 3.1/5/7/8, the design read (amendments 1, 6, 7) and the orchestrator
  ruling, the whole diff, and the policy, gateway and interpreter code the claims rest on.
- Ran on a clean copy of 1324faf0a with node directly: test/architecture/company-access-walk.test.ts, 4/4 pass.
- Each of the 4 control `original` strings matches exactly once; each `expected` message exists in the tests.
- The tip commit adds only the record on top of the claimed head b6f75036.
- Claim 3's hole and its fix on `invoke` are confirmed by reading; the gateway's key walk matches the policy's.
- company_may is a byte copy of ledger_may (db/migrations/0074_*.sql:385-395); nothing is re-created.
- Writes are not open to the same trick: updates are decided with the record's stored company
  (packages/runtime/src/semantic-operation-gateway.ts:1803-1816).
- Not run: both PostgreSQL files and the expected-red runner. Their results are the record's word.
- Money arithmetic: nothing in the diff computes money or moves stock.
- Full CI is pending; under AGENTS.md a pending tier cannot be queued.
- Scratch note: the session scratchpad directory `tree` is shared and was overwritten by other reviews while I
  worked. Every line cite and scan above was re-checked on a private copy (scratchpad/me2a-review-1324faf0).
  I left node_modules symlinks in the shared `tree`; nobody should run pnpm there.

FOR THE OWNER
The one real hole found is closed: staff allowed in company A can no longer read company B's own record by
naming company A in the request. I found no other confirmed defect in the product code.
It should not merge yet because it claims more proof than it has: the "every screen is checked" list points at
tests of something else for totals, roll-ups and approvals, a note in the database change claims eight checks
where four exist, and four smaller leaks were written down rather than fixed or ruled on.

## Orchestrator ruling (2026-12-11)
FIX: all seven findings adopted (Critical: permissions). (1) Narrow claim 4 to what the controls prove, or add controls that prove a company boundary for each named read. (2) Fix migration 0141's comment before landing. (3) Guard the report path by name. (4) Amendment 1 stands: single-company-unchanged control, discovery timings, the all-companies case. (5) Amendment 7 ruling: the four walk hits are fixed in this packet, each with a test and control; any one that is not a company-boundary defect and needs more than half a day moves to a named follow-up packet ME-2b with a tracking line in the record. (6) Control for the join predicate; one custom company-owned type tested. (7) Unit test and controls for the gateway check; the refusal goes through the policy decision so every denial is recorded. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15). The fix lane runs every control and records that each reds.
