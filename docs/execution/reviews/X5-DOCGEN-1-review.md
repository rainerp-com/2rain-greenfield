VERDICT: FIX (3 production defects that block, 3 production-minor, 4 control gaps, nits). Not a STOP: no money moves, company and grants hold.

Read-only review of origin/packet/X5-DOCGEN-1 at tip 9716e985c (code f85ab4c67, main 5cae85a40 merged in), from a git archive in
/tmp/claude-1000/mythos-work/x5-1 against an archive of origin/main. Nothing was run: no pnpm, no tests, no checkout. CI
results are taken from the packet record, not re-run. Paths below are repo-relative on the packet tip.
Read in full or diffed: the design note, the packet record, docgen-capability-executor.ts, the interpreter, gateway,
serving-gateways, executor-factory, schemas, normalize, reader-rungs, compiler, projections, ai-draft-kinds diffs, both
document-generation files in canonical-model, both in customization, the PostgreSQL test, both evidence files, the
manifest. NOT read: customization-service.ts, erp-capabilities.ts, apply/shared.ts, upgrade-replay.ts,
upgrade-diagnostics.ts, customize-screen.ts, docgen-fixture.ts, docgen-customize.test.ts, the two design reviews beyond
their N1/W headings. patch.ts, apply.ts and render.ts were read only around the new member.

=====================================================================================================================
PRODUCTION DEFECTS
=====================================================================================================================

P1. The generation lock can freeze the whole runtime pool (pool exhaustion).  [production, blocks]
    packages/postgres-provider/src/docgen-capability-executor.ts:264-270 (lock connection), :270 and :412 (further connections)
    packages/postgres-provider/src/composed-application-runtime.ts:375 (runtimePool max 6), :2931 (no connectionTimeoutMillis)
    packages/postgres-provider/src/serving-gateways.ts:312 (ctx.pool is runtimePool)
    The press checks out one pooled connection for pg_advisory_lock and keeps it while it takes more connections from
    the SAME pool (the read transaction, then the create). The pool holds 6, pool.connect() waits for ever, and the lock
    statement sets no lock_timeout or statement_timeout.
    Scenario A (one button): six presses of Raise on INS-9 arrive together (different request keys: six people, or one
      person clicking). One holds the lock; five sit inside pg_advisory_lock, each on a pooled connection. 1 + 5 = 6: the
      holder's read transaction (:270) waits for a seventh connection that never comes, the five wait for the holder.
      Every other request in that API process now waits too, until restart.
    Scenario B (different records): six presses on six different inspections each take a lock connection, then all six
      wait for a work connection. Same freeze.
    Scenario B is certain from the code (the waiters are in pool.connect, which has no timeout). Scenario A holds unless
    the server gives the runtime role a statement or lock timeout; no migration sets one (db/migrations has ALTER ROLE ...
    SET only for logging on two other roles), and I did not see the server's own defaults.
    The interpreter already names this hazard and avoids it ("never holds one connection while waiting for a second",
    module-runtime-interpreter.ts:2470-2471). Fix direction: take the key as pg_advisory_xact_lock inside the create's own
    transaction (and do the "already raised" read there), so a press never holds two connections; at the least a lock
    timeout and a connect timeout, refusing "try again".

P2. Links mapped on lines are accepted and silently not copied.  [production, blocks]
    packages/postgres-provider/src/docgen-capability-executor.ts:384  (`if (raw === null || isRelation(to)) return;`)
    packages/postgres-provider/src/module-runtime-interpreter.ts:475-480 (RaisedCreateLines.rows carries values only),
      :2114-2116 (a raised line's relations are the parent link only)
    packages/canonical-model/src/document-generation.ts:177-179 (a link-to-link pair is accepted for lines as for headers),
      :194-200 (a mapped required link counts as filled)
    The executor reads the source line's link column (:322-326) and then drops it. Header links are copied (:366); line
    links are not. Reachable today: Customize builds links on a new line table (apply/link.ts:73,
    apply/line-table.ts:291-302). The preview names no line cells at all (render.ts:1744-1746), so the owner cannot see
    the loss there either.
    Scenario: Findings has a link Part -> Parts catalogue; Repair order lines has the same link. The owner maps it; apply
    and the compiler accept it. Every raised repair line arrives with Part empty, with no refusal and no word in the
    press result. If the target link is required, apply still accepts (it counts as mapped) and every press then refuses
    at the line create, so the button can never work.
    Fix: carry line relations through RaisedCreateLines into insertCreatedLines' `relations`, or refuse a link in
    `lines.map` at apply by name until that is built. Add a test and a control either way.

P3. A quantity may be mapped into a quantity of another unit.  [production, blocks]
    packages/canonical-model/src/document-generation.ts:114-118
    Exact decimals and quantities share one branch that compares scale only. quantityFieldType carries `baseUnit`
    (packages/canonical-model/src/schemas.ts:506-515; Customize sets it per field, apply/field-definition.ts:146-150). Money
    compares its currency (:119-123); quantity does not compare its unit.
    Scenario: Findings "Hours" (unit hour) mapped into Repair order lines "Minutes" (unit minute), or "Qty" in each.
    Apply and the compiler accept it. At the press, either 1.5 is written as 1.5 of the other unit and multiplied by Rate
    into a derived Amount, or, if the target line's create demands an entered value with a unit code (its quantityEntries
    contract, interpreter :12387-12392), every press refuses. I did not trace which; no test copies a quantity. The
    authoring gap is certain either way.
    Fix: refuse when a.baseUnit.targetId !== b.baseUnit.targetId (one sentence), with a D11 refusal row and control, and
    add one PostgreSQL case that copies a quantity.

