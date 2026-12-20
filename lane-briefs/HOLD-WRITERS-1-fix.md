FIX LANE HOLD-WRITERS-1. Continue branch packet/HOLD-WRITERS-1 from its current tip (git fetch origin; git switch packet/HOLD-WRITERS-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/HOLD-WRITERS-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final). This blocks the batch: smallest diffs, push after each item, report as soon as the named tests are green.
 1. FIRST merge origin/claude/batch-246b (d772dd70d or newer).
 2. B1: narrow the rule. A leave move counts only when it starts in a take step, in customerDecisionStaffOnly and in the 0203 clause. First prove or refute that a record outside the take steps can never have a waiting slip, also after an owner changes the take steps while a slip waits; if it can, keep the customer decision refused for that record at run time (the slip check), not at design time. The handyman walkthrough (H23, H25, H25b) stays unchanged and green. 0203 is not on main: edit it in place.
 3. B2: follow the line's calculated fields in dependency order, so that a chain (Needed = Factor, Factor = Per unit x the order's Units) is seen. Add the chained case to unit and PostgreSQL.
 4. Wire shard 153 everywhere the review lists; run test-reachability and test-lock-observability. The file took 16 minutes in the sandbox: measure it, and if it is over 480 s split it into two files with their own shards, without dropping a case.
 5. M1 has no test: add one at the provider level (a hand-built release whose linked move carries a calculated value) or state exactly why none can be built.
 6. Put the real gate results in the record: typecheck, lint, the unit suites including unit-walkthroughs, the architecture suites, PostgreSQL, all controls red, snapshot.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE 0003eac03
BATCH 246b: CLEAN d772dd70d

# HOLD-WRITERS-1 at 0003eac03 (from claude/batch-246b 816ec676e), and the 246b rebuild

Independent read. Read-only: `git fetch`, then `git show/diff/log/grep` in `~/2rain-fix242`. Nothing was run (no pnpm, no tests, no PostgreSQL). Every statement below is from reading the code; where a result would need a run, it says so.

## Blocking

### B1. The customer-decision rule is too wide: it refuses a Decline that has nothing to do with stock, and the handyman walkthrough goes red

