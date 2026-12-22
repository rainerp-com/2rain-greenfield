Verdict: REVISE
b9379cca4b864d99ccd19c1b900de28eb8f6d14d

Read against `origin/packet/BATCH-252` e2d195620. By reading only; nothing was run. The packet's repairs are sound. One new test line breaks an older control, and the record at this SHA is an unfinished draft. Both are small to close.

## Blocking

**B1 (medium). The new upgrade scene makes the older control `lost-reply-keeps-storage` fail for the wrong reason.**
- Where: `test/postgres/staff-approver-raise.test.ts:835-839`, the new assertion `preparedGenerations() === 1`, "the staging after a cut did not leave exactly one prepared generation".
- The control: `lost-reply-keeps-storage` in `test/evidence/STAFF-APPROVAL-MERGE-1.expected-red.json`. Its mutant changes `if (!namedByPreparation)` to `if (!namedByPreparation || generationId)` in `customization-service.ts`, so an upgrade whose decision was stored but whose reply was lost has its storage retired. It must die on "a staged upgrade whose reply was lost had its storage retired" (line 858).
- What happens now: under that mutant the `lostReply` pass expires the generation it has just stored, so 0 are PREPARED. The new line 835 comes first and fails with 0 against 1 and its own sentence. The runner compares the message with the declared one and rejects the control ("failed for a different reason than the one declared for it").
- Why it matters: this control guards against a decision waiting for approval that points at storage already thrown away. It is the kind of damage this packet exists to repair. Nobody would notice in time: the record's list for the orchestrator leaves the control out and says the other older controls were not run again.
- Fix: move the new count below the older assertion (after line 858), or drop it, since lines 819-828 already prove the cut generation is EXPIRED and line 858 that the staged one is PREPARED. Do not change the older control's expected sentence.
- Proof: run `lost-reply-keeps-storage` red and restored, run `upgrade-cut-storage-retired` again on the final file, and put both on the orchestrator's list. Of the 16 controls that run this file, I found no other that the new scene changes.

**B2 (medium, evidence). The record says "BUILT (gates green in lane)", but the results are not there.**
- Where: `docs/execution/packets/CONTROLS-MAIN-1.md` still holds the fill-in words `RESULT_UPGRADE` (line 23), `RESULT_SIX` (line 26), `RESULT_HALF` (line 33) and `GATES` (line 36). The commit before it is named "record draft, results pending".
- So at this SHA there is no measured result for the two new controls `upgrade-cut-storage-retired` and `linked-move-refusal-kept-half`, for test M-T18, for the claim that the three reds of item 6 are green on this base, or for any gate. The brief asks for every touched control red AND restored.
- The base line still says `0cf8313d3`; the branch has since merged `e2d195620`, which changes the storage code (`module-storage-materializer.ts`, migration 0223).
- Fix: fill in the real counts from the merged tree and correct the base. If a result is missing, the status must say so.

## What I checked, and it holds

- **No product file changed.** Nine files: two records, five evidence files, two PostgreSQL tests. The merge commit has no hand edit. No assertion, limit or expected sentence was removed or loosened; the tests only gain lines.
- **bank-reopen-permission: true break.** The void test reopens March as a person who holds only `bank_unreconcile`. The mutant asks for `bank_reconcile`, so that person is refused `ledger.unavailable`.
- **described-apply-dispatch, described-repairable-authority: true breaks.** Tests are made one per kind. `declarePermissionByName` and `declareLabourCost` are both `repairable: false`, so the inverted filter admits their codes; and both have their own apply, which the mutant replaces with the board's. Kinds and kills agree: 7 kinds, 7 kills; 6 for apply, because the mutant always picks the first kind, the board.
- **parent-relation-only-header-branch: caused by the mutation, but weak.** The change is still refused; another refusal answers first. The declared sentence "was admitted" is the test's own and is not what happened. The record says this plainly, and four stronger kills carry the claim. Accepted.
- **builder-review-interruption: now genuine.** The product stages storage in its own committed step, then the test stops the insert of the preparation. The next worker pass must expire the leftover. The mutant removes the worker's one call of `staff_review_generation_released`; all four values stay used, so it does not die on a parameter error. The test reads the stored states and needs `EXPIRED, PREPARED`. The old mutant touched `#retireGeneration`, which today serves only upgrades, so the explanation is right. `builder-pending-interrupted` still holds the UPDATE inside the function.
- **upgrade-cut-storage-retired: genuine by reading.** The leftover is really stored as PREPARED (asserted before the next pass), and the state is read by its own ID before anything else is judged.
- **linked-move-own-transaction: proves that both records commit together.** The mutant runs the linked move as its own command on its own connection. It commits, then the delivery fails at commit through a deferred trigger. M-T17 reads the stored stage and dies on "the visit moved although the delivery rolled back". This is the design's control, and it is the one that carries the claim.
- **linked-move-refusal-kept-half: genuine by reading, not measured.** Swallowing the refusal alone fails safe: `withModuleRuntimeRole` leaves the module role set after an error, so the first move cannot go on. The mutant therefore also puts role and action back. M-T18 compares both stored records first and judges the answer last.
- **linked-move-denial-raises: honest rename.** Same mutation, same kill. No other file uses the old name as a control.
- **Item 6: the explanation fits.** `edb8596e0` is on this branch and not in `b76ae8660`; it declares the two extra kills and makes the offered-again control remove both guards.
- Control names are unique. In the seven product files these controls mutate, the `original` text of every control occurs exactly once.

## Not blocking

- M-T18 repeats the setup of M-T6. It is needed because it judges the stored states before the error.
- M-T17 accepts any refusal of the confirm (`assert.rejects` without a reason). Older than this packet; the new control shows that the linked move is reached.
- `described-*` will be undeclared again with every new change kind. The record lists it.

## Join notes

- Any lane that adds a change kind must add its kills to both `described-*` controls.
- `customization-service.ts` and `module-runtime-interpreter.ts` are quoted as text by the new controls. The two linked-move controls quote the same `run:` hook; a lane that edits it must update both.
- Add `lost-reply-keeps-storage` to the orchestrator's run.

## Not verified

- No test, control, typecheck or lint was run. B1 is traced through the code and the runner, not reproduced.
- The measured results the record does give (2, 6, 7, 5 and 1 killed) are the lane's own.
- That M-T18's mutant really lets the delivery commit; only the run settles it.
- The GitHub logs named in the brief were not read.
