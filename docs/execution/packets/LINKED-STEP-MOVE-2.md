# LINKED-STEP-MOVE-2 — a confirmed move also moves the linked record, now with that record's own approval

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-22, `packet/LINKED-STEP-MOVE-2` from `origin/packet/BATCH-251L` `cacd284d7`. Tier: Critical by subject (approval authority). No migration, permission, grant, reader rung, change kind or dependency added. PostgreSQL shard 189 taken (provisional).

## Start (what exists, what is missing, the slice)
- **The gap was mostly closed already.** LINKED-MOVE-REDO-1 (batch 241) ported the quarry's slice S1a: `addLinkedStep` may name a move of the linked type, and `runLinkedMove` / `#runLinkedMove` run it in the first record's transaction, with its own permission, rules, company and reviewed revision. The Builder form and the assistant already offer it. Baseline before any edit: `linked-step-move` 13/13.
- `guardMove linkedIn` only makes a move *wait* for a linked record's stage; it moves nothing. Unchanged.
- **Missing 1.** A linked move that needs an approval was refused at compile (rule M2: "cannot be a linked step yet"), so the brief's "that record's own approval" did not exist.
- **Missing 2.** No form and no assistant draft could take a linked step off, though the refusal for a second step says "take it off first to change it".
- **Missing 3.** No expected-red control for the wrong linked record, a linked record changed after the review, or an approval.
- **Slice.** Lift M2, show a missing approval in the review, add the take-off form and draft, add the controls.
- **Quarry not ported:** its migration (join table and two grants; dropped by REDO-1), its other controls over that migration.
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

## Controls (`test/evidence/LINKED-STEP-MOVE-2.expected-red.json`; 5/5 red as declared and restored)
| Name | Mutant → red |
|---|---|
| `linked-approval-atomic` | the linked move never runs → A4 "one half was done" |
| `linked-approval-current` | an approval of an older version counts (0222) → A3 "moved on an approval of an older version" |
| `linked-wrong-record` | no comparison with the reviewed record → A5 "a visit nobody reviewed was moved" |
| `linked-changed-record` | live revision used, not the reviewed one → M-T4b "Missing expected rejection" |
| `linked-review-keeps-approval` | the review's trial is kept → A1: approval gone at the second review |

- Tried and *not* red as harm: committing the first record early, and swallowing the linked refusal. In both the confirm failed and neither record moved. A wholly missing approval is refused by two layers, so no single mutant shows that move.
- "Without its permission" stays with `linked-move-permission` of LINKED-MOVE-REDO-1 ; it and `linked-move-atomic` were re-run here, 2/2 red and restored (`linked-move-replay` was not).

## Gates
Node 22.22.2, sandbox PostgreSQL 16 through `fake-docker.sh`.
- On the head that includes the base's three later commits (`b242149d0`, billing only): typecheck, eslint, prettier, `regen-shared --check`, `expected-red validate` clean; PostgreSQL `linked-move-approval` 6/6 (new) and `linked-step-move` 13/13; unit and architecture files touched 136/136.
- Before that merge: `test:unit:core` 2941/2941; PostgreSQL `linked-step-move-controls` 4/4, `linked-step` 14/14, `linked-step-return` 7/7, `x30-approval-block` 30/30, `named-approver` 6/6, `approval-composes` 11/11.
- `test:architecture`: 395 pass, 6 fail. The same six fail on the untouched base in this sandbox (four say `docker ps failed`; two test that a lease cannot be recorded). They need a run on GitHub.
- Full CI: not dispatched.

## Not verified
- No click-through in a real browser: the forms are posted from the rendered page, not clicked in Chromium.
- The six architecture tests above.
- No live model call; the assistant was driven by a scripted model.
- Two people confirming at the same time was not tested for the approval path (the approval row and the record are both locked).

## Test it yourself
1. In Customize, make Visit (Reserved → Out, "Send out") and Delivery (Open → Completed, "Complete") in one company, with a link from Delivery to Visit. Ask for an approval on "Send out".
2. Use "A move on Delivery also does a step on a linked record": Complete, also do Send out. The preview says Send out needs its own approval. Publish.
3. Open a Delivery linked to a Reserved Visit and press Complete. The page says the Visit needs an approval, and there is no confirm button.
4. On the Visit, ask for approval of Send out; a second person approves. Press Complete again: the page says it will also move the Visit to Out. Confirm: both have moved.
5. Repeat with a new pair, but edit the Visit after it is approved: Complete asks for a new approval.
6. In Customize, use "Take a linked step off Delivery". After publishing, Complete moves only the Delivery.
7. With PostgreSQL: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/linked-move-approval.test.ts` (about 1 minute).
