You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/HOLD-WRITERS-1 from origin/claude/batch-246b at 816ec676e (batch 246 without POSTING-RULES-1). Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: HOLD-WRITERS-1. TOPIC: fix what the Critical read of batch 246 found where stock holds and calculations meet other ways a record moves. The batch cannot land until this is done: be quick, keep the diff small, push after each finding. Critical: stock.
ORCHESTRATOR RULINGS (final):
 1. H1: a customer's Accept or Decline on a link may not be a move that holds or releases stock, waits for a parts slip, or feeds a calculation that reads the record's status: refuse at apply and compile with the sentence in the review, and mirror it in SQL with a new migration (next free number; 0127 is on main, do not edit it). Teaching the customer door to hold and release stock is the next packet, not this one. Trace whether the Customize link form offers such a move and stop offering it.
 2. M1: a linked move re-derives the lines and totals exactly as the by-hand press does, with the same changes reported.
 3. M2: refuse a hold move that sets a value the lines' quantities read, by name, before commit (the small fix).
 4. M3: a line's own move that changes the held quantity, unit or per-slip limit gets the same two refusals as a line edit.
 5. M5: a held stock journal whose record is archived stays held; the message names the record to restore. If packet/COST-OBJECT-SOURCES-2 (on origin) already has this sentence and test, take its wording so that the two merge cleanly, and say so.
 6. M4 (raising a design reviewer) is fixed in packet/OWNER-SEAT-3, which lands next: do not fix it here; correct OWNER-SEAT-2's record so it does not promise it.
 7. Lows: L1, L2, L3 and L10 here; one honest sentence on the hold card for ruling 4 (lines added while nothing is held are not held until the next hold move); L5 wording stays for OWNER-SEAT-3; list the rest.
PROVE EACH FIRST: write the PostgreSQL case that shows the harm on the base (or shows it cannot happen, then say so and keep the test), then fix it. One expected-red control per silent finding.
Other lanes edit nearby files in parallel (CANCEL-EFFECTS-1, HOLD-EDIT-1, POSTED-FREEZE-1, COST-OBJECT-SOURCES-2): keep each edit narrow. The batch helper is running evidence on claude/batch-246b: never push to that branch.

===== REVIEW =====
VERDICT: REVISE 3d0f488ba

Reviewed: origin/claude/batch-246 at 3d0f488ba, the six items the first integration read left open. POSTING-RULES-1 ignored throughout. Read-only; nothing was executed, so every finding and every "sound" is by reading. Items 4 and 6 were read by two forked readers of the same model; I re-read the load-bearing lines of their Medium findings myself (marked "re-read").

Line numbers are at 3d0f488ba. The rebuilt batch removes 0201 and its interpreter hunks, so every citation also names its function: match by function, not by line. Migration 0203 will probably be renumbered.

Posting-rule dependence: none of the findings below depends on a POSTING-RULES-1 symbol. One fix site sits beside one (H1: `customerDecisionRefusal` calls `customerDecisionBypassesRule`, which leaves with posting rules; the new clause must not go with it).

Why REVISE: one silent defect that leaves stock reserved for ever or never reserved (H1), three silent Mediums where the held or stored amount is not what the record shows (M1 to M3), and two loud Mediums (M4, M5). MOVE-KIND-1's follow-up (item 1) is sound as written. The second approver cannot approve their own work by any route traced (item 6).

You are the fix agent. You have not seen this review. Do H1, M1 to M5; the Low items are one line each. Do not weaken any test, control or limit.

## H1 (HIGH, silent, stock reserved for ever or not at all) - a customer's Accept or Decline on a link moves the record past its stock hold

Item 5. The customer Decide door is a state writer no hold lane ever saw. It is on main (X14, migration 0127); the holds it bypasses arrive in this batch (CUSTOM-RESERVATION-SOURCE-1, APPROVAL-COMPOSES-1, MOVE-KIND-1). No packet record of the three mentions it.

