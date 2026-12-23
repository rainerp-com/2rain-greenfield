You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/POSTED-FREEZE-1 from origin/packet/CALCULATIONS-JOINT-1 at a4c0c7efd (code accepted; it contains batch 245). Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: POSTED-FREEZE-1. TOPIC: once a document is issued or posted, no value that was billed or posted can change, on any route. Critical: money.
PROVE IT FIRST. The review below (finding B1) says, by reading only, that after an invoice is issued a plain value on an invoice line can still change through the line's own move and through an approved line change, because formulas are frozen and plain values are not. Write the PostgreSQL case for each door first and record what really happens (a ledger rule, a period lock or an existing refusal may already stop it). If neither door is open, record the proof, keep the tests and go to part 2.
ORCHESTRATOR RULINGS (final):
 1. Every value that a posting, an open item, an invoice or a billing amount was computed from, typed or calculated or linked, is frozen from issue or posting on, on EVERY route: a person's edit, a line's own move, a typed move argument, a calculation that sets a value, an approved request, a linked move, import, API, an AI proposal, workflow, archive and restore. Refuse by the field's name with a sentence that says how to correct it (void and reissue, or a credit, whichever the platform offers). Values that were never billed or posted (notes, references, a delivery date) stay as editable as today.
 2. Derive which values are protected from the published posting and billing declarations, once, in one place that every writer uses. No list of field names, no per-type code.
 3. A totals refresh (finding F1) does not obey the header's edit state or its change approval: a correct line move or an approved line change must not fail only because the header is not editable. It does obey rule 1: if the refreshed total is a posted or billed value, the line write itself is refused before it starts.
Then fix F2 (the refusal tells the person to save the record first), F3 (the approval check holds the same refusal as Customize, so the two unsafe shapes cannot be approved) and F4 (the calculation drafter is told the rule).
Trace the eleven executor files that write record rows outside the interpreter, which the review did not check, and list each with how the freeze applies to it.
CONTROLS: a posted line amount changed by a line move; the same by an approved line change; the same by a calculation; a totals refresh changing a posted total; and one proving that an unbilled value can still be edited.
Parallel lanes to stay clear of: CANCEL-EFFECTS-1, HOLD-EDIT-1, COST-OBJECT-SOURCES-2, OWNER-JOURNEYS-3, STAFF-DRAFTS-1, PUBLISH-SPEED-3-CLEANUP, FIXED-ASSETS-WIRING-1, SHARED-RECORD-TYPE-1.

===== REVIEW OF CALCULATIONS-JOINT-1 =====
VERDICT: ACCEPT a4c0c7efdd9908e32a9ca427f6b904660e973d9f

Independent Critical read of origin/packet/CALCULATIONS-JOINT-1 at a4c0c7efd (fetched at the start and at the end: the tip did not move). Read-only in /home/rvham/2rain-fix242: git show/diff/log only. Nothing was run: no pnpm, no tests, no PostgreSQL, no hosted run. Every scenario below is BY READING, NOT RUN; every "green" is the lane's claim. Line numbers are at the tip. MRI = `packages/postgres-provider/src/module-runtime-interpreter.ts`, LT = `packages/canonical-model/src/line-totals.ts`, LBU = `packages/canonical-model/src/logic-block-use.ts`.

Read: the joint fixes 943a70fee..360053360 (production diff in full), the merge 31d59c529 against BOTH parents (remerge-diff of production files; every file changed on both sides since the merge base 056e32636 classified; a line-level "added by one side, absent from the merge" sweep over all 52 of them), the 13 commits after the merge (production diff in full), and every derive / refresh / posted-check site of the interpreter at the tip.

Why ACCEPT: in the code this packet wrote or merged I found no route on which a stored derived value is left stale or wrong, and no posted FORMULA that can be rewritten. The merge lost nothing from either side. Integration finding R1 is solved. The controls are genuine. What is open:
- B1: a probable silent defect that is OLDER than this packet (a line of an issued invoice can still be written by two doors). Not charged to the verdict; it needs one test and an owner ruling, and it is the honest answer to task item 6.
- F1, F2: two loud refusals that leave the person with nothing to do or nothing said. Small fixes; they can ride with the record commit.
- Section 8: the evidence the record must show. The ACCEPT is for the code at this SHA, NOT a statement that the gates are green.

## 1. Findings

### B1 (probable SILENT, on the base, not this packet's): a line of an ISSUED invoice can still be written through two doors, and only formulas are frozen there

