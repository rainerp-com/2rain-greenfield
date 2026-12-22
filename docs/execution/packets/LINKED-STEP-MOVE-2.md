# LINKED-STEP-MOVE-2 — a confirmed move also moves the linked record, now with that record's own approval

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Lane 2026-12-22, `packet/LINKED-STEP-MOVE-2` from `origin/packet/BATCH-251L` `cacd284d7`. Tier: Critical by subject (approval authority). No migration, permission, grant, reader rung, change kind or dependency added. PostgreSQL shard 189 taken (provisional).

## Start (what exists, what is missing, the slice)
- LINKED-MOVE-REDO-1 already lets a confirmed move also run a move of the linked record, with its own permission, rules, company and reviewed revision. Missing: a linked move that needs an approval was refused at compile (M2); nobody could take a step off; no control for a wrong or changed linked record, or for an approval.
- **Slice.** Lift M2, show a missing approval in the review, add the take-off form and draft, add the controls. `guardMove linkedIn` (a move that waits) is unchanged.
- **Follow-ups (not built):** booking hand-over *and* move in one confirmation (quarry S1b); a linked move that asks for values, records progress, posts, or is on a line; types customers sign or decide on; a linked step with a stock hand-over (another packet).

## Claims
1. A linked move may declare its own approval. It compiles whichever is put on first, and the approver of the design, the form and the assistant all read that it needs one.
2. The review says "needs an approval before Send out, and none covers it as it is now" and gives no confirm button. It asks the same function the confirm uses, inside a savepoint it rolls back, so review and confirm cannot disagree and a review uses nothing up.
3. At confirm the approval is used up in the first record's transaction by the by-hand path (`consumeMoveApproval`, then the state writer's own check). Missing, used, or for an older version of the record: neither record moves (`needsApproval`).
4. If the linked record refuses after its approval was taken, everything rolls back and the approval is still there.
5. Only the reviewed record at the reviewed revision is moved.
6. The Builder has "Take a linked step off …" for each step in use; the assistant drafts the same member. The set-up form is unchanged except for saying ", with its own approval".

## Decisions
- No reader rung: an older runtime re-derives the steps at admission and refuses such a release (M2 there), so it fails closed.
- The review asks for the approval with a row lock on the linked record, released at once by the rollback.
- Existing test edited, not weakened: three assertions in `test/unit/linked-step-move.test.ts` stated M2 itself (not offered, refused at compile, reason `refused`); each now states the new rule.
- Files another topic could own: none (`customize-screen.ts`, `ai-draft.ts`, `targets.ts` only at the linked-step lines).

## Review round 1 (REVISE; `reviews/LINKED-STEP-MOVE-2.md`)
- **B1, right, reproduced red first.** Steps were compared by ID, and the ID holds only the record type and the action. Exchanging "Send out" for "Cancel visit", Hand over for Return, or one link for another in one change set read "No change a person would see." Now operation, link and kind are compared; the text says which step comes, which goes, and the full sentence of the new one. The draft page, the Approved page, the assistant's chat and the text stored for Decisions all carry this one text; A7 reads three of them through PostgreSQL, the chat passes on the drafted text unchanged (read, not run).
- **The same fault elsewhere, found and fixed:** an approval taken off and put on again with values to enter; a new action between existing stages of a lifecycle.
- **Compared by content already:** approver, asker and stages of an approval; posting rules; stages a booking holds in; resource plans, blocks and eligibility; booking classes; item flows; structures; customer links; computed values.
- **Known gap, older than this packet (same lines on main), found by review round 2, NOT fixed here:** workflows are compared by script and grants only (`render.ts`), so another trigger (date offset, condition, once or each time) with the same script reads "No change a person would see", and every workflow text says "A posted goods receipt starts it", also when something else does. Packet WORKFLOW-TRIGGER-TEXT-1 owes it. The "Carry in" of opening amounts is not named in the text either; that action is refused at run time until OO-2b, which must say it.
- **Compared by ID only, but a second declaration is refused, so nothing can change under the ID today:** ledger posting, tax and match of a document, document buttons, price plan versions and bindings, booking roles, line fills, progress, time entries, work logs. Whoever makes one of these editable must also compare its content.
- N1: an approval put on or taken off a move that a live step does now names the first record too. N2: a change that takes a step off is titled so (effects, sections, chat, Decisions). N3: the new sentence says "unless that record has already moved"; the older one is unchanged. N4: no change (no harm found).