- Writer: `platform.contact_decide` (`db/migrations/0127_customer_link_decisions.sql:175`) moves the record with its own statement, `EXECUTE format('UPDATE north_star_module.%I SET %I=$5,...` (0127:253). It never enters `prepareMutationOnClient`, so `applyLineStockHold` (`packages/postgres-provider/src/line-stock-hold.ts:766`), `requireNothingWaiting` (`packages/postgres-provider/src/line-stock-guard.ts:274-361`) and `applyLogicBlocksToWrite` (`packages/postgres-provider/src/module-runtime-interpreter.ts:5591`) do not run.
- Admission: `platform.contact_decision_edge` (0127:99-133) and its TypeScript twin `customerDecisionRefusal` (`packages/compiler/src/documents.ts:312-412`) refuse a move whose operation carries `booking, changeApproval, stagedChangeWriter, custody, stockBinding, documentPosting`, an approval, argument fields, a guard rule, a linked step, a capability edge or a workflow trigger. A hold is none of these: it is the `lineStock.host.hold` block of the Take operation naming the move's operation id (`placeMoves`, `releaseMoves`, `approvedMoves`), and the waiting-slip guard is `host.takeIn.leaveMoves`. `git grep -i "customerLink\|decide"` over `canonical-model/src/line-stock.ts`, `customization/src/apply/line-stock.ts` and `customization/src/line-stock-draft.ts` is empty.
- Scenario 1 (reserved for ever): an owner-built Quote holds stock for its lines at Send. The customer link offers Accept and Decline. Decline lands in a step no move leaves, so the hold rules force it to be a release move (`lineStockEndingMoves`, rule B(iii)). The customer presses Decline: the Quote stands Declined, its reservation rows stay Active. No move leaves Declined, and archiving is refused ("Release the hold before archiving it", `line-stock-hold.ts:827-835`), so nothing can ever free the stock. Other orders are told "Only 0 is free".
- Scenario 2 (never reserved): hold at Accept. The customer accepts: the Quote stands Accepted, a step the hold card calls held, with nothing held. Take later finds the stock gone to another order, or takes it unheld.
- Scenario 3: Accept is a `takeIn.leaveMoves` move and a slip waits: the record leaves the take step with the slip still Ready.
- Scenario 4 (calculation skipped): a calculation that reads the record's status and sets a field at Accepted runs when staff press Accept and not when the customer does.
- Smallest fix (compile and apply; then SQL):
  1. In `customerDecisionRefusal`, refuse when either operation id is named by an active `lineStock` binding of this record type in `host.hold.placeMoves`, `releaseMoves`, `approvedMoves`, `host.takeIn.leaveMoves` or `host.reopenMoves`, with its own sentence ("A move that holds or releases stock, or that waits for a parts slip, is pressed by staff; a customer decision cannot make it."). The package compiles whole, so a hold declared later on a decided type is refused too. Mirror the sentence where apply drafts the link (`packages/customization/src/apply/document.ts`, `lockDecidedRecord` caller).
  2. Same function: refuse when a calculation used on the record type reads its state field (`logicBlocksUsedOn`, the test `applyLogicBlocksToWrite` uses at `module-runtime-interpreter.ts:5640-5648`).
  3. New migration replacing `platform.contact_decision_edge` whole with one more clause group for (1), so the writer's own re-read agrees. 0127 is on main: do not edit it. Regenerate the snapshot.
  4. One unit case each way, one real compile, one PostgreSQL case (customer Decline on a holding record is refused at publish), expected-red controls on the TypeScript and SQL clauses.
- Owner ruling 1: refuse (above), or make the Decide door place and release the hold. Recommended: refuse now, the door learns holds as its own packet, because "customer accepts the quote and the stock is held" is what owners will ask for.

## M1 (MEDIUM, silent, stored line values stale) - a linked move writes what a calculation set on B and never re-reads B's lines

Items 2 and 5. Combination of LINKED-MOVE-REDO-1 (main) with SANDBOXED-LOGIC-2 (this batch).