This is the answer to "can a value a calculation sets be a posted or billed amount, and change after posting" (task item 6).

Can it be a billed amount: YES. `logicBlockTargetProblem` (LBU 166-256) refuses the state, assigned numbers, formulas, resolved values and quantity outputs, nothing else. A calculation may set a plain field that is an invoice line's amount (`lines.amountFieldId`), an unlined item's amount, a posting role's source field, a percent off, or the price a collect reads.

What is closed after posting or issue (checked):
- The header: no generic transition exists on an open item's machine, and update/archive/restore are draft-only (`open-item.ts:1198-1238`); a posted document has no transition into or out of its posted state and every edit is refused outside the initial state (`document-posting.ts:518-547`). The precondition is judged on the stored row (MRI 6843), so a calculation's value cannot talk its way past it. The posting and open-item cores run no calculation (not create/update/transition effects, MRI 5513-5518).
- An ordinary line edit, archive or create under it: the parent guard (MRI 8159-8170), asserted in `line-pricing-posting.test.ts:358-376`.
- Every stored formula: `MODULE_POSTED_AMOUNT_FROZEN` (MRI 5015, 5770).
- Lines of a POSTED document moving by themselves: a line moves only while its header is in a state with an outgoing transition (`line-rows.ts:102-117`); the posted state has none.
- The recognition schedule: frozen at issue (`open-item-capability-executor.ts`, "the frozen schedule the digest covers"), so later line dates do not move it.