## Controls (`test/evidence/LINKED-STEP-MOVE-2.expected-red.json`)
| Name | Mutant → red |
|---|---|
| `linked-step-exchange-said` (new) | steps compared by ID alone → "a changed move reads as nothing" |
| `linked-step-approval-said` (new) | silent about the first record → "so it now waits too" missing |
| `approval-values-said` (new) | values not compared → "a changed move reads as nothing" |
| `linked-move-skipped` (was `linked-approval-atomic`) | the linked move never runs → A4 "one half was done"; proves it cannot be skipped unseen, not that both commit together |
| `linked-changed-record` | live revision used → M-T4b now reads the visit: "a visit changed after the review was moved" |
| `linked-approval-current` | an approval of an older version counts (0222) → A3 |
| `linked-wrong-record` | no comparison with the reviewed record → A5 |
| `linked-review-keeps-approval` | the review's trial is kept → A1 |

- Run red and restored in this round, 5/5: the three new ones, `linked-move-skipped` and `linked-changed-record`; also `approver-change-is-rendered` of OWNER-APPROVER-1, whose function changed. The other three were 3/3 before the review and are unchanged.
- **`linked-move-atomic` (GUARD-WITNESS-1) proves only that a denial is raised**, not "both or neither". LINKED-MOVE-ATOMIC-1 owes the rest, with `linked-move-own-transaction`. Tried here: committing the first record early, and swallowing the linked refusal, both fail safe (neither record moves), so a swallowed refusal will probably not go red on a state sentence.

## Gates
Node 22.22.2, sandbox PostgreSQL 16 through `fake-docker.sh`. Review round 1:
- typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (4887 entries) clean.
- PostgreSQL `linked-move-approval` 7/7 (A7 new), `linked-step-move` 13/13. No other PostgreSQL file was run again.
- `test:unit:core` 2945/2945. `test:architecture` 395 pass, 6 fail: the same six as on the untouched base in this sandbox (four need a real `docker ps`, two test that a lease cannot be recorded).
- Before the review: PostgreSQL `linked-step-move-controls` 4/4, `linked-step` 14/14, `linked-step-return` 7/7, `x30-approval-block` 30/30, `named-approver` 6/6, `approval-composes` 11/11. Full CI: not dispatched.

## Not verified
- No click-through in a real browser: the forms are posted from the rendered page, not clicked in Chromium.
- The six architecture tests above, which need a run on GitHub.
- No live model call; the assistant was driven by a scripted model.
- Two people confirming at the same time was not tested for the approval path (the approval row and the record are both locked).

## Test it yourself
1. In Customize, make Visit (Reserved → Out, "Send out") and Delivery (Open → Completed, "Complete") in one company, with a link from Delivery to Visit. Ask for an approval on "Send out".
2. Use "A move on Delivery also does a step on a linked record": Complete, also do Send out. The preview says Send out needs its own approval. Publish.
3. Open a Delivery linked to a Reserved Visit and press Complete. The page says the Visit needs an approval, and there is no confirm button.
4. On the Visit, ask for approval of Send out; a second person approves. Press Complete again: the page says it will also move the Visit to Out. Confirm: both have moved.
5. Repeat with a new pair, but edit the Visit after it is approved: Complete asks for a new approval.
6. In Customize, use "Take a linked step off Delivery". After publishing, Complete moves only the Delivery.
7. Give Visit a move "Cancel visit" and ask the assistant: "Completing a delivery should cancel the visit instead of sending it out." The draft and the Approved page say which step comes and which goes.
8. With PostgreSQL: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/linked-move-approval.test.ts` (3 to 5 minutes).