- `#runLinkedMove` (`module-runtime-interpreter.ts:3245-3413`) says in its own comment "the patch is empty", and checks it only before preparation (3282-3287). `prepareMutationOnClient` then runs `applyLogicBlocksToWrite`, which runs a calculation on a move with no arguments when it reads the state field (5640-5648) and joins its values to the patch; `transitionRecordState` writes them (`columnAssignments`, 9473).
- The by-hand press then calls `rederiveHeaderLines` (2400) and, when lines changed, `refreshOwnTotals` (2430). `#runLinkedMove` calls neither; it calls only `refreshHeaderTotals` (3371), which is for B being a line, and compile refuses a line as B ("A move on a line cannot be a linked step yet", `packages/compiler/src/linked-step-admission.ts:104-112`), so that call is dead today.
- Scenario: a Work order has "Rush %" set by a calculation when it becomes Started, and its lines' amounts read Rush %. Staff press Start by hand: every line is repriced. The Delivery's linked step starts the Work order: Rush % is stored, every line keeps the old amount, the header totals keep the old sum. No message. If the lines' quantity reads the field, the stock hold and the next Take use the stale quantity.
- Smallest fix: in `#runLinkedMove`, after `executeMutationOnClient`, call `rederiveHeaderLines(..., preparation.input.patch, ...)` and, when it returned changes, `refreshOwnTotals`, exactly as 2396-2440 does, and add their changes to B's accepted command. Correct the comment. One PostgreSQL case (linked Start reprices the lines as the by-hand Start does) and one control. Narrower alternative, loud: refuse a linked move whose prepared patch is not empty.

## M2 (MEDIUM, silent in one branch, stuck in the other) - a hold move reads the lines before the move's own values reach them

Item 3. This is the one case where the held amount is not the stored amount.

- Order inside one press: `applyLineStockHold` runs at the top of `prepareMutationBody` (`module-runtime-interpreter.ts:6670`), reading the stored lines (`readLines`, `line-stock-hold.ts:220`). The move's argument fields and its calculations (6769) are written afterwards, and only then are the lines that read a changed header field re-derived (`rederiveHeaderLines`, called at 2400; each line through `rederiveLine`, 6268, as a line edit).
- Branch A (silent): before the move the lines' quantity is empty or zero because it reads a header value the move supplies. The hold step finds nothing to hold (`lineStockPosition`, `packages/canonical-model/src/line-stock.ts:1194`, `wanted = 0`). The lines then get their quantities; the line edits pass, because no hold is live (`line-stock-hold.ts:827`). The record stands in a holding step with nothing held.
  - Scenario: a Build order's lines are "per unit" quantities times the header's "Units to build". Submit asks for Units to build and is the hold move. Submit: nothing is held, then every line becomes 40. Take later takes 40 unheld, or finds the stock gone.
- Branch B (loud, stuck): some line already needs stock. The hold is placed, then the re-derive's line edit meets the live hold and the press fails with "Parts are held for this record. Release the hold before changing the lines." The person pressed Submit; the move can never succeed.
- Smallest fix: in `#executeOperation`, when `rederiveHeaderLines` returns changes on a move that `roleOf` (`line-stock-hold.ts:160`) calls `place` or `approved`, refuse by name before commit ("This move sets a value the lines' quantities read, so stock cannot be held on it; set the value before this move."). One PostgreSQL case per branch and one control. Owner ruling 2 offers the fuller fix (hold after the lines are re-derived).

## M3 (MEDIUM, silent) - a line's own move can change its quantity while the stock is held or a slip waits

Items 3 and 5. A line table may have its own lifecycle (LINE-ROWS-1), a move may ask for values (`argumentFields`) and a calculation may run on a move.

