# GUARD-WITNESS-1: prove that a move that must wait really waits, before a design can go live

Design only, no product code. Read on 2026-12-22 at `packet/BATCH-251L` `cacd284d7`; every line number is from there. Nothing was run. Every number of seconds is worked out from earlier measurements and marked so.
Short names: RVS = `packages/postgres-provider/src/release-verification-service.ts`; MRI = `packages/postgres-provider/src/module-runtime-interpreter.ts`; PROJ = `packages/compiler/src/projections.ts`; LSR = `packages/postgres-provider/src/linked-step-runner.ts`; CS = `packages/postgres-provider/src/customization-service.ts`.
A **guard** is a rule on a move: "Start waits for the linked Fabrication to be Done". The **refusal half** is a record that must be stopped; the **pass half** is one that must get through.

## 1. What exists today

**The gap is real, in two places.**
- `assertFormulaScenarioCoverage` (RVS:1828-1838) filters every move out of the list of rules that need an example.
- The compiler never makes an example for a guard: `packages/compiler/src/formula-validation-plan.ts:148` ends with `continue`, so no scenario exists either.

Nobody is told. Today only the reader rung and two test files stand behind a guard. The base app has no guard, so only customised designs are affected.

**What a guard may ask** (`packages/canonical-model/src/formula-validation-bindings.ts:706-1285`): fields of the record; one linked record's field or stage; a file being present; the business date; all, any, not. Only TRUE passes; an empty link or blank value refuses. Every action into the guarded stage must be bound. Only record types moved solely by ordinary actions may be guarded (`packages/compiler/src/workflows.ts:206`). `guardMove` writes one shape of this, `linkedIn`.

**How it runs** (MRI:7432-7540), inside the move's own transaction: approval, then "is it in the right stage", then frozen values, then the guard on the stored, locked row, then the write. False, unknown, unreadable and malformed give one code, `MODULE_TRANSITION_GUARD_REFUSED`, with the rule's ID as subject.

**What reading found that the owed note does not say**
1. **An approval hides the guard.** It is asked first (MRI:7432), so a move with both answers "needs an approval" and the guard is never reached. I found nothing in the compiler that refuses the pair.
2. **A passing move would be the first real move the verifier makes** (the approval and linked-step witnesses stop before the write, RVS:3246, 3328). What it leaves behind matters: a line can be archived only while its header may still be edited (MRI:8903, 9385). A careless witness would refuse a sound design at clean-up.
3. **The present example finder is not enough.** It knows no stages, treats "not false" as passing (`packages/compiler/src/formula-validation-witness.ts:150`), and gives no useful values when the linked field stands on the left (`formula-validation-examples.ts:28`, `collectBounds`).
4. **The approver has no channel for "not checked".** The two recorded reasons for not running a check (ADR-0033) are shown on no page. What the approver signs is the review text, made when the change is drafted (CS:3588-3602), before any check runs.

**Good news for safety:** at go-live all earlier record events of a watched type are settled as "before activation" (`0070:413-416`, no filter on kind), and an event of a design that is not live starts nothing (`workflow-consumer.ts`, `claimRecordCreations`). So a witness move starts no workflow that listens for moves.

## 2. Options

**A. Examples planned by the compiler, run by the verifier (chosen).** The compiler works out, from the declaration alone, the records and the moves; the verifier only carries them out.
- Costs: a planner, a new scenario kind, a new compiler profile version.
- Could break: publishing, if the planner promises an example the program cannot carry out.
- Goes wrong when: a stage is reached only by posting or stock. The planner must say so and not promise it.

**B. The verifier searches for examples while it runs, and writes "not checked" when it fails.**
- Costs: less compiler work. Could break: the meaning of evidence.
- Goes wrong when: a guard is truly broken. The pass fails, the verifier calls it "could not build", and the fault is hidden behind a polite sentence. Rejected.

**C. Ask only the rule evaluator, without moving a record.**
- Costs: almost nothing in seconds. Could break: nothing.
- Goes wrong when: the evaluator is right but the move never calls it (exactly the control `x3-guard-skipped-on-move`), or the linked read is refused. Rejected as the proof; the planner uses the evaluator only to choose examples.

## 3. Decision

**Build A. One scenario, `guardWitness`, for each guarded move.** Two buttons into one stage are two moves, each with its own.