- Where: `customerDecisionStaffOnly` (`packages/canonical-model/src/line-stock.ts:561-610`), the `named(host.takeIn, ['leaveMoves'])` test; the same clause in `db/migrations/0203_customer_decision_stock_moves.sql:52`.
- Cause: my own earlier finding. BATCH-246-SURVIVING H1 asked for exactly this list (`host.takeIn.leaveMoves` included), and the lane built what was asked. That request was too wide; this is a narrowing of it, not a lane mistake.
- Why: `takeIn.leaveMoves` is not "moves that leave a take step". It is every move of the record that ends outside the take steps, wherever it starts (`lineStockLeaveMoves`, `line-stock.ts:630-655`). So on a record whose parts may be taken at "Approved" and "In progress", the move "Decline estimate" (Estimate sent to Declined) is on that list, although no slip can be waiting before the record ever reached a take step.
- Scenario (the repository's own walkthrough): `test/helpers/handyman-discovery-steps.ts` step H23 gives the customer a link to approve or decline the estimate (`approve_estimate` / `decline_estimate` on Job, kept in the chain). Step H25 then declares "parts taken from the van" on Job with `inStates: [Approved, In progress]` and expects `compile: 'compiled'`; H25b the same with cost. With this packet, compile calls `customerDecisionRefusal` for the H23 link, finds `decline_estimate` in `takeIn.leaveMoves`, and refuses the package with "A move that holds or releases stock…". `test/unit/handyman-discovery.test.ts` (suite unit-walkthroughs) asserts `got === 'compiled'` for H25 and H25b, so both fail. The packet did not touch that file. No recorded run covers it. (`compileHere` calls `compileCustomizationCandidate`, the real compiler, whose `compiler.ts:742` runs `compileDocuments`; read, not run.)
- In the product: an owner cannot have both "customer approves or declines the estimate by link" and "parts come off stock once approved" on the same record. The link form stops offering Decline, and the SQL door would refuse a Decline already live.
- Smallest fix: count a leave move only when it starts in a take step. TypeScript: in `customerDecisionStaffOnly`, for `takeIn.leaveMoves` also require the move's from-state to be in `host.takeIn.states`. SQL: `… (o #> '{lineStock,host,takeIn,leaveMoves}') ? operation AND (o #> '{lineStock,host,takeIn,states}') ? (move #>> '{fromState,targetId}')`. That is sound on one condition the lane must confirm: a record outside the take steps can never have a waiting slip. A slip is only prepared in a take step and every staff exit from a take step refuses while one waits; the open case is an owner changing the take steps (or declaring them for the first time) while a slip waits. If that is possible, either refuse that change while slips wait or keep the wide rule for that record type. Add a unit case (decline from a step before the take steps is still offered and compiles; a decision move out of a take step is refused) and a PostgreSQL edge case for each.
- If the owner prefers the wide rule, the walkthrough must be re-recorded as refused and the loss said plainly; that is an owner decision, not a lane decision.
- `reopenMoves` stays as it is (without take steps a slip can wait in any step).

### B2. M2 is closed only for a direct read; the chained read still under-holds silently

- Where: `lineStockHoldMoveFeedsLines` (`packages/postgres-provider/src/line-stock-guard.ts:400-461`) looks at `termHeaderReads` of the quantity/unit/limit formula itself.
- Scenario: line "Needed" = line "Factor"; line "Factor" = "Per unit" × the order's "Units" (a stored value reading another stored value of its row is allowed: `chainsDerivedFields`, `line-totals.ts:578`; the re-derive follows such chains in evaluation order). The order has Units 0. Staff press "Parts used" with Units 3. The check sees no header read on Needed and lets the move through; `applyLineStockHold` reads Needed = 0 and holds nothing; then `rederiveHeaderLines` sets Needed = 6 and meets no live hold, so it passes. The record stands at its holding step with nothing held and no message. (With Units 1 before, the move is refused by the line edit's sentence instead: loud, not silent.)
- Premise: "Lines take stock" accepts any active whole-number or decimal field of the line as its quantity (`apply/line-stock.ts:198-209`); it does not exclude a calculated one (the packet's own PostgreSQL case uses a calculated "Needed"), so a chained one is accepted by the same check. Read, not run.
- The record names this as "not seen". It is still reachable, by reading; nothing tests it.
- Smallest fix: in `lineStockHoldMoveFeedsLines`, widen the set of fields that "feed" the hold through the line edit's `derivedFields` in order: a derived field feeds when it reads a changed header value or reads (as a plain field operand) a field already marked as feeding; refuse when quantity, unit or limit is marked. Add the chained case to the M2 PostgreSQL step.

## Must be done before the batch merges (not a defect in the code)

- **Shard 153 is not wired.** `test/postgres/hold-writers.test.ts` carries the tag `postgres-153`, but `package.json` has no `test:postgres:153` (the chain ends at 152), `test/helpers/reachability-producers.ts` has no `postgres-153`, and `.github/workflows/ci.yml`, `scripts/run-matrix.sh` and the string pinned in `test/architecture/test-lock-observability.test.ts` stop at 152. Two results: no suite runs this file (it carries the H1 SQL proof, M2, M3, L1/L2 and three of the six control kills), and `test/architecture/test-reachability.test.ts` ("an estimated file … names a suite no shard producer runs") is red at this tip. Wire it as 151 and 152 were wired.

## Checked and found closed

- **H1, compile / apply / link form.** One shared function is used by `customerDecisionRefusal` (`packages/compiler/src/documents.ts:347-359`), `applyCustomerLink` (`packages/customization/src/apply/document.ts:350-367`) and `decisionMoves` (`packages/customization/src/targets.ts:1613-1619`). A link drafted before the hold: compile refuses the whole package once the hold is declared (unit test 3; control 1). A hold already live when the link is drafted: apply refuses, and the form does not offer the move. Cancelling moves are covered because compile forces them into `releaseMoves`. `declineMoves` and `approvedMoves` need an approval, which the door already refused.
- **H1, SQL 0203.** Compared with 0127 lines 99-133: the body is identical except `CREATE OR REPLACE` and the two added clause groups before `THEN`. Same signature, `plpgsql STABLE`, `SET search_path=pg_catalog,pg_temp`, not security definer. `CREATE OR REPLACE` keeps the owner and the 0127 `REVOKE ALL … FROM PUBLIC`. The function reads only the `app` document it is given, so there is no tenant handling to get wrong. The JSON paths match the binding's stored shape (`host.entity` is a plain ID; `hold.placeMoves/releaseMoves/approvedMoves`, `takeIn.leaveMoves`, `reopenMoves`). `db/schema.snapshot.json` changes only that one definition.
- **M1.** The claim "cannot be reached through Customize" holds for record types an owner builds: a move without values runs calculations only when one reads the step (`applyLogicBlocksToWrite`), a linked move carries no values, and `saveLogicBlock` (`apply/workflow.ts:45-58`, the only writer of calculations) refuses an input that is not an authored field, which an owner-built type's step is not. That also covers upgrades and calculations already live: an old calculation is not run on a move without values. Not traced: a shipped record type whose step is an ordinary stored field. The new code in `#runLinkedMove` matches the by-hand order (re-derive lines, then own totals, changes on B's document); it does not re-read B after `refreshOwnTotals` as the by-hand path does. No test, no control.
- **M3.** The check sits at the end of `prepareMutationOnClient`, so the by-hand line move, an approved request and a linked step whose target is a line all meet it. A line move without values does not put the quantity in the patch (`deriveStoredDecimals` recomputes only when an operand changed), so ordinary line moves under a hold are not refused.
- **L1, L2, L3, L10, ruling 4.** As the record says. No test pins the changed hold-card sentence.
- **Six controls.** Each `original` occurs exactly once at 0003eac03; each kill names a test that exists; by reading, each mutant fails its named assertion with the declared text. None is false. Three of them kill in the unwired PostgreSQL file.
- **No test weakened.** Test edits are additions only; `CLASSIFIED` 1370 to 1371 matches the one new SQL control; the COST-OBJECT-SOURCES-1 edit is claim wording.