- `roleOf` (`line-stock-hold.ts:160-197`) returns `lines` only for `createRecordEffect, updateRecordEffect, archiveRecordEffect, restoreRecordEffect` on the line type (185-194). `requireNothingWaiting` has the same list (`line-stock-guard.ts:300-307`). A `transitionStateEffect` on the line type is neither.
- A line's move writes fields: its arguments, a calculation's values and every formula reading them (`prepareMutationBody`, `writesArguments`, 7062-7064; `transitionRecordState`, 9473). `logicBlockTargetProblem` (`packages/canonical-model/src/logic-block-use.ts:166`) lets a calculation set the quantity field: it is an ordinary editable field.
- Scenario: lines have a "Drop" move, and a calculation sets Quantity to 0 when a line is Dropped. The order holds 10 filters. A tech drops the line: Quantity is 0, the 10 stay reserved until the order's next release move. The reverse (a move that raises the quantity) leaves the extra unheld, and with a Ready slip waiting the slip no longer matches the line.
- Smallest fix: at the end of `prepareMutationBody`, for a `transitionStateEffect` on a line type of a `lineStock` binding, when the prepared patch contains the binding's `host.quantity`, `host.unit` or `host.limitPerSlip`, run the same two refusals a line edit gets (live hold, waiting slip). Formula values are in the prepared patch, so a derived quantity is covered. One PostgreSQL case and one control.

## M4 (MEDIUM, loud) - raising a design reviewer to second approver is offered, signed, and always fails

Item 6 (forked reader; re-read).

- `north_star_internal.staff_reviewer_target` (`db/migrations/0200_staff_second_approver.sql:39-43`) offers `approver appoint` for a person who is already eligible as a design reviewer; the comment above it and the OWNER-SEAT-2 record promise it.
- `staff_consume_reviewer` (0200:57-58) then calls `platform.set_release_approver_eligibility(..., true, ...)` over a latest event that is already `eligible = true`. The trigger function `platform.assign_release_approver_policy_version` (`db/migrations/0005_release_activation_kernel.sql:537-565`, not redefined since) raises "release approver eligibility event must change current eligibility".
- Scenario: the owner names Sam design reviewer, later picks "Name second approver" for Sam, reads the terms and signs with the passkey. The consume raises and rolls back; Sam stays design-only. Workaround: remove, then appoint. `test/postgres/staff-second-approver.test.ts` uses two different people (264-289), so nothing covers it.
- Smallest fix (0200 is unmerged, so in 0200): in `staff_consume_reviewer`, when the kind is `approver`, the outcome `appoint` and the subject's latest event is eligible, first write a removal event with a fresh id, then the appoint event with the proof's id. One PostgreSQL case (raised reviewer approves a platform upgrade; `staff_design_review_only` false afterwards) and one control. Or stop offering it and correct the comment and the record.

## M5 (MEDIUM, loud, stuck) - a held stock journal that names a record cannot be released once the record is archived

Item 4 (forked reader; not re-read line by line).

- `stock_release_hold` (`db/migrations/0169_document_receipt_books.sql:570-579`) releases a held stock journal through `stock_books_write` with the release active now. Since 0203 the cost leg carries the record (`db/migrations/0203_stock_issue_cost_object.sql:62-66`), and `ledger_write_entry` validates a fresh member with `ledger_cost_target_sql` (`db/migrations/0102_ledger_cost_objects.sql:45-54`): not archived, readable by the caller.
- Scenario: the cost-of-sales account is deactivated, so takes for Job 1 are held. Job 1 is finished and archived. The account is reactivated and the bookkeeper releases the holds: Job 1's raises `ledger.costObjectUnavailable`. Inventory stays short of the ledger until someone restores the job. Before 0203 a held issue carried no record and always released.
- Smallest fix: one PostgreSQL case pinning the refusal (held take with link, archive the record, release) and a provider error mapping that names the record to restore. Do not post the release without the record: that would be a silent mis-cost. Owner ruling 3.

## Low (one line each)

