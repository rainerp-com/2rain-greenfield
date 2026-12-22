Verdict: REVISE
9ec5c0e5e164d19a40337733bd2599a07ae57845

Read: the packet's own commits `cacd284d7..acb279b80`, the two record commits, and the merge `e0244a392` of BATCH-251L `b242149d0` (no hand changes in it). By reading only; nothing was run.

The running part (both or neither, the person's right, a second press, chains) is sound. The blocking defect is in what the approver of a design is told.

## Blocking

**B1 (medium). Exchanging one linked move for another is signed as "No change a person would see."**
- Where: `packages/customization/src/render.ts:2852-2853` and `2928-2929`. `linkedStepSentences` compares steps by `stepId` only. The ID holds only the record type and the action (`packages/customization/src/apply/linked-step.ts:30-36, 85-96`), so taking a step off "Complete" and putting another linked move on "Complete" gives the same ID (`...linkedstep.custom_delivery_complete.move`). Both loops skip it, no other part of the renderer describes a changed move, and `render.ts:2147-2148` then writes the fallback sentence.
- Why it is this packet's: before it no form and no assistant draft could take a step off. Now the assistant can (`ai-draft.ts:1821-1826`), and inside one change set its list of targets is worked out again after each member (`ai-draft.ts:1702-1703`). So [take off, put on] in one set is accepted, and the texts lead there ("take it off first to change it").
- Scenario: Delivery "Complete" also does "Send out" on the linked Visit. The owner asks: "Completing a delivery should cancel the visit instead." The assistant drafts a set of two members. The text the approval is bound to reads "No change a person would see. Stored data: nothing changes." It goes live, and every Complete now cancels the Visit. The same happens when the exchange is between Hand over and Return, when only the link changes, or when a move with an approval is exchanged for one without.
- What softens it: for a change set the Customize draft page also shows a section for each member, and those are right. But the main text, the "Approved" page (`customize-screen.ts:1663`), the assistant's chat text and the stored `reviewed_diff` carry only the false sentence. The Decisions page shows only that stored text (`apps/api/src/staff-identity-http.ts:198`), so it is all a second person would see once such sets are sent there (I did not find a screen that sends this set today; STAFF-PUBLISH-SET-1 is widening that).
- OWNER-APPROVER-1 already treats this same fault as a defect with its own control ("never 'No change a person would see.'").
- Fix: treat a step as changed when its operation, link or kind differs, not only when its ID is new. Say the old step is gone and give the full sentence for the new one.
- Test: in `test/unit/linked-move-approval.test.ts`, compile the chain [..., step] and then one set [take off, put on another Visit move]. The rendered text must name the new move and must not match /No change a person would see/. Do the same for Hand over exchanged for Return. Add one expected-red control that puts the ID-only comparison back.

## Not blocking (N1 and N2 belong in the same fix)

- N1. Claim 1 is not true in one order. When the step is live and an approval is put on "Send out" afterwards, the approver reads only `Visit "Send out": now needs an approval` (`render.ts:2792`). Nothing says that Delivery "Complete" will now stop until a Visit approval exists. Compile refused this order before. It fails closed and the delivery page says why, so it is not silent for users. The unit test compiles both orders but reads the sentence only in the first. Add a sentence when the approval of an already linked move is put on or taken off.
- N2. A member that takes a step off is titled "Adds a linked step between records" (`change-member.ts:180`) in the effects list, in the set's sections and in the chat. That is the opposite of what it does. Title it by `remove`, as `lifecyclePhrase` does for `extendLifecycle`.
- N3. "Neither record moves without an approval" is slightly too strong: a Visit already Out needs none, and the Delivery moves. The sentence just before it covers this.
- N4. The review takes a short row lock on the linked record before the person's right on it is checked. The rollback releases it and nothing is shown; no harm found.

## What was checked and holds

- **Both or neither.** The linked move runs on the first move's connection, in its transaction, and every refusal raises. The approval is consumed there too, so a later refusal by the linked record's own rule gives it back (A4 reads both stored stages and the approval's status).
- **The person's right on the second record.** Unchanged and still asked twice: at the review (reading it and pressing its move, `semantic-operation-gateway.ts` `#reviewLinkedMoves`) and at confirm on the write's own connection and policy version. A person who may not read the record gets "can't be found" and one who may not press it gets "You can't"; neither is told about the approval.
- **The approval.** Same function as by hand, bound to record, company, action, release, fence and image. The review calls it with the same input and rolls back to a savepoint. Linked moves take no typed values, so the two calls agree. A first record that is a line of the linked record would change the image between review and confirm, but admission refuses shared owners.
- **Second press.** A repeated key is answered from the receipt. A second Delivery reviewed against the same Visit meets a changed revision and is refused as stale.
- **Chains and circles.** A linked move with a step of its own is refused, whichever was put on first. So are a step onto the same record type and two types stepping into each other. A first move that itself needs an approval still cannot carry a step.
- **Release check.** The witnesses for a linked step and for an approval are both still required and do not meet. The packet does not touch the verifier.
- No migration, grant, permission or reader rung. No industry word in runtime code. The three edited assertions stated the lifted rule itself; no other test was weakened. For every control in the repository that mutates a file this packet changed (288 mutations), the `original` text still occurs exactly once.

## Controls

- **`linked-move-atomic` (GUARD-WITNESS-1, section 3): NOT touched.** `test/evidence/LINKED-MOVE-REDO-1.expected-red.json` and `test/postgres/linked-step-move.test.ts` are unchanged. It still turns the permission refusal into "moved" and dies in M-T7 on "Missing expected rejection", so it still proves only that a denial is raised. This record cites it as "re-run, 2/2 red" without saying so; that line is not evidence for "both or neither".
- **`linked-approval-atomic` is better but its name says too much.** It dies on a real state sentence ("one half was done"), but the mutant simply never runs the linked move. It proves the step cannot be skipped unseen, not that the two commit together. Rename it, for example `linked-move-skipped`.
- **News for LINKED-MOVE-ATOMIC-1.** The record says swallowing the linked refusal fails safe: the confirm fails and neither record moves. That is nearly the design's second new control, `linked-move-refusal-swallowed`, so that one will probably not go red on its state sentence. Likely reason, from reading: `#runLinkedMove` puts the first move's `north_star.creation_action` back only on success. The design's first control, `linked-move-own-transaction` with M-T17, was not tried here and is still owed.
- `linked-approval-current`, `linked-wrong-record`, `linked-changed-record`, `linked-review-keeps-approval`: genuine by reading; each removes the protection it names. `linked-changed-record` dies on "Missing expected rejection", which is weaker than a state sentence.

## Join notes

- PostgreSQL shard 189 is already used on `packet/BATCH-252` (189 to 195 are taken there). Renumber, then regenerate `ci.yml`, `package.json`, `run-matrix.sh`.
- `CLASSIFIED` in `expected-red-live-target.test.ts` (1542 here) must be counted again after the join.
- BATCH-252 also edits `customize-screen.ts`, `ai-draft.ts`, `ai-draft-kinds.ts`, `targets.ts`, `render.ts` and `change-member.ts`.

## Not verified

- Nothing was run: no test, control, typecheck or browser. The gate counts are the record's own.
- B1 is traced through the code, not reproduced. The test above settles it.
- The six architecture tests that failed in the lane's sandbox still need a GitHub run. Full CI was not dispatched.
- Two people confirming at the same moment on the approval path.