P4. "Once" is not kept if the lock session is lost, and nothing else backs it.  [production, narrow; fix with P1]
    packages/postgres-provider/src/docgen-capability-executor.ts:264-270, :308-319, :412, :431-439
    The key is a session lock on a connection that sits idle for the whole create. If that session ends (server restart
    or failover, an admin terminate, a network reset, an idle-session timeout), PostgreSQL releases the lock while the
    create is still running. A second press with a new request key then reads no committed target (:311-317 runs in its own
    earlier transaction) and creates a second repair order. There is no unique index and no re-check inside the create
    transaction. Released on every error path: yes for ordinary errors (finally :431-439). But when the unlock itself
    throws (:433, broken connection) the error replaces the result: the record is created and committed, and the person is
    told the press failed.
    The same fix as P1 (transaction-scoped key inside the create, with the existence read in that transaction) closes this.

P5. A retry of a successful press is refused, not replayed.  [production-minor]
    packages/postgres-provider/src/docgen-capability-executor.ts:351-354 (refusal before :412), :109-114
    The packet record and the executor comment say "a retry replays its receipt". The only receipt is the inner create's
    (module-runtime-interpreter.ts:1786-1788: target create operation + the press's key). With `repeat: once` (the default)
    the retry reaches the "already raised one" refusal at :351 first, so a press whose answer was lost shows an error for
    a record that exists. No duplicate and no wrong receipt: `eachPress` retries do replay (same key, same derived record
    ID, lines are outside the digest). Fix: on `existing` equal to pressRecordId(...) go on to the create so the receipt
    replays; or correct the claim.

P6. The currency check never applies to money built in Customize.  [production-minor; confirm]
    packages/canonical-model/src/document-generation.ts:119-123 vs packages/customization/src/apply/field-definition.ts:128-139, :158-169
    The record's claim "money keeps currency" rests on moneyFieldType.currencyCode. A Customize "money" field is stored as
    an exact decimal with no currency in its type; the currency is a separate 3-letter text field beside it. So for the
    types this member is limited to (tenant-built), the money branch is never reached and nothing ties a copied Amount to
    its Currency field.
    Scenario: Quote has Amount and Currency (USD); Job has Amount and Currency. The owner maps Amount only. Apply accepts;
    the job shows 500.00 with a blank or default currency. If Currency is required on the target, apply does refuse (the
    unmapped-required check). I did not find a declared pairing between a money field and its currency field to check
    against; if one exists, the binder should require the pair to be mapped together.

=====================================================================================================================
CHECKED AND FOUND SOUND
=====================================================================================================================

Company. prepareAuthorization reads the source's stored company (:173-186) and the gateway decides the grant in it; execute
  re-reads the source with that company in the WHERE (:292-294); the create input's legalEntityId and every line's company
  are that value (:374, interpreter :2112). No request value reaches the company. A header link pointing into another company
  is left to the create's own relation fence.
Grants. The gateway checks, in order: the dedicated generation grant in the stored company
  (semantic-operation-gateway.ts:1576-1579, definition.permissionId), the query boundary, the source's read grant
  (:1591-1600) and the company read scope (:1601-1606). The operation carries ids.permissionId, not the target's _create
  (apply/document-generation.ts:123). The inner create runs without a company authorizer, which for a create returns early
  (interpreter :2428-2432); that is correct only because the gateway decided first. The packet's gateway diff is one
  `export` (parentGuardsFromCatalog); no check moved.
N1 refactor, record-template path. Read hunk by hunk against main: the two old loops had the same body (lock totalled
  parents, derive, prepare, overflow refusal, insert, selection check); the new single function keeps that order and the
  same arguments; member lines then entered lines keep one running ordinal; the totals check still runs when ordinal > 0;
  the `.max(100)` is now the same constant; the selection check (:2391-2427) is untouched and still precedes the call. I
  found no behaviour change for amounts, totals, overflow or selection checks. Not executed by me.
Lines out of band. Rows never enter the operation input; each goes through parseMutationInput for the target line's create
  operation and the full line path (interpreter :2106-2176), so write rules and derivation apply. The 100 cap is enforced
  twice (executor :343, :355; interpreter :2241-2246). A target with an active template binding refuses loudly (recorded as
  owed).
Copies. Text may not narrow, decimals may not lose scale; choices, date-times and addresses refuse at apply;
  trailing-zero trimming (:96-104) is guarded by the "contains a point" test so 100 stays 100.
  Exceptions: P2, P3 and P6, and the nit on time fields below.
Retired control. `line-totals-s1-template-entered-derive` mutated the second insert site, which no longer exists. The
  remaining `line-totals-s1-template-member-derive` mutation (interpreter :2166) is now on the one site both member and
  entered lines pass, and its test asserts both. No gap. Its claim text still says "the first template insert site";
  reword it.
Drafter. The kind has a dated DRAFTER_EXCEPTIONS entry and no DRAFTER_KINDS entry, so stage one cannot choose it
  (ai-draft.ts:778-783). I did not trace the stage-two change-set member schema to the end; it is built from
  DRAFTER_MEMBER_KINDS (ai-draft-kinds.ts:440, :700), which derives from the covered kinds.
Rung 101. The declaration list is `min(1)` and optional (document-generation-schema.ts:73; added to the v6 schemas as one
  optional key, schemas.ts:3675, :3847), normalize emits it only when present (normalize.ts:543-550) and the surface rung
  rises only when the list is non-empty (compiler/projections.ts:1059-1075). A release without the member keeps its bytes.
  X14-S2 records reader rung 86, so no clash on 101.

=====================================================================================================================
CONTROLS THAT WOULD NOT TURN RED
=====================================================================================================================

C1. The lock. No test presses twice at once. Deleting the pg_advisory_lock call (executor :266-269) leaves all 7 PostgreSQL
    cases and all 9 controls green. Claim 4 ("session advisory key held across the create") has no evidence. Needed: two
    concurrent presses with different keys -> exactly one repair order; control: drop the lock.
C2. The cap. No test has 101 source lines. Changing LIMIT/cap or dropping the refusal (:355) stays green.
C3. Line and header links, and `eachPress`. No PostgreSQL case copies a link or uses eachPress; P2 lives in that gap.
C4. The dedicated grant at runtime. No PostgreSQL case has a role that holds the target's _create grant but not the
    generation grant (must be refused), nor one that holds the generation grant but not _create (must pass). The claim is
    held only by the unit test on the written operation's shape.
Sound as declared: raw-line-insert, once-dropped, stale-revision, grant-reuses-create, calculated-target,
  required-unmapped, bill-accepted. `docgen1-source-read-skipped`: its original string occurs once in the gateway
  (:1592) and is the real check. `docgen1-company-from-scope` goes red through the back-link fence ("relation target was
  not found"), as its claim says; it shows the fence refuses, not that a wrong-company row would be caught. The D2
  assertion on the stored company column is what holds that claim.

=====================================================================================================================
SHARD postgres-58
=====================================================================================================================

Budget 480 s per general shard (test/helpers/postgres-shard-estimates.json:3).
  On this packet:   billing-binding-interval 200 s + docgen-raise 240 s                    = 440 s (40 s under).
  On X14-S2 (#204): billing-binding-interval 200 s + customer-link-uploads 240 s           = 440 s.
  Both merged:      200 s + 240 s + 240 s                                                  = 680 s, 200 s over.
Whichever merges second fails "no general PostgreSQL shard is estimated over its time budget"
(test/architecture/test-reachability.test.ts:626). Move one file by its first-line tag before the second merge; postgres-59
holds 120 s today (customize-link-later), so docgen-raise there gives 360 s. Integration note, not a production defect.

=====================================================================================================================
NITS
=====================================================================================================================

n1. Time fields fall into copyProblem's default (document-generation.ts:124-125): a millisecond time may be mapped into a
    second-precision one, and the `::text` form is passed as the create input. Unverified whether it refuses or rounds.
n2. prepareAuthorization reads the source before any policy decision (:173-186): a record ID that exists answers "denied",
    one that does not answers DOCGEN_TARGET_INVALID. A small existence signal for a caller with no read grant.
n3. A failed inner create returns its envelope with the target create's operationId, not the button's (:418).
n4. With no line table the executor passes the header type as `lineEntityId` and the back link as `parentRelationId`
    (:413-414) as a placeholder; the interpreter then looks up a "line create" for the header. Harmless, but pass none.
n5. The gate reads `source.derivedStateFields[0]` (:280) while the binder checks the source's state machine
    (document-generation.ts:284-289); the same thing only while a type has one state field.
n6. deriveGenerationIds parses with .parse (customization/document-generation.ts:120): a long source+target name throws
    rather than refusing in a sentence.
n7. The preview says "Who can use it: whoever may create the new record and read the first one" (render.ts:1751). The
    dedicated grant is a separate grant, held at activation only by all-permission roles; a role that holds the target's
    create grant does not get it. The preview also lists no copied line fields (render.ts:1744-1746).
n8. The raised create request omits authorizeResolvedOverride and dateTimeWorkingCompany that the gateway gives a
    person's create (gateway :1520-1549 vs executor :400-411). Effect on a target with override values or date-time
    defaults not traced.