- L1. `refusalForMoveCode` (`packages/postgres-provider/src/linked-step-runner.ts:413-434`) does not list `LINE_STOCK_HOLD_REFUSED`: a linked move whose B move is a hold move with stock short rolls back as a raw error, not as the step's "rule" refusal with the sentence. Add it beside `LINE_STOCK_SLIP_WAITING`.
- L2. No test runs a linked move on a record that holds stock (`test/postgres/linked-step-move*.test.ts` have no hold; the hold tests have no linked step). Add one PostgreSQL case: a linked Cancel releases B's hold once with its transition row; a waiting slip on B rolls A back; a linked hold move holds.
- L3. MOVE-KIND-1 review L3 (the form's shown state, `packages/customization/src/move-kind.ts:104-112`) has a unit case and no expected-red control.
- L4. MOVE-KIND-1 M1 is proven only on a hold without take steps. With take steps, adding any action, ticked or not, still fails compile on `lineStock.takeIn` or `lineStock.hold` while apply accepts it (`extendLifecycle` re-derives neither `takeIn.leaveMoves` nor `reopenMoves`). Loud, recorded in the packet as APPROVAL-COMPOSES-1 follow-up i; the realistic rental and repair holds all have take steps, so the form's "cancels the record" box on a new action will mostly end in a compile refusal. Schedule the follow-up.
- L5. The second approver's signed terms (0200:43) say retry and cancel are allowed "only when another person made it"; `staff_retry_target` and `platform.workflow_apply_remedy` have no such check. Reword, or rule on a check.
- L6. Eligibility also lets a non-pilot store's approver decide waiting workflow approval tasks (`platform.workflow_approval_worklist`, 0070:566-570); closed in pilot mode; the terms do not say it.
- L7. Once the owner and the second approver have each authored a published patch, nobody can approve a later platform upgrade until a third person is named (`staff_release_target`, 0092:25-26). By design, loud, not stated in the record.
- L8. A take on a record with take-only lines can fail on `FOR SHARE NOWAIT` of the named record while a clerk saves a line (`ledger_write_entry`); transient. Lock the slip's record in `inventory-posting-service.ts` near the relief plan (1860) when the issue names a record, or map 55P03 to "try again".
- L9. The job panel's "parts not included" count over-counts a take made before the link was declared and then put back, and a zero-cost line inside a costed transaction (`ledger_record_pl`, 0203:168-173). Totals right.
- L10. Control `cos1-return-same-record` reds through `ledger.originClaimRequired`, not through "credited another record" as its test message says. Genuine; wording only.
- L11. The first read's L3 (0203:147 labelling a posting rule's entry "journal") is moot once posting rules leave.

## Item by item: what holds

### 1. MOVE-KIND-1 follow-up, `git diff 63f12cabb..d6c05f6cb`, read in full (13 files), and the same hunks at the tip

- Tip equals lane: `lifecycle.ts`, `move-meaning.ts`, `move-kind.ts`, `test/postgres/move-kind.test.ts` and the control manifest are byte-identical between d6c05f6cb and the tip. `line-stock.ts` differs by two reader-rung numbers, `test/unit/move-kind.test.ts` by the release-directory reader, `compiler.ts`, `customize-screen.ts` and `render.ts` by other lanes' hunks; the follow-up's hunks are present in each (checked by grep at the tip).
- Re-derivation: in `extendLifecycle` the new transition and its operation are pushed before `rederiveHoldsForMeanings` runs (`lifecycle.ts:191-239`, then 257-260), so `lineStockCancellingMoves` sees it. A refusal leaves nothing behind: `applyCustomizationPatches` works on a clone and returns the refusal (`apply.ts:183`).
- Compile and apply agree on line tables: `moveMeaningProblem` (`line-stock.ts:230`) and `isLineEntity` use the same predicate; an untick deletes the key (`declareMeanings`, `lifecycle.ts:340-341`), so compile's `meaning !== undefined` never meets a leftover. The first-party app stores no `meaning`. Limit: L4.
- Sentences: the form preview says both rulings (unticking keeps the release; a record already in the step keeps its stock); the review card says the first on the move's line and the second on the held-stock line, which is the only place it matters. `cannotMarkYet` names the later move and gives no advice the owner cannot follow.
- Shown state: a box the owner did not change is left alone both ways (stale unticked, stale ticked); the form always sends the list, so the filter is always on. Limit: L3.
- Unticking: the move stays in the stored `releaseMoves`, so the sentence "keeps releasing" is true.
- Controls: 11 entries, each `original` occurs once at the tip, each replacement removes exactly the behaviour its claim names, each declared red is the assertion that behaviour feeds. Not run by me.
- Pending request across the publish: the new PostgreSQL case covers declined-after. Approved-after needs no case: an approval only records a decision; the move is pressed afterwards and reads the release current at the press.

### 2. A cancelling move as B of a linked step

