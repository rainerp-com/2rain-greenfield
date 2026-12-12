VERDICT: FIX

Confirming review of packet OO-2a after its fix round (Critical: money). Reviewer: Fable 5.2 subagent, read-only.
Read: origin/packet/OO-2a at c0fafdb27 (confirmed by ls-remote; the shared FETCH_HEAD was another lane's SCHED-1
fetch, not used). git archive into a private scratch tree; no checkout, no pnpm, nothing committed or pushed.
Fix round = e8c89f34b..c0fafdb27 (3 commits, 5 files). Node 22.22.2 (record: 22.23.5).
1. BLOCKING, new in the fix round. Hiding "Carry in" from the assistant makes every release that declares a carry-in
   refused at activation. Where: packages/compiler/src/projections.ts:2818 and :2873-2882 (notYetExecutable drops the
   operation from agent discovery) against packages/postgres-provider/src/composed-application-runtime.ts:1890-1941
   (assertAgentOperationsPlannable: every ACTIVE operation of the definition must appear in agent discovery with its
   read-back, else "Assistant cannot plan and read back declared operation ..."). The carry-in operation is active
   (the packet's own test 6). Callers: customization-service.ts:2520 (activating an approved Customize change), :2652
   (rollback target), composed-application-runtime.ts:859 and :908 (install/swap).
   Failing example, run by me: the packet's own carry-in fixture (openItemAuthored posting+carryIn), compiled with
   compileOpenItems and passed to assertAgentOperationsPlannable, throws for the fee note's carry-in operation; the
   fixture without a carry-in passes; with the withholding line neutralised (pre-fix behaviour) it passes.
   Plain words: a shop approves a Customize change adding "Carry in" to their invoice type; it compiles, is approved,
   then activation refuses it. Claim 6 and the owner paragraph no longer hold on the real service. It fails closed
   (nothing posts), but the packet's one deliverable is dead and no test sees it: no unit test calls the parity
   check on a carry-in release, no PostgreSQL test installs one. The rule the fix broke is already a test:
   test/unit/customization.test.ts:104 "an active action must be exposed with its exact read-back ...".
   Fix: make the parity check skip operations withheld as not yet executable, narrowly (the same carry-in-binding
   predicate, shared; not a general opt-out), or keep the discovery row and hide it in the assistant's catalog.
   Add a unit test that the carry-in release passes assertAgentOperationsPlannable AND the assistant catalog lacks
   it, with an expected-red; ideally one PostgreSQL install/activate of a carry-in release.
2. Finding 1 (drafter exception): fixed. packages/customization/src/ai-draft-kinds.ts:434,
   docs/execution/audits/AI-COVERAGE.md:555. The three named tests pass in my tree (18/18, 4/4, the vocabulary test).
3. Finding 2 (claim 7 test and control): fixed. test/unit/open-item-carry-in.test.ts:454 builds the product's real
   executor registry, invokes through the gateway, asserts NoSuchRegisteredCapabilityError and that no executor was
   reached. Control oo-2a-carry-in-has-no-executor: one occurrence, kills only test 11, declared text. Note: the
   executor refusal at open-item-capability-executor.ts:319 is still shadowed; claim 7 no longer leans on it.
4. Finding 3 (assistant not offered): the hiding itself works (operations-agent/src/catalog.ts:155-165 intersects
   with discovery; test 12; control oo-2a-carry-in-withheld-from-agent kills only test 12, declared text; the
   fixture's surface manifest does not name the operation; the filter is carry-in bindings only). But see item 1.
5. Findings 4 and 5: done (rung filed for OO-2b; gates written; amendment-11 departure flagged;
   test/architecture/engines.manifest.json:170). Record-claim changedPaths equals the real diff 73d63f62..c0fafdb27;
   its head names 33ef5030e, one docs-only commit behind the tip (harmless).
6. Gates. In my tree: open-item-carry-in 12/12, open-item-customize 13/13, open-item-issue-apply 6/6,
   reader-rung-registry 4/4. The one claimed red (workflow-triggers "admits all nine bound moves") reproduces
   identically on CORE 73d63f62: pre-existing, as recorded. Three more workflow-triggers reds are my harness (the
   sandboxed compile refuses a node_modules outside the tree; identical on CORE). Control names are unique.

NOT VERIFIED
- The full test:unit count (1560/1561): I ran 9 of 128 files. Typecheck, eslint, prettier, check-records, the
  architecture suite, full CI, any PostgreSQL run.
- Item 1 is proven by calling the parity function on the compiled fixture, not by a real activation; the call
  sites were read, not executed.
- Byte-identity of agent discovery for releases without a carry-in (by reading only).
- The gateway's confirmation bookkeeping before the refusal; web record pages beyond the surface manifest.

## Orchestrator ruling (2026-12-11)
FIX round 2.
(1) Blocking: hiding "Carry in" from the assistant must not break activation. assertAgentOperationsPlannable must treat an operation that is deliberately withheld from the agent as excluded from the parity check, by an explicit declared marker, not by skipping a name. Every other operation is still checked. Add tests: a release declaring carry-in activates through customization-service and through the composed runtime; the assistant still cannot see or plan carry-in. Add controls: removing the marker reds activation, and removing the hiding reds the assistant test.
Everything else is confirmed fixed.
Reviewer: Fable 5.2 (Critical: money).