**What one scenario does**
1. For each guard on the move: a record in the right stage where that guard is FALSE and all others are TRUE. The move must be refused with the guard code, that rule's ID, and the stored row and its number of change records unchanged.
2. One record where all guards are TRUE. The move must succeed, the stage must be the new one, the revision one higher, with one new change record.
3. Where possible it is **the same record**: try Start while the Fabrication is Open (refused), finish the Fabrication, try again (passes). Only the guarded fact changed, so the guard is the cause; it is also cheaper.
4. A linked record in the wrong stage is preferred. An empty link is used only when nothing else can be FALSE, because it proves less.

No tenant script and no tenant text is run; the recipe holds only IDs, plain values and the names of moves.

**The two halves are judged apart**, because the harms differ. A guard that never stops is silent. A guard that never lets go is noticed at once.

| Situation | What happens |
|---|---|
| Both halves planned and both behave | Checked. No sentence |
| A planned half misbehaves, for any reason | **Release refused**, naming the rule and the half. Never downgraded to "not checked" |
| Only the refusal half can be built | It runs. Approver reads: "Checked that Deliver on Job is refused without the photo. Not checked: that it is allowed once the photo is there (a check cannot add a file)." |
| Neither half can be built | Nothing runs. Approver reads: "Not checked: whether Complete on Delivery waits for the Visit, because a person must confirm this action on the page." |
| All conditions are stages, every combination tried, and it can never refuse or never pass | **Refused at drafting**: "This rule never stops anything" or "This rule can never be met". (All stages listed on an optional link is still a real rule: it asks for a link.) |

**The compiler decides what can be built, before anything runs.** The sentence is part of the review text, so the approver's signature covers it. New or changed guards get their own sentence; guards already live and not fully checked get one shared line on every review. Approval stays possible: blocking would forbid the photo and signature rules owners need.

**What the first slice can and cannot build**

| Guard or move | Refusal | Pass |
|---|---|---|
| Linked stage reached by ordinary actions (`guardMove`); own fields; linked field values; business date | yes | yes |
| Linked stage reached only by posting, stock or booking ("bill waits for the slip to be Taken") | yes | no |
| File present; later `signed` (packet SIGNED-MOVE-1 of RENTAL-JOURNEY-1) | yes | no |
| A line whose header must be past editing | yes | no, the line could not be cleared |
| The move also posts or gives back a booking | yes | no |
| The move also needs an approval | slice 3 | slice 3 |
| The move holds or takes stock; does a linked step (a person must confirm on the page); from-stage not reachable; record type has no ordinary create | no | no |

**"Plain move" is a closed list**: an ordinary move whose only condition is its from-stage, with no approval, linked step, posting, progress, stock, booking or customer decision; entered values allowed only if no rule reads them. An unknown property means not plain. A record is walked at most 6 plain moves to a stage. A guard on the way must already be TRUE. Beyond that it is "not built", decided by the compiler.
**Nothing is moved that cannot be cleared:** the planner checks the archive condition of every record it creates, header included, against the stages they end in.

**No third reason in ADR-0033.** The plan holds only examples that run, as for stage fields today (PROJ:3487-3504). A check before the run plans again from the same definition and refuses if one scenario is missing, extra, different, or handed to the "derived" list. So there is no collision with "carried" in PREPARE-SPEED-1 slice 3.

**Compiler profile.** The plan is part of a release's fingerprint. Adding scenarios without a version would make recorded designs that hold a guard impossible to rebuild (ADR-0047). So: profile v5, adopted in the same slice (one lineage entry). A draft keeps its parent's profile, so a business on v4 gets the sentence "Not checked: this app was installed before this check existed; it starts with the next platform update."

**Seconds (derived).** 1,143 scenarios took 42.4 s, about 37 ms each with nearly three records, so about 13 ms per write; clean-up about 15 ms per record on one worker, about 6 ms on three. A linked-stage guard needs 5 to 7 writes and leaves 2 to 4 records: **about 0.08 to 0.12 s per guarded move**, so ten cost about 1 s of the 48. A guard with a longer walk may cost 0.2 s. Target: at most 2 s for ten.

**OWNER:** nothing to decide. Nobody gets access and no limit changes.