- Admitted: a cancelling move is an ordinary transition; none of the refused keys is on it.
- Stock release: B's move runs through `prepareMutationOnClient` (`#runLinkedMove`, 3331), so `applyLineStockHold` releases B's hold in A's transaction, and a waiting slip refuses with its sentence (`LINE_STOCK_SLIP_WAITING` maps to "rule"). By reading only: L2.
- B's own linked steps: none can exist (`linkableMove`, `packages/canonical-model/src/linked-step.ts:259-301`: no approval, no argument fields, no linked step of its own).
- Bookings: B's open bookings stay booked, exactly as after a by-hand Cancel (MOVE-KIND-1 "Effect 2", listed, not built). Not a regression.
- Waiting tasks: B's guard rules run and refuse; a workflow waiting on B's move sees B's own transition occurrence (named by B's action, 3306-3322). A pending approval request on another move of B goes stale by revision.
- Half-applied: none. Every refusal raises and A's UPDATE rolls back with it (`runLinkedMove`, `linked-step-runner.ts:774-871`). When B is already cancelled the step is "already moved" and nothing is released twice.
- Permissions: the person's own decision for B's move, in B's company, at A's epoch, on the write's connection (`authorizeLinkedMove`, 848-856); a person presses it, never a customer or a capability.
- Not sound: M1 (calculations), L1.

### 3. Is the held amount the stored amount?

Yes, with the exceptions M2 and M3. The hold reads the stored line rows inside the move's transaction (`readLines`), holds quantity less taken less already held, and writes it exactly (line scale at most 9, reservation scale 18).

- Derived quantity (stored formula): it is a stored column; the hold reads it. A formula reading the header is rewritten through a line edit (`rederiveLine`), which a live hold refuses by name.
- Totals refresh: writes the header only; it never touches a line's quantity.
- Line edit, add, archive, restore, line fill, template lines, an approved staged change: all refused while a hold is live or a slip waits.
- Stepped (linked) move: same step, same stored rows.
- Approved request: the approved move is an ordinary press; it holds what is stored at the press.
- Put-back: holds again the least of what came back, what the line still needs beyond what is held, and what is free, from the stored lines.
- Set-link actions cannot change a line's item or place: the line-stock links are unclassified in `LINK_DEPENDENT_REGISTRY`, so no set operation is emitted.
- By design, not a defect, owner ruling 4: while no hold is live (no lines yet at the hold move, or everything taken) lines can be added or raised and nothing holds them until the next hold move.

### 4. The stock cost-record link (forked reader)