## Answered by another packet, unproven here

- **M5.** One sentence added to `STOCK_BOOKS_REFUSALS` for `ledger.costObjectUnavailable`; the same sentence is on `origin/packet/COST-OBJECT-SOURCES-2`, which carries the test. I did not trace that a held take's release passes through `translateInventoryPostingError`, and nothing in this packet tests it.

## Lower, not blocking

- The M1 PostgreSQL step asserts only "not drafted", which any malformed draft satisfies. Assert the refusal sentence.
- The SQL clause for a calculation reading the step has no PostgreSQL case and no control.
- An owner who declares a hold after a decision link learns of it only at compile, with the decision sentence; apply accepts the hold. Loud, but late.
- Not traced, and older than this packet: a set-later link action returns from `prepareMutationOnClient` (through `prepareLinkSet`) before the waiting-slip and hold checks. If a line's Item or the record's take-from place can be set that way, it changes under a hold unchecked.

## What no recorded run proves

The record's gate line points to the lane's final message; nothing is recorded. So all of this is unproven: typecheck, lint, format; the unit suites (by reading, unit-walkthroughs is red: B1); the architecture suite (by reading, red on shard 153); the 16-minute PostgreSQL file; that each of the six controls actually goes red for its declared reason and green when restored; that 0203 applies and the committed snapshot is what the generator produces; the `CLASSIFIED` count; M5's sentence reaching the user on a held take's release.

## Batch 246b (d772dd70d): CLEAN

- `816ec676e..d772dd70d` is one commit: the batch record and the combined application's field count 431 to 433 in `test/unit/compile-perf-combined.test.ts`.
- `claude/batch-246` (3d0f488ba) minus 246b, file by file against merge 94f8c38d1 (POSTING-RULES-1): 47 files are the exact reverse of what that merge added; 9 deleted files are the posting-rule files and the two migrations are renamed unchanged (0202 to 0201, 0203 to 0202). The rest is:
  - renumbering text only (comments, packet records, evidence `file` paths, test titles);
  - the 45 control entries that pointed at 0201 now point at `0155_open_item_carry_in.sql`; across the 16 changed manifests all 252 entries find their `original` exactly once at d772dd70d;
  - M3 (`ai-draft-kinds.ts` sentence and `entered-units.test.ts` assertion), M4 (`staff-second-approver.test.ts` reads the release directory), L1 (`line-stock-hold-window.test.ts`, the same patch as 2c30df044), L2 and L6 to L9 in the record;
  - extras, each said in the record: shard 152 wiring (package.json, producers, ci.yml, run-matrix, lock test), `CLASSIFIED` 1386 to 1370, the two posting-rule kinds off the no-form list, the logic-block gate reading the shared approval body, the kernel note's deferred-revenue row, the 433 field count.
- `db/schema.snapshot.json`: the only removals are the posting-rule objects (`posting_rule_step`, `posting_rule_key`, `posting_rule_entry_text`, the index `ledger_entries_posting_rule_key`, their grants); the only other change is the `ledger_write_entry` definition.
- `test/postgres/fresh-tenant-full-replay-schema.snapshot.json` (hosted output, commit 816ec676e): the two held-for columns with their update grants on the reservation table, and one thing the record does not mention: the uuid column at position 18 of the same table became nullable. That fits a hold having no order line, but I did not resolve which column it is.
- No posting-rule code, test, control or migration remains (the remaining `postingRules` names are main's open-item posting).
- Unproven: no hosted run exists on d772dd70d itself (the snapshot run was on 9412a8ef1); the 433 pin and the re-recorded digests are the integrator's claim until a hosted run.

## Not checked

Shipped record types with a stored step field (M1); set-later links against holds; whether the migration number 0203 stays free at merge; anything that needs a run.