### The control `linked-move-atomic`
**What it does today:** it turns the permission refusal at LSR:858 into "moved". The linked record's write is never tried, and it dies in M-T7 with "Missing expected rejection", the same test and message as `linked-move-permission`. It certifies "a denial is raised", not "both or neither".

**What does not work:** committing in the middle, or running `#runLinkedMove` on a second connection. Each move writes an event that must be sealed by its evidence in the same transaction (deferred key, `0070:22-23`). The commit fails for that reason, which proves nothing about the code that joins the two moves.

**The genuine ones, each a single place in a single file (the runner takes only that):**
1. `linked-move-own-transaction`: in MRI:2860, the hook `run` calls `this.#executeOperation(...)` for the linked record's own move instead of `this.#runLinkedMove(client, ...)`, with the same definition, release and reviewed revision and a new key, and returns `null` as its command. The linked move is then a complete command of its own, with its own evidence, and commits first. Must go red: **M-T17** (delivery fails at commit) on "the visit moved although the delivery rolled back". Locks traced: the live-release row and the permission epoch are held in shared mode, and the linked row is not locked on this branch, so it should not hang.
2. `linked-move-refusal-swallowed`: in the `catch` at LSR:864-877, return `{ outcome: 'moved', command: null, ... }` instead of raising. The delivery is already written and the linked move was really tried and refused by its own rule. Must go red: a new test **M-T18** that first records the outcome, then compares both stored stages: "the delivery completed although the visit stayed".

Rename the present one `linked-move-denial-raises`, with an honest claim. Neither new one has been run; if number 1 dies on anything but its state sentence, it is not proof.

## 4. BUILD BRIEF

Base: `main` once batch 251 is on it. RVS is a Critical path: a Critical read is owed. **No migration, no permission, no grant** in any slice.

### Slice 1: GUARD-WITNESS-1A (smallest useful: stages and fields, both halves, and the sentence)
- **New** `packages/compiler/src/guard-witness.ts`: `planGuardWitnesses(revision, bindings, storage)` returns, per guarded move, `{operationId, ruleIds, refusals, pass, notBuilt}`; helpers `plainMove`, `pathToState`, `archivableAt`. Pure, same input gives same output, at most 512 combinations as today.
- `formula-validation-examples.ts`: values around a literal when the linked field is on the left. `formula-validation-witness.ts`: export a strict evaluation (TRUE, FALSE, unknown). The write-rule examples must stay byte for byte the same.
- `formula-validation-plan.ts:148`: the two drafting refusals. Do **not** put guard examples in `witnesses`: that list feeds ordinary creates and mints `formulaValidation` scenarios.
- PROJ `verificationPlanPayload` (3394): emit `guardWitness`, only from profile v5; pass the profile and storage in. `packages/compiler/src/verification.ts:15`: the kind. `packages/compiler/src/protocol.ts`, `compiler.ts:295`: cut and adopt v5; append one release lineage entry; one paragraph each in ADR-0047's list and ADR-0033.
- **New** `packages/postgres-provider/src/guard-witness-runner.ts`: the steps of section 3, given `create`, `invoke`, `image` and `reject` from the executor. RVS gets only: the `case` in `execute` (2119), a small `#guardWitness`, and `assertGuardWitnessCoverage` in place of the filter at 1828. Records stay in `#createdRecords`, so clean-up and leftovers need no change.
- `packages/customization/src/render.ts` (1664): the sentences, from the same planner. Plain labels, no IDs.
- Tests: new `test/unit/guard-witness-plan.test.ts` (every row of the "can build" table) and `test/postgres/guard-witness.test.ts` (own shard, `LINEAGE_INSTALL_VOLUME`). Faults are planted by wrapping the executor handed to `executeSemanticCandidateWithExecutor` (RVS:714), so no product switch is needed: guard refusal turned into success; always refused; refused by another rule; refused but the row changed. Each must refuse the release.
- One more test: a live workflow with a **condition** on the guarded stage starts nothing for the witness's record. If it does start, moves into a stage a live condition reads become "not built", with a sentence.

### Slice 2: LINKED-MOVE-ATOMIC-1 (tests only, can be built beside slice 1)
- `test/evidence/LINKED-MOVE-REDO-1.expected-red.json`, `test/postgres/linked-step-move.test.ts` (M-T18), one line in the packet record. Uses the text of MRI and LSR but changes neither.