No wrong record and no wrong amount found. `stock_books_write` in 0203 differs from its 0165 body by four hunks only; amounts are untouched (the engine's frozen cost component, never a field of the record, so no formula, calculation or totals refresh can reach it). The record is the slip's own stored link, written once by the draft under lock and read again at take time; every line of a slip posts to that one record; a put-back mirrors the original's stored record even when it is archived since. Stepped moves and approved requests never touch the link: the take is a button on the slip. No dependence on 0201. Findings: M5, L8 to L10.

### 5. Every state writer, one line each

| Writer | Line-stock holds and waiting slips | Frozen posted amounts |
| --- | --- | --- |
| By-hand press | `prepareMutationBody`: `requireNothingWaiting`, `applyLineStockHold` | `deriveStoredDecimals` (`MODULE_POSTED_AMOUNT_FROZEN`); compile forces the edit guard (`freeze`, `draftOnly`) |
| Approved move request | the same press; a decline through `releaseLineStockHoldsOnDecline` | same |
| Approved staged change | applied through the gateway as an edit: same checks | same |
| Linked move | `#runLinkedMove` prepares through the same function | compile refuses a posting move as a step; no move reaches or leaves a posted state |
| Workflow action | enters the operation gateway: same | same |
| Calculation | runs inside the same preparation; **M2, M3** | `rederiveAfterLogicBlocks` refuses; no move exists on a posted or issued document, so a calculation cannot run on one |
| Header change re-deriving lines | each line through `rederiveLine` as a line edit: refused under a hold | the one derive site |
| Totals refresh | header edit through the same preparation; not a line write | the one derive site, document read under lock |
| Line fill, template and raised lines (docgen) | each line prepared as a create: refused under a hold | parent guard and the derive site |
| Import, API | the operation gateway; the only INSERT and UPDATE of an owner-built table outside it are the slip writers below (census `test/architecture/record-state-writers.test.ts`, re-grepped) | same |
| Take and Put back (draft step, posting kernel) | the hold's own writers: `planLineStockHoldRelief`, `applyLineStockHoldRelief`, `planLineStockPutBackHold` | the slip is posted by the engine only |
| Booking, progress | move no owner-built record's state; a progress-bound move is an ordinary press | not applicable |
| Open-item core, document stock, settlement, purchasing, fulfilment | cannot be a hold's record: a hold needs generic moves, an open item allows none | their own engines |
| **Customer Decide (0127)** | **none: H1** | not applicable (refuses posting moves) |
| Migrations 0193 to 0203 | add no writer of a run-time table (grepped) | same |

### 6. The second approver (forked reader)

No route found. Self as subject is refused three times for naming (`staff_reviewer_authority`, `staff_reviewer_target`, `staff_consume_reviewer`) and once for a role assignment (`staff_membership_authority`, 0118:70), each re-read at consume. A role naming an explicit-only permission cannot be assigned by someone who does not hold it (`staff_membership_within_ceiling`, 0118:109-122), cannot be composed by someone who does not hold every permission in it (0195:79-91), and its author cannot approve it (0092:25-26); roles' "all" never includes the explicit set. Eligibility gives no power to name approvers (owner role only) and none over role grants. Work made before being named approver is still the maker's at decision time. Move approvals keep their own requester check and do not read eligibility. Direct table writes are closed (forced RLS, revoked functions). Findings: M4, L5 to L7.

## Not checked

- Nothing was run: no suite, control, replay or snapshot. H1 and M1 to M5 are by reading; each asks for a PostgreSQL case that would prove it.
- H1's exact reach in Customize: whether today's customer-link form can offer a hold or release move was not traced through the form, only through apply's and compile's refusals, which do not stop it.
- M2 and M3: I did not confirm that Customize lets an owner give a line's move argument fields or bind a calculation to a line type; the runtime and the compiled language allow both.
- A record that both holds stock and is a document-posting header (the engine's move into its posted step is no generic move, so the hold rules never see it as an ending). Probably not buildable; not traced.
- Whether a hold release inside a linked move's child invocation seals its transition rows correctly (L2's case would show it).
- Item 4: a take by a non-manager; a record with both a hold and the cost link; several slips, several lines or two records (all by reading, the test has one of each); whether the storage-target projection that `inventory_stock_plan` reads can be split by the release directory.
- Item 6: the AI-employee draft path's maker; whether a recorded approval survives the approver's removal before activation; the non-pilot `release-approval-service` path; re-enrolment of a deactivated approver; tenants that assigned an "all" role before 0202 keep sealed versions holding the bank and intercompany permissions (outside item 6).
- Approval image against line edits between request and decision (X30, main).
- Everything about posting rules, by instruction.

## Owner rulings

1. H1: refuse a customer decision on a move that holds or releases stock (recommended now), or teach the Decide door to hold and release (recommended as the next packet).
2. M2: refuse a hold move that sets a value the lines' quantities read (recommended, smallest), or hold after the lines are re-derived.
3. M5: a held stock journal whose record is archived stays held until the record is restored, with a message naming it (recommended), or is released without the record.
4. Lines added or raised while nothing is held (item 3): keep and say so on the hold card (recommended, one sentence), or hold on the line write, or refuse line writes in a holding step.
5. L4: schedule APPROVAL-COMPOSES-1 follow-up i before the "cancels the record" box on a new action is shown for types with take steps, or accept the compile refusal.
6. L5: reword the second approver's terms, or add a maker check to workflow retry and cancel.
7. Out of scope, noted only: the fetch moved `packet/CANCEL-EFFECTS-1` and `packet/COST-OBJECT-SOURCES-2`; neither is in this batch and neither was read.
