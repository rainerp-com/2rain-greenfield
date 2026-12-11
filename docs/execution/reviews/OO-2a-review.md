VERDICT: FIX

Review of packet OO-2a (opening open items: declaration half; Critical, money).
Reviewer: Fable 5.2 subagent, standing in for Mythos (orchestrator ruling 03:54Z/03:57Z, review CLI at its weekly limit).
Read: origin/packet/OO-2a at 0ca828ae0 (code head 83031845; the record commit is docs-only), extracted with git archive
into a private scratch tree; nothing checked out, no pnpm, nothing pushed or committed.
Base actually reviewed: 4236596fe..0ca828ae0 (the six OO-2a commits). The brief names origin/packet/TRAIN-3, but that
range also contains ACCT-DOC-CORE's five commits (migration 0141 etc.), which are not this packet; the record's own
base is 4236596f. ACCT-DOC-CORE has since moved one commit (73d63f62, a test-evidence retarget); OO-2a merges onto it
with no conflict (git merge-tree), so the record's "CORE did not move" is now stale but harmless.

FINDINGS

1. BLOCKING. At least three registered unit tests are red on this head; the record's gates say otherwise.
   (I ran 12 of the 128 `test:unit` files: every file that references the patch-kind lists, plus the open-item ones.)
   Where: packages/customization/src/patch.ts:802 (the new kind in CUSTOMIZATION_PATCH_KINDS) with no matching entry
   in packages/customization/src/ai-draft-kinds.ts:431 (DRAFTER_EXCEPTIONS) and no row in
   docs/execution/audits/AI-COVERAGE.md (the drafter table near :554).
   What is wrong: the record decides "the AI drafter does not offer the member yet" but never registers that as the
   dated, named exception the fail-closed coverage tests require. All three files are in `test:unit`.
   Failing examples (run by me with node --import tsx --test on the extracted tree):
   - test/unit/customization-ai-draft-slice2.test.ts:87 "every patch kind is drafted or carries a dated, named
     exception (fail closed)": coverage.missing = ['declareOpenItemCarryIn'], expected [].
   - test/unit/ai-coverage-reachability.test.ts:138 "every customization patch kind has a row in the audit drafter
     table": ['declareOpenItemCarryIn'], expected [].
   - test/unit/customization-upgrade.test.ts:1762 "the Customize tool admits the parsed vocabulary...": the expected
     list (patch kinds minus exceptions) contains 'declareOpenItemCarryIn', the drafting tool's enum does not. This is
     the very file the record cites as green ("`customization-upgrade` (incl. the new replay case)").
   Also: the Gates section says "`test:unit` and PostgreSQL results below" and no results follow. The gate claim is
   unsupported, and for test:unit it is false.
   Fix: add `declareOpenItemCarryIn` to DRAFTER_EXCEPTIONS (since 2026-12-11, owner "OO-2b", reason: the member
   lands by hand; the assistant-prepares entry is OO-2b's capability-children work), add the row to AI-COVERAGE.md,
   run the whole `test:unit` suite (not a name pattern), and write the real counts into the record.
   Proven sufficient in my scratch tree: with exactly those two edits the three tests pass (18/18, 4/4, and the
   vocabulary and replay-admission tests of customization-upgrade).

2. BLOCKING (by the brief's rule that every invariant has a test and a control). Claim 7 ("nothing executes the
   binding; invoking it is refused, nothing is posted") has no test and no control.
   Where: packages/postgres-provider/src/open-item-capability-executor.ts:319 (the added `isOpenItemCarryIn` refusal)
   and packages/runtime/src/semantic-operation-gateway.ts:1707 (NoSuchRegisteredCapabilityError);
   test/unit/open-item-carry-in.test.ts has ten tests, none invokes the operation.
   By reading, the claim is true today: executors exist only for issue/apply/void/unapply (executor :96-102, :2513),
   and the gateway throws before prepareAuthorization, so the open-item executor (which mints the grant, the number
   and the posting) is never reached. I did not trace the gateway's own confirmation bookkeeping. But this is
   the one money invariant of the half ("declared, cannot post") and nothing reds if it breaks. Concrete failure it
   would miss: a later packet registers an executor on the carry-in capability before the kernel admits the opening
   entry; every existing test stays green. The record itself notes the executor line is shadowed by the kind check
   and is "not a control", so the added line at :319 is unreachable code with no proof either way.
   Fix: one unit test on the carry-in fixture that invokes CARRY_IN_NOTE through the gateway with the real executor
   registry and asserts NoSuchRegisteredCapabilityError (OPERATION_UNAVAILABLE), with an expected-red that registers
   the carry-in capability on an existing executor kind. If the lane defers it, the record must say "claim 7: by
   reading only, test owed in OO-2b" instead of listing it as a proven claim.

3. "Nothing to click yet" is not quite true: the in-app assistant is offered the action. Non-blocking.
   Where: the compiled agentDiscoveryPayload of the carry-in fixture lists
   `northstar.app:operation.custom_fee_note_action_carry_in` twice (the operation entry and its reversibility row,
   "movesStockOrMoney, confirmationRequired"); packages/operations-agent/src/catalog.ts:291 describes it as "runs
   northstar.openitem:capability.open_item_carry_in on one fee_note; it may post stock, money or document state".
   The surface manifest does not name it (no button), so that part of the claim holds.
   Failing example: a tenant declares the carry-in; a person asks the assistant to carry in fee note 12; discovery
   offers a live action labelled "Carry in", and assistant plans may contain capability steps
   (packages/operations-agent/src/session.ts:1848). I did not trace the session path to the end; by the gateway
   reading in finding 2 the confirmed step answers OPERATION_UNAVAILABLE. Safe (nothing posts), but a dead action
   a person can reach.
   Fix (either): say so in the record's owner paragraph, or keep the operation out of agent discovery until OO-2b.

4. Reader rung 110 is spent on the declaration, so the floor cannot tell this build from one that can execute.
   Non-blocking.
   Where: packages/canonical-model/src/open-item.ts:83, packages/canonical-model/src/document-posting-engines.ts:112.
   The comment says "a runtime below this rung does not know the carry-in binding"; this build is at 110 and cannot
   run it either. Failing example after OO-2b: a carry-in release is served by an OO-2a-era binary (supports 110);
   it is admitted at boot (the ADR-0090 check passes) and every carry-in is refused at invocation, instead of the
   release being refused by name. Pre-tenant this is harmless (ADR-0066) and the refusal is safe.
   Fix: file it for OO-2b in the record: the executor takes its own rung (111), or the record states why none is
   needed.

5. Record hygiene (non-blocking; fix with 1).
   - docs/execution/packets/OO-2a.md Gates: "results below" with nothing below (see 1).
   - Design read amendment 11 says "take the next free schema version at build"; staying on v6 with an optional key
     is reasoned and matches ACCT-DOC-CORE, but it departs from the amendment's wording and should be flagged to the
     orchestrator as a departure, not only listed as a decision.
   - test/architecture/engines.manifest.json:170 (the open-item adrNote) lists the engine's capability IDs and omits
     open_item_carry_in. One line.

WHAT I CHECKED AND FOUND TRUE
- Claims 1-6 in code. The binding carries the type's own item binding (deep-equal to the issue's), its ledger
  (equal to the void's), document date, optional due date and original gross, and never a tax block (the tax loop
  only decorates issue bindings; the tax total cannot be the gross field: document-tax.ts:244 via roleFieldIds).
- Money arithmetic: none in this half. No amount is computed, rounded or posted, so there are no remainders to
  place; the only numeric rule is "the original gross is an exact decimal at the item's scale" (open-item.ts:1071),
  which holds. No float anywhere in the diff.
- Controls: all three manifest mutations are unique in their files and really red, with the declared messages
  (carry-in-without-posting: "the binder accepted it"; original-gross-core-written: both kills; older-reader: both
  kills). The restored tree is 10/10 again.
- test/unit/open-item-carry-in.test.ts 10/10; open-item-customize 13/13; open-item-issue-apply 6/6;
  reader-rung-registry 4/4.
- The Customize path compiles end to end (the lane's test only binds it): the fixture patches, declareOpenItem with
  a document date, addField (Original gross), declareOpenItemPosting and declareOpenItemCarryIn compile together;
  the create and update input contracts drop the gross; the cloned action carries only the issue's module,
  permission and read-back (the authored operation schema is strict, so nothing else can ride along).
- Compile edge cases: gross on the line table, retired gross, retired carry-in action, carry-in naming the issue,
  wrong capability, unconfirmed: all refused. No due date declared: binds without one.
- No shape-based reader misreads the new binding: SQL looks bindings up by operation ID and capability (0083:156-159,
  0093:241-243, 0094:206-208, 0141:20-33), never by item type, so a second operation on the type cannot break a
  STRICT lookup; TypeScript consumers discriminate on bindingVersion (billing-generate.ts:299, projections.ts:3333,
  apps/web/src/hosted-card.ts:37, gateway :549).
- Scope: changedPaths equals the real diff 4236596f..83031845; no migration, no SQL, no release-verification
  change. package.json test:unit order equals the reachability-producers order (128 files, carry-in last in both).
- A carry-in release passes the runtime capability gate on this build: the gate compares projection-family reader
  floors only (packages/runtime/src/request-runtime-view.ts:234-270), not package capability IDs, and
  OPERATION_READER_MAXIMUM is derived from the rung table, so it is 110. Install and serving on PostgreSQL: not run.
- The other failures in the files I ran are my harness, not the branch: the Customize sandbox refuses a node_modules
  outside the tree, and some tests call `git show` in a tree with no .git (customization 26, customization-upgrade
  67, work-log 1, time-clock 1, line-stock 3). signature-slot-customize 23/23.

NOT VERIFIED
- customization-upgrade's sandbox-compile half (67 subtests, including the compatible half of the new replay case):
  my scratch tree keeps node_modules outside the tree and the sandbox's file permission refuses that. The conflict
  half of the declareOpenItemCarryIn replay case did pass (it failed only at the sandbox step).
- The other 116 `test:unit` files, typecheck, eslint, prettier, regen-shared, check-records, the architecture suite
  and full CI (none run by me; CI is pending on the record).
- Any PostgreSQL evidence for a release that declares a carry-in (install, activation, serving, issue posting beside
  it): the packet adds no PostgreSQL test, the record's promised results are missing, and I ran none.
- Claim 7 at run time (read only; see finding 2).

FOR THE OWNER
Not ready to merge: three automatic checks fail because the new "Carry in" Customize step was never added to the list of steps the assistant does not draft yet, while the record says they passed; the fix is two small edits and I confirmed it works.
Nothing can post money through this yet (I read that in the code), but no test proves it, so one test is owed before merge; the rest of the declaration checked out, including that the old system's gross stays out of every form.

## Orchestrator ruling (2026-12-11)
FIX: all five findings adopted. (1) Add the DRAFTER_EXCEPTIONS entry and AI-COVERAGE.md row; re-run test:unit and record the real result. (2) Test and control for claim 7. (3) Agent discovery must not offer "Carry in" until it can execute (OO-2b); test it. (4) File the reader-rung decision for OO-2b in the record. (5) Record hygiene and engines.manifest entry. Note: packet/OO-1 is stacked on this branch and merges the fix in. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15).
