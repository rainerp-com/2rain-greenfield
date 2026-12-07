VERDICT: FIX — 2 production defects (P1, P2), then MERGE. No STOP. Also owed before merge: move off shard 60 and re-merge main (section D).

Reviewed: origin/packet/PARTS-FROM-STOCK-1 at 18afc0d7c (code f95259b35) against merge-base dc796080b and origin/main 947b046ef.
Method: read-only, from git archives in /tmp/claude-1000/mythos-work/parts-1 (tip, base, main). Nothing was run locally (no pnpm), so P1 and P2 are
established by reading the code, not by a failing test. CI checked with gh: run 47718881566 success on f95259b35, shard 60 job ran and passed,
the 2 skipped jobs are the two dispatch/cancel helpers; run 47718883829 success, all 16 expected-red jobs green.
File:line below are in the packet tip.

=====================================================================
A. PRODUCTION DEFECTS
=====================================================================

P1 (production). A later Customize change can add a hand "Ready" move to the minted slip, so a hand-made or discarded slip can be readied
and confirmed.
  Where:
    - packages/customization/src/apply/lifecycle.ts:37-56 — extendLifecycle accepts any tenant record type that has a lifecycle. The minted
      slip and return are tenant types with a lifecycle. It mints a transitionStateEffect operation plus permission for each new action (:151-197).
    - packages/canonical-model/src/line-stock.ts:114-317 — lineStockDeclarationProblem (the rule compile, activation and load repeat) has no
      check that nothing but the draft step enters the slip's or return's Ready state.
    - packages/canonical-model/src/document-posting.ts:451-468 — the kernel only refuses transitions that touch Taken (postedReachable); it
      requires, and so allows, any transition into Ready.
    - packages/customization/src/apply/line-stock.ts:489-496 — A2 is enforced once, at apply, by deleting `<slip>_action_ready`.
      Control lsk-a2-ready-operation only proves that deletion.
    - packages/customization/src/ai-draft-kinds.ts:231 — the drafter can emit extendLifecycle.
  Scenario 1 (hand-made slip): owner publishes "Lines take stock" on Repair order. Later a change
    {"kind":"extendLifecycle","entity":"northstar.app:entity.custom_repair_order_lines_stock_slip","states":[],
     "transitions":[{"label":"Release","from":"Draft","to":"Ready"}]}
    is approved. A person with the slip's create and line-create grants makes slip PS-13 by hand under RP-4 (the generic create exists; the
    test does exactly this at test/postgres/line-stock.test.ts:305-323) with a line of 50 of any item at any location, a line link to RP-5's
    line, and Taken at = last Tuesday; presses Release; then confirms it in the kernel review. Stock moves by 50, dated last Tuesday (inside the
    tenant's backdate bound), for parts that are on no line of RP-4. A person did confirm it, so ruling 1 holds, but record claim 2
    ("a hand-made slip is never readied or confirmed") and design A2/C12 do not.
  Scenario 2 (double take): the same route with a move Discarded -> Ready. extendLifecycle allows a new action from an existing terminal
    state and simply clears its terminal flag (lifecycle.ts:199-205); the kernel protects only Taken. Take makes RP-4/1 for 2, a person
    discards it, Take makes RP-4/2 for 2, someone presses the new move on RP-4/1. Two Ready slips for the same line; each is confirmed; stock
    drops by 4 for a line of 2. The record then shows 2 to put back, so it is visible afterwards, but the double take has happened.
  What I checked: I read extendLifecycle to its end (no refusal for a posting-moved or capability-written type) and found no compiler rule
    against a generic move beside a declared capability move (move-approvals.ts and capability-moves.ts bind approvals and undeclared
    capability moves only). Not executed.
  Not verified: that a generic create or an import cannot set the state field directly. I relied on the compiled input contract refusing
    unknown keys (the test's "key outside its compiled contract" refusal) and did not read it for the state field. If it can, that is a
    worse form of P1 that needs no Customize change; worth one test.
  Fix: in lineStockDeclarationProblem refuse any active transitionStateEffect operation on the slip's or return's machine other than the two
    recorded Discards (Ready -> Discarded); refuse extendLifecycle on a minted slip or return at apply with a sentence. Add a unit control:
    extendLifecycle on the slip must refuse at apply and at compile.

P2 (production). The guard and the draft step look rows up by record ID alone, never by company.
  Why it matters: a company-owned table's primary key includes the company (packages/compiler/src/storage.ts:783-785), row security is
    tenant+environment only (module-storage-materializer.ts:1728-1729), and the record ID is sent by the client on create. The interpreter's own
    lookups add the stored company for this reason (module-runtime-interpreter.ts:3983-4028 "when the ID is reused", :5770-5776, :5893-5904).
  Where:
    - packages/postgres-provider/src/line-stock-guard.ts:266-272 — line's parent read by line ID only, takes rows[0].
    - line-stock-guard.ts:277-282 — host locked by ID only.   - :203-217 — waiting slips and returns by host ID only.
    - packages/postgres-provider/src/line-stock-draft.ts:240-248 and :575-583 (host; takes rows[0], then compares company), :272-288,
      :310-325, :359-374 (lines by parent ID only), :385-400, :441-444.
  Precondition for all of these: one tenant, companies A and B, and a user of B who knows a record ID of A and creates a record with the
    same ID in B. The create is admitted: insertRecord (module-runtime-interpreter.ts:5621-5664) has no tenant-wide ID check and the key
    carries the company. This is a deliberate act by a same-tenant user, not an accident.
  Scenarios:
    a. Guard skipped (silent). B creates a line with A's RP-4 line ID under a B record with no slip, then archives it. RP-4 has slip RP-4/1
       Ready for 4. A's user changes the line 4 -> 6. The interpreter picks A's live row (readRecordCompany :4009-4020, called at :2431-2444)
       and sets editCompany, but the guard is not given it: guard.ts:266-272 has no company or archive filter and takes rows[0], which may be
       B's row. It then locks B's record, finds nothing waiting and lets the write through. The slip posts 4 against a line of 6, the C15
       harm, with no refusal. With both copies live, the same happens only for a write that pins the company (request.recordCompanyId);
       an unpinned one is refused earlier as not found.
    b. Cross-company block and leak. B creates a record with RP-4's ID. From then on A's Take is unreliable: draft.ts:575-583 and :240-248
       take rows[0] among the live rows and refuse "Unavailable" when it is B's. If B's own Take succeeds, A's line writes and Take refuse
       with "Parts slip <B's slip name> is waiting", naming B's slip, until B discards it.
    c. Wrong lines read. With live B lines under the reused parent ID, A's Take reads them at draft.ts:359-374 and tries to put them on A's
       slip. If the slip line's link to the record line carries the company in its foreign key, the insert fails with an unhandled error
       (A cannot take); if not, A's slip carries B's quantities for a person to confirm. I did not check which.
  Only (a) is a silent wrong move; (b) and (c) are denial, a name leak, or a wrong slip a person still reviews. If the owner judges a
    deliberate same-tenant ID reuse out of scope, P2 drops to hardening; the interpreter itself treats it as in scope.
  The design's C5 (two companies) is listed as owed in the record; nothing in the suite exercises a second company.
  Fix: pass the write's stored company (editCompany, or the create's company) into requireNothingWaiting and add
    `AND <company column> = $n` to every query in both files (the draft step already has `company`). Add the PostgreSQL C5 case with a
    reused record ID in the second company.

=====================================================================
B. WHAT I CHECKED AND FOUND SOUND (the owner's list)
=====================================================================

- Stock moving without a person: no. Take only writes a slip (confirmation none, moves nothing). The issue and return are the kernel's
  operations with confirmation humanRequired (apply/line-stock.ts:566). Put back refuses in slice 1 (line-stock-draft.ts:526-527).
- Row lock, same transaction, every generic writer: yes. requireNothingWaiting runs in prepareMutationOnClient
  (module-runtime-interpreter.ts:4053) on the write's own client, before the write. Every generic create, update, archive, restore and move
  reaches it: the ordinary path (:1980, ahead of the only call of executeMutationOnClient at :2006), template lines on create (:2104,
  :2195), and line fill (:1542), whatever the channel (UI, workflow, assistant). Import: the record-import files name operations and contain
  no insert into a module table; I did not trace that path end to end. The line write takes the record FOR SHARE, the reopen FOR UPDATE
  (guard.ts:277-281); the draft takes it FOR UPDATE (draft.ts:240-245). Transactions start with a plain BEGIN (request-context.ts:164-173),
  so read committed: the second to commit sees the first. relations is keyed by relation ID with a string value (:367), so creates are not
  skipped.
  Raw-SQL line writers outside this path: only open-item supply (open-item-capability-executor.ts:2117). Its target is a block-moved type,
  which guardableMachineIds (compiler/src/workflows.ts:204-236) excludes, so the block should refuse it as a host. Not traced further.
- Two Takes: the record lock serializes them; the second sees the Ready slip and refuses (draft.ts:310-329).
- Retry: same idempotency key replays the receipt and returns the recorded slip (:733-735); a new key hits "is waiting" or "nothing left".
- Confirm racing the stale discard: the discard is `UPDATE ... WHERE state = Ready` (:157-164), so after the confirmation commits it moves
  nothing and the slip is counted as Taken.
- Returns: lineStockPosition subtracts a slip with a Returned return once (canonical-model/line-stock.ts:412); strays count against the record.
  The flag is per slip, which matches v3's full return. No return can reach Ready in slice 1 (short of P1).
- Quantity, item, location: copied under the record lock from the locked lines; stocked-only, positive outstanding only; unit mismatch refuses.
- Ready slip frozen: update, archive, restore hold only in Draft (apply/line-stock.ts:497-510); archive of a Ready slip is therefore
  impossible, so the guard's missing `archived IS NULL` (guard.ts:204-212 versus draft.ts:315,321) is unreachable today.
- Materializer (C29): no table change for existing tenants. The name is the compiler's own column for the quantityDelta role
  (compiler/src/storage.ts:1843-1846), the merge is the same in both orders, two different names conflict
  (module-storage-materializer.ts:5576-5586), and any other factStorage difference still conflicts. Main's S22 hunk (main :5690-5698, inside
  mergeColumns) does not overlap the packet's two hunks, textually or in meaning.
- Backdating: the slip's time is the server instant at draft (draft.ts:463, :625); the kernel's bound is enforceBackdate
  (inventory-posting-service.ts:4410-4424). A slip up to the tenant's bound old can still be confirmed directly, as door D7 accepts.
- Drafter: declareLineStock is not in DRAFTER_KINDS; a dated exception row exists (ai-draft-kinds.ts:420-425); the service refuses authored
  ids (customization-service.ts:1784-1791). (The drafter can emit extendLifecycle, see P1.)
- Rung 92 bytes: the binding is emitted only when present (compiler/src/projections.ts:1537-1539) and the floor is raised only when a
  binding exists (document-posting-engines.ts:68-69). Main did not touch reader-rungs.ts; 92 is still free there.

=====================================================================
C. CONTROLS
=====================================================================

- C1 with SHARE mode: yes, it still proves the production race. With the slip table held, a Take can pass "nothing waiting" but cannot
  insert. With the FOR UPDATE intact, Take 1 waits at its insert holding the record and Take 2 waits on the record; with it removed (the
  mutation removes exactly `FOR UPDATE`, expected-red :248-249), both pass the check and both insert. The record lock is the only thing that
  differs. Nit: the overlap rests on a fixed 2 s sleep (test :257); on a slow runner the mutated code could pass. Wait on pg_locks instead.
- NOT PROVEN — claim 4, the row lock in the guard. C15 and C6 are sequential and their mutations switch the whole check off. Removing
  `FOR SHARE` / `FOR UPDATE` at guard.ts:280 turns nothing red, and no test races a line write or a reopen against a Take. I judge the code
  correct by reading; add the race (hold the slip table as C1 does, start a Take, then a line update must wait and then refuse) and its control.
- NOT PROVEN — C27. The test accepts INVENTORY_BACKDATE_LIMIT_EXCEEDED or INVENTORY_STOCK_NEGATIVE (test :433-436) and its comment says
  the negative-stock check is what fires. Nothing shows the backdate bound reached through the minted operation. Seed stock dated before the
  aged slip and assert the one code. C27 is not among the 16 controls.
- C26 simulates the confirmation with a raw UPDATE (test :479-484). It proves the discard side only, which is the packet's own code. Fine.
- C12 on a Ready slip tests only a slip-line create (test :349-377), not update or archive of the existing line. Same precondition path; nit.
- C17's kill pattern `succeeded|is waiting|Expected values` is loose. Nit.
- Missing: any control for P1 and P2.

=====================================================================
D. SHARD 60 AND THE MERGE WITH MAIN
=====================================================================

Main has no shard 60 yet. To give 60 back to #207, every one of these moves to the new number (61, say):
  1. test/postgres/line-stock.test.ts:1 — `// postgres-suite: postgres-60 (estimate 360 s)`
  2. package.json:34 (`test`), :43 (`test:postgres`), :102 (`test:postgres:60` script: name, both `postgres-60` arguments)
  3. .github/workflows/ci.yml:469-470 (comment), :531 (matrix entry), :731-733 (step name, `matrix.shard == 60`, command)
  4. scripts/run-matrix.sh:263
  5. test/architecture/repository-hygiene.test.ts:881
  6. test/architecture/test-lock-observability.test.ts:1169 (the pinned `test:postgres` string)
  7. test/helpers/reachability-producers.ts:196-197 (comment and producer)
  8. test/architecture/test-reachability.test.ts:608-611 — if this packet lands on 61 before #207 lands 60, add 'postgres-60' to
     RESERVED_POSTGRES_SHARDS (the "numbered 1..N without a gap" test fails otherwise) and name both lanes in the comment.
  9. docs: the record's Decisions line ("PostgreSQL shard 60") and its Test-it-yourself text if it names the shard.
  test/helpers/postgres-shard-estimates.json needs nothing (estimates come from the file's tag).
Re-merge main before merging: package.json:41 (`test:unit`, one long line) conflicts with main, which added
  test/unit/web-surface-generic-styling-ratchet.test.ts to it; main also added that file to repository-hygiene.test.ts (:123) and
  reachability-producers.ts (:111), next to the packet's own additions. The merged line and lists must carry both. apps/web/src/surface-runtime.ts
  changed on both sides (#209); I did not read that merge.

=====================================================================
E. NITS (not production)
=====================================================================

N1. Archiving the record while a slip is Ready is not guarded (guard.ts:245-257 covers reopen and line writes only). The slip can still be
    confirmed for an archived record. The design leaves archive unblocked on purpose (§4.2 item 7); say so in §15 or add it to the guard.
N2. reopenMoves is written once at apply (apply/line-stock.ts:681) and must match exactly at compile (canonical-model/line-stock.ts:310-314).
    Adding a Reopen move, or a first lifecycle with a move into its initial state, to a host later fails the compile with reason
    lineStock.reopenMoves and no route updates the list. Fail-closed, but the owner gets no sentence and no remedy.
N3. The guard relies on read committed and does not assert it (the kernel functions do). One line would make a future repeatable-read caller refuse.
N4. guardRuleIds are recorded forever (customization/src/line-stock.ts:40, :134) but nothing mints a rule with them.
N5. line-stock-draft.ts:87 quotes identifiers without the pattern check the guard's quote has (guard.ts:29-33). Names come from the compiled target.
N6. A missing line_number, sku, policy or base-unit field throws a plain Error from storage.column (guard.ts:50-55), not a refusal.
N7. lineStockBindings zod-parses every binding on every generic write (guard.ts:241). Cheap today; cache per catalog if bindings grow.
N8. The generic slip create exists (design §4.2 item 4 said none; §15 records the change). Hand-made Draft slips show in the "from stock" panel
    and count toward the next slip's number (draft.ts:441-447).
N9. Record line 49-50: the head has no Packet: trailer (reported there).