### Slice 3: GUARD-WITNESS-1B (approval beside a guard)
- MRI:7432-7453: when the approval is missing and the move has guards, evaluate them too and put `guardAnswer` (holds, or the refusing rule's ID) in the details of the same `MODULE_MOVE_APPROVAL_REQUIRED` refusal. Code, words and order for people stay; the approval is still never skipped. The page must not show the detail (add a test).
- The scenario then expects that refusal in both halves, with the right answer in each. This proves the rule's answer on that move, not the stop after a real decision; `test/postgres/x30-approval-block.test.ts` gets one case for that (approved, guard FALSE, still refused).

### Slice 4: GUARD-WITNESS-1C (only if journeys show many "not checked" lines)
- Pass half for file guards, by publishing a small file through the ordinary upload path; and lines under a moved header, if a safe clear exists. Decide after counting real designs.

### Rules to keep
No verification-only branch in the program people use; no retry of a refusal; evidence only after clean-up; one planner for plan, coverage check and sentence; no industry word; the assistant may draft every guard a person can; nothing in the old checks is removed.

### Expected-red controls

| Control removes | Must go red |
|---|---|
| the emission of `guardWitness` | coverage check: the release is refused as missing a guard example |
| the coverage check (old filter back) | a plan with one guard scenario taken out must be refused |
| the refusal half's "must fail" | planted fault: guard refusal turned into success |
| the comparison of the rule's ID | planted fault: refused by another rule |
| the before and after row image | planted fault: refused but changed |
| the pass half's stage and revision check | planted fault: "succeeded" without a move |
| raising on a misbehaving pass (returns "not checked" instead) | planted fault: always refused |
| TRUE-only in the planner | unit: a blank value must not count as passing |
| the archive check in the planner | the line-under-moved-header design must still publish |
| the "not checked" sentence | the photo guard's review text must hold it, and the signed digest must cover it |

**Older controls die earlier now.** `x3-guard-skipped-on-move`, probably `x3-unknown-passes` and `guard-move-binds`, stop at publishing instead of in their named tests. Run all of X3-GUARDED-MOVES, CROSS-RECORD-RULES-S1 and the linked-move files again, and declare again what each really breaks. Do not loosen a kill to make it pass.

### Clicked journey
On the Customize screen (the form exists: `apps/web/src/customize-screen.ts:1153`): make Fabrication (Open, In progress, Done) and Assembly (Planned, Started) with a link; add "Start waits for Fabrication to be Done"; the review shows no "not checked" line; approve, live. Open an Assembly, press Start, read the refusal; finish the Fabrication; Start works. Then a photo rule on another move: the review shows its "Not checked" line above the approve button. At the end no test record is in any list.
Through "Send for review" a guard cannot be sent yet: CS:528 admits only a field, a set or a staff role. That is a separate packet after APPROVAL-ADMIT-1, using its named list; it is not part of this one.

### At the same time?
Slices 1 and 2 share no file. Slice 3 follows slice 1. PREPARE-SPEED-1 slices 1 and 2 also edit RVS: one after the other, either order; the new kind stays in the company's own environment until that design's list names it, which is safe because it needs only ordinary creates and moves. SIGNED-MOVE-1 also edits `render.ts` and the rule binder: whichever lands second adds the `signed` row to the planner. APPROVAL-FORM-2 can run beside slice 1.

## 5. What reading could not settle
- The real seconds. Measure ten guarded moves on a quiet machine, three runs before and three after.
- Whether a live **condition** workflow can see a witness record in the seconds before it is cleared. Creates have the same question today; a moved record makes it more likely. Slice 1 has the test.
- Whether releases with a quantity-unit example, which use the real permissions of the business (RVS:660), allow the guard's linked read in the test company. The approval witness already needs the move's permission there, and clean-up already reads; one combined test must show it.
- Whether some frozen or issued stage stops a header itself from being archived in a way the compiled archive condition does not show. The planner should treat a record type with freezing rules as "pass half not built" until a test shows otherwise.
- Whether the two new atomicity controls die on their state sentence. They were traced, not run.
- How many real designs will show "not checked". Count them in the repair, distribution and rental journeys before slice 4.