What is NOT closed, by reading:
1. A line's own move, under an ISSUED open item. The open-item binder assumes "the draft-only header guard freezes [lines] at issue" (`open-item.ts:1138-1143`), but a line's own move is not judged by that guard: it is judged by "the header is in a state with an outgoing transition" (MRI 8226-8240, `line-rows.ts:102-117`), which for an invoice includes open and partially settled. Customize can put stages on any tenant line table (`packages/customization/src/apply/lifecycle.ts:368-404`: no refusal for an invoice's lines). A move argument may be any plain field: the protected set is formulas, quantity entries, numbers, create-only fields and the core-written HEADER fields (`packages/compiler/src/move-approvals.ts:150-185`), not a line's amount or price.
2. An approved change on a line. A change approval may name any header state but the first (`move-approval.ts:421-437`); when the decided change is applied the header's guard on the line is dropped for that write (MRI 8163-8170). Nothing excludes the issued or posted states.

On both doors a formula is still frozen, so on the usual invoice (Amount = quantity x price) a new price is refused by name. A PLAIN value is written. Scenario (door 1): an invoice type whose line Amount is typed or set by a calculation, lines with stages. Invoice issued at 1,000. The owner approves a new version of the pricing calculation. Someone presses the line's "Delivered" move, which asks for a date: the calculation runs (MRI 5536-5545 skips only a move WITHOUT arguments) and stores Amount 900. The invoice total, balance and journal still say 1,000. No message. A move argument that IS the amount does the same with no calculation, which is why this is the base's defect and not this packet's.

Not confirmed: I did not build the type, and I did not trace whether some other check (a period lock, a rule) happens to stop it. One PostgreSQL case settles it.

Smallest fix, if the case goes red: (a) for a line whose header is an open item, admit the line's own move only in the item's draft state (one filter in `lineTransitionGuards`), and refuse a change approval whose states include an issued or posted state; or (b) the owner ruling in section 11: on a posted or issued document and its lines, refuse ANY write that changes a value the posting or the item reads, typed or calculated. Next packet; not a blocker for using this branch as a base, because nothing built on it widens the door.

### F1 (MEDIUM, loud, nothing the person can do): the totals refresh runs the header's EDIT gate, so a line move or an approved line change is refused in exactly the states where the line is allowed and the header is not

Where: `refreshStoredTotals` prepares the header through its own update action (MRI 5320-5333), which runs the update's state precondition (MRI 6843, 6883) and its change-approval gate (MRI 6808-6831; outside an applied change the gate answers `required`, `move-approval.ts:421`).

For an ordinary line EDIT this costs nothing: the line's own guard is the same header state. It bites where the platform deliberately lets the line change while the header cannot:
- A line's own move (LINE-ROWS-1). Work order editable only in Draft; tasks have stages; the work order stores `Hours done = sum of the hours of its Done tasks` (the very shape `linked-step-move-controls.test.ts` now tests, on a header WITHOUT a lifecycle). With the work order In progress, pressing Finish on a task changes the total, the refresh hits "the precondition does not hold", and the move is refused. The person cannot save the header either. Every Finish is refused until the header is moved back to Draft, if it can be.
- An approved change on a line, header in an approval state: the decided line change is applied, the refresh of the header is "an edit that needs approval", and the whole application is refused. It can never be applied while it changes a stored total.
- Since bb0ab77a6 the stepped move runs the same refresh (MRI 3272-3288), so A's whole move is refused the same way when B is such a line.

This is UC2 ruling 3 as written ("a header whose edit is refused in its state refuses the line write by that refusal"), so it needs a ruling, not just a patch. Recommended: a totals refresh is the platform keeping a derived value current, not a person's edit; the line's own guard has already admitted the write. Under `input.totalsOnly`, skip the header update's state precondition and change-approval gate (two conditions in `prepareMutationOnClient`); keep validations, invariants and the posted rule (a posted header is already left alone, MRI 4944). One PostgreSQL case (Finish on a task of an In-progress work order with a stored Done total) and one control. If the ruling is to keep the refusal, the bind must refuse a stored total whose lines have their own stages or an approval, by name, so the owner hears it instead of the clerk.

### F2 (MEDIUM, loud, way forward not shown): after a calculation is added or changed, line writes on older records are refused and the message does not say "save the record"

Where: the M5 refusal, MRI 5337-5347: "A change of this record's lines would make a calculation change a value the lines read."

Scenario: an Order stores `Lines total`; its lines read the order's `Markup`. The owner approves a calculation that reads `Tier` and sets `Markup` (approvable: it reads nothing computed from a total, LBU 420-422). Orders saved BEFORE the approval hold the old Markup. A clerk edits a line price on one: the refresh runs the header's calculations, the calculation gives a new Markup, the whole line write is refused. Every total-changing line write on every older order is refused until someone opens the order and saves it (the save runs the calculation and re-derives the lines, MRI 2386-2401). The refusal is right; the clerk is not told the one step that clears it.

Smallest fix: the message. "Save the record itself first (its calculation gives a new value its lines read), then change its lines." The sibling message at MRI 5058 should name the action too. (If F1's header is not editable in that state, F2 has no way forward either; fix F1 first.)

### F3 (LOW, latent): three paths are safe only because Customize drafting refuses the state as a calculation input

A move without arguments runs no calculation today because no calculation can read the state: Customize refuses the binding (`CUSTOMIZE_TARGET_NOT_FOUND`, asserted in `test/postgres/logic-block-formula.test.ts:260-265`). That refusal lives in the Customize apply path only. The draft/approval re-check `logicBlockUseIssues` does not hold it: `logicBlockUseFieldProblem` admits a text port on any choice field (LBU 71-74), and the runtime is written to run such a block (MRI 5536-5545, 5580-5584). If the binding is ever admitted, silently:
- the stepped move does not re-derive B's lines: by hand a move whose calculation set header fields re-derives them (MRI 2386-2401); `#runLinkedMove` calls `refreshHeaderTotals` only (MRI 3272-3288);
- `rederiveAfterLogicBlocks` on a no-argument move recomputes a formula of a set field and a link with today's linked value (MRI 5695-5707) beside the record's older copies (no outer derive ran, MRI 4857-4862). This is SL r5's M4c for the no-argument move; the record's "it runs no calculation" is true only because of the drafting refusal and should say so.

Smallest fix: in `logicBlockUseIssues` refuse an input bound to a machine's state field (the catalog has `effect.stateFieldId`, LBU 126), so draft, approval and compile all hold it. Or delete the fallbacks, as SL r3 item 6 asked.

### F4 (LOW): the calculation drafter is not told the new calculation rule

The formula drafter is told (`packages/customization/src/derived-value.ts:307`: "A stored value is never computed from both a total of its lines and a linked record's value ..."). The calculation drafter is not: `packages/customization/src/ai-draft-kinds.ts:553-556` (saveLogicBlock) has no sentence for "a calculation that reads a value computed from the record's lines may not set a value the lines read, nor one a formula reads together with a linked record". It learns it from the refusal. Add one sentence.

### F5 (LOW, one line each)
- LBU 433-438: draft/approval counts ANY path as "a linked record's value"; the runtime only a `reference` link (MRI 5047-5054). A record that is itself a line, with a formula reading its own header, is refused at approval with the words "linked record" though the runtime would take it. Loud, has a way forward; align the test or the words.
- `packages/canonical-model/src/header-reads.ts:58-63`: the comment says rung 128; the constant used is 135 (128 is now line pricing).
- `joint-verification-arranges-fixed-unit` declares the failure text "Unavailable": true but broad; name the refusal code.
- LT 4490-4503: the "from a total" closure follows expression operands, not a priced line's pricing inputs (`derivedOperandsChanged` does, LT 1463-1465). I found no way to build the shape; say so in the record or add the inputs.

## 2. The invariant, route by route (task item 1)

Scope of this table: the generic record writers, which are the only ones this packet and the merge touched. The platform's own writers are listed after it.

| Route | Holds? | Evidence |
|---|---|---|
| create / edit by a person, API, import, workflow | yes | all enter `#executeOperation`: derive (MRI 2279) -> prepare (2312) -> write -> `rederiveHeaderLines` (2386) -> `refreshOwnTotals` (2418) -> `refreshHeaderTotals` (2455, every effect kind) |
| approved request | values right; can be refused, F1 | the same update through `gateChangeApproval` (MRI 6808-6840) |
| line create / edit / archive / restore | yes | `refreshHeaderTotals` MRI 2455 is unconditional; restore re-reads its header first (2402-2412) |
| line's own move, by hand or stepped | values right; can be refused, F1 | MRI 2455; stepped: 3272-3288 with B's own request and definition; control `joint-linked-move-refreshes-totals` |
| stepped move of a header | yes today | no calculation can run on it (F3) |
| totals refresh (first derive, derive inside the preparation, quantity redo, block re-derive) | yes | `totalsOnly` reaches all four: MRI 5317, 6564, 6667, 5741; `MutationInput.totalsOnly` is set only at 5329 |
| header re-derive of a line with a quantity entry (the base defect, M6) | yes | MRI 6551-6565 `keepPatched: true`; walked SL r5 section 3 (Factor 2->3, Quantity 8->4): the second pass keeps Net 30 and recomputes Extended 30 x 4 = 120 |
| calculation sets an entered quantity, unit, or price per entered unit | yes | MRI 6590-6671; the price joined after the merge (6597-6599), control `joint-entered-price-converted-again` |
| calculation sets a pricing input (percent off) | yes | re-priced or refused by name, MRI 5752-5755; the cycle check sees pricing inputs, LBU 301-304 |
| line fill, template lines, raised lines, bill and collect lines, progress source lines, open-item lines under a STORED total | refused at bind | LT 2312-2349. Collect: the generation's source is the invoice it is pressed on, so `sourceEntityId === entityId` (LT 2324-2325) is the right key, and open-item lines are in `directlyWrittenEntityIds` anyway. Any generation kind that is neither bill nor collect is denied by default (LT 2326-2328) |
| money issue (the open-item core writes subtotal, total, applied, balance) | yes | a stored formula may not read a core-written figure (LT 3174) |
| a link set later | n/a | a link a formula reads may have no set-later operation, LT 2943-2955 |
| posted or issued record: formulas | frozen, loud | the derive reads the rules itself (MRI 4880-4887), refuses at 5015; block re-derive at 5770; lock and company predicate at 5416-5435 |
| posted or issued record: plain values on its lines | NOT closed (base) | B1 |

Writers of record rows: inside the interpreter I listed every caller of `insertRecord` / `updateRecord` / `executeMutationOnClient` (MRI 1759, 2338, 2576, 3253, 5349, 6214, 8049, 8150, 8188) and traced each. Outside it, eleven executor files write record rows directly (`document-stock`, `fulfillment-lifecycle`, `fulfillment-projections`, `goods-receipt`, `inventory-posting-service`, `line-stock-draft`, `open-item-capability-executor` (which holds `writeSuppliedDraft`, the collect's line writer), `purchasing-order-lifecycle`, `received-quantity-projection`, `settlement-capability-executor`, `stock-count-route`). None of them changed between the merge base and the tip except 17 lines of `open-item-capability-executor.ts` (a review sentence and a label). Migrations 0188-0199 write `platform.*` tables only (recognition, bank), no record rows. I did NOT trace which record fields those eleven write, nor re-prove that no stored formula may read one; that protection is the older bind refusals (LT 2940-2942, 3174, G13), not this packet.

## 3. M1 to M7 and the new refusals (task item 2)

- M1: one `DeriveOptions` object (MRI 4796-4814); every caller names its flag; no positional boolean left. M3: the redo passes `request.view` (6663).
- M2: both sides whole. M4a/M4b: MRI 5708-5733, 5770-5775. M4c: 5042-5061, called at 4971 and 5741. M5: 5337-5347 at the write, and `logicBlockTotalProblems` (LBU 377-447) at draft (`customization-service.ts:2619`) and at every approval (`:3431`) on the whole candidate, so a formula added LATER that makes an existing use bad is caught too. M6 and UC r5 A: 6551-6565, 5329.
- Can one route miss a refusal? The total refusals sit inside `refreshStoredTotals`, the one function the line write, the header's own refresh and the stepped move all use. FROZEN sits in both derive functions. I found no way round either.
- Can a correct record be refused with no way forward? Yes, two: F1 (nothing the person can do) and F2 (a way exists, not shown). FROZEN itself blocks nothing legitimate: issue, apply and void run no calculation.
- "A formula may not read both a total and a linked value": one site, LT 4483-4520, inside `bindLineTotals`, so the same check at draft, approval and compile, for Customize and the AI drafter. Any depth: the closure (4490-4503) follows the record's own chain; condition operands are walked (`derived-calculation.ts:230-231`). Through a calculation: refused at draft and approval (LBU 433-441) and at the write (MRI 5741, 4971). The message names the field and says what to do. The formula drafter is told; the calculation drafter is not (F4).

## 4. The merge of fix-245 (task item 3)

Nothing lost, by three checks.
1. Of the 52 files changed on both sides, 15 equal the joint parent and 12 equal fix-245. In each the other side's blob is an older version in the winner's history (fix-245 carried SANDBOXED-LOGIC-1 and the first UC2; the joint side their later versions), except `packages/customization/src/index.ts` and `test/postgres/universal-calculations.test.ts`, which I diffed: later lanes' exports, and a shard header.
2. Line sweep: for MRI and LT no line either side added since the merge base is absent from the merge, other than the two conflict lines the resolution rewrote (`['absentAs','pricing','totals','valueType']`, LT 469; the generation clause, LT 2320-2329). In the other mixed files the only absent lines are SANDBOXED-LOGIC-1 code its own second version replaced (clock deadline -> instruction budget; `setMemoryLimit` and `setMaxStackSize` are still set, `logic-block-isolate-worker.ts:157-160`) and regenerated lists.
3. `db/` is byte-identical to fix-245 (the joint side has no migration). `targets.ts`, `document-generation.ts`, `docgen-collect.ts` came from fix-245 alone; `posted-amounts.ts`, `customize-formula.ts` from the joint side alone. The Customize screen keeps the calculation, formula and collect routes (`apps/web/src/customize-screen.ts:651-658, 897-900, 1617-1623`). Rungs 134 and 135 do not collide. Every PostgreSQL test file carries one shard header; ci.yml, run-matrix.sh, package.json and the lock-observability pin all list shards 146 and 147. No timeout or budget changed. Shards whose estimates exceed 480 s are all single-file shards older than this branch.

One clean-merge hunk WAS wrong and the lane found it (20b0f2085, section 5). I looked for others of the kind (an evaluator caller that keys a linked value by field alone, a leftover `derived.frozen`, a derive site without the posted rules): none.

## 5. Integration finding R1 (task item 4): solved

- S1 (two links collide): linked values are keyed by link and field wherever the evaluator is fed: MRI 5927, 4956, 6066, 6120; `formula-text.ts:776`; and the collect press, `docgen-collect.ts:278-283, 312, 363` (20b0f2085; before it every collected price with a linked number came out blank and was refused, loud). Control `joint-collect-reads-link-by-key`.
- S2: `posted-amounts.ts:42-49, 88-101` reads the nested item bindings of every open-item binding shape at the tip (compared with the union at `open-item.ts:374-438`; fix-245 added no shape).
- S3, S4, company predicate: MRI 4880-4887, 5416-5435.
- Priced issued lines (d8670b76a): a test edit only, and a strengthening: one assertion became two (a re-price refused FROZEN by name; an edit that changes no amount refused by the line's guard).
- Fixed-unit release check (11df2cdb0, a4c0c7efd): `release-verification-service.ts:3289-3297` arranges more, refuses nothing new.
- Still owed in words: the batch record names UC2 as content with its review status (section 8).

## 6. Task item 6 in one paragraph

Yes, a calculation may set a value that is posted or billed (nothing in the target check knows about postings). After posting it cannot change through the header, an ordinary line write, any formula, or the cores. It can, by reading, change through a line's own move under an issued invoice and through an approved line change (B1): a plain value only, and a typed value can do the same, so the door is the base's. The record already lists "a value a calculation sets on a posted document is not frozen" as open for the owner; B1 says where that matters.

## 7. Controls (task item 5)

- All 4,253 expected-red entries in the tree have their `original` exactly once in the file they name, at the tip (scripted over every manifest).
- No entry was removed by the merge or after it. Entries that differ from fix-245 are the later versions the joint side already carried (SL1 -> SL2, UC2 rounds, two G16 re-points to the same call).
- Declared failure changed, both honest. (a) UC's `stored-total-refresh-reads-totals-only` now declares the M5 refusal, because with its protection removed M5 stops the write before the wrong discount is stored; alone it no longer proves totals-only. (b) The gap is closed: `joint-refresh-totals-only-unread-link` mutates the same call and is killed by a case whose linked header field no line reads (`calculations-joint-lanes.test.ts`, "a line write keeps a linked value no line reads"), on its own value assertion; `joint-prepare-keeps-totals-only` moved from the M5 text to that same assertion. That is what the old record's evidence-gap paragraph asked for.
- The ten controls added after the merge each remove exactly the named protection (read one by one). X12's four entries were re-pointed to `derived-chains-customize.test.ts`; the split moved 23 assertions and the new file has 23.
- Nothing weakened in the tests I read (`line-pricing-posting`, `linked-step-move-controls`, `calculations-joint*`, `derived-chains*`, `logic-block-customize`).

## 8. What the record must show before landing (pending, not defects)

The record at the tip is the pre-merge one (Status STOP, claim head 3c0a7f6d1). On the final SHA it must show:
1. Status off STOP, with the language-coverage gate's measured time and result after COVERAGE-RECURSION-1. There is no decisions file for UNIVERSAL-CALCULATIONS-2 or this packet; if the gate needs one, it is owed.
2. A full preflight (every step, `surface` and `ci-evidence` included) and full CI. Typecheck is the only thing behind several "loud if wrong" statements above.
3. The `expected-red validate` count (I count 4,253 entries).
4. Red-and-restored results for all 20 controls of this packet, and for the UC2 (33), SL2 (43), G16-LINKED-READS-S2, X12, RATED-SOURCES-1/2 and LINKED-MOVE controls that name MRI, LT, LBU or docgen-collect.
5. Green runs of the PostgreSQL files the old record lists as not run: `measured-entry` (its first derive changed), `universal-calculations`, `g16-linked-reads-s2`, the other logic-block files; plus `rated-sources*`, `line-pricing-posting`, `linked-step-move-controls`, `calculations-joint-lanes`, `-price`, `-release`.
6. The merge described (base 056e32636, what was kept from which side), UC2 named as content with its review status (R1's last line), and where batch finding R2 is being fixed.
7. A refreshed record-claim (base, head, changed paths); F1's ruling and F2's message if taken; the F3 sentence corrected.

## 9. Follow-ups (not blocking)

B1's test and ruling; F1 to F5; UC's C1 and C2 and SL's overflow-before-the-block item as their records list them; the lane's two release-verification notes (overflow on a chained header formula; the search-exclusion probe matching a short unit code by chance).

## 10. What I did not check

- Anything by running. Lock order, typecheck, shard times and every green are unverified by me. B1 and F1 are read, not seen.
- The eleven executor files that write record rows outside the interpreter (section 2), and whether a stock cost a calculation sets is copied onto the stock movement at posting or read again later.
- Whether a period lock or a rule would stop B1's line move; whether Customize offers a move with arguments on a line table.
- The sandbox, the approval flow and the Customize forms of SANDBOXED-LOGIC-2 beyond the merge sweep.
- The other lanes inside fix-245, and batch finding R2 (engine grants): outside this brief.
- `package.json` test lists and `reachability-producers.ts` line by line; `apps/web/release/app.compiled.json` and the release pins.
- `gateChangeApproval`'s body beyond its outcomes (F1's second case rests on `move-approval.ts:376-421`).

## 11. Owner rulings

1. B1 / task item 6: on a posted or issued document and its lines, is every value the posting or the item reads frozen, typed or calculated, on every route? Recommended yes; first the one test that shows whether the line-move door is buildable.
2. F1: does a totals refresh obey the header's edit state and edit approval? UC2 ruling 3 says yes; recommended no (the line's own guard already decided), or else refuse the shape when it is built.
3. None of the lane's own rulings looks wrong. "A total and a linked value are never read together, at any depth" is kept by the code as written.
