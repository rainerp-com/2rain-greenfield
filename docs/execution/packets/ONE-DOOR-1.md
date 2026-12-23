# ONE-DOOR-1 — one function after every record move, and an approved action may also do a linked step

Status: BUILT (joined by batch 260; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51396513331
Lane 2026-12-23, `packet/ONE-DOOR-1` from `origin/packet/BATCH-258` `41284b110`, its tip `18f22d472` merged in. Tier: Critical by subject (the kernel's edge, approval authority). No migration (0258 not used), permission, grant, change kind or dependency. Operation reader 173 taken (provisional), PostgreSQL shard 236 shared (provisional).

## Start (what exists, what is missing, the slice)
- A press and a linked step already share the preparation (rules, approval, stock hold, calculation) and the single state writer's check (`record-state-move.ts`). What follows the write was written twice in the interpreter: totals in both, the posting rule, the steps and the counting only in the press.
- `linked-step.ts` refused a step on an action that needs an approval, although both halves ran.
- **Slice (a):** one function, `record-move-after.ts`, for what follows the write. **Slice (b):** that one refusal lifted, at compile and at run time together.
- **Follow-ups, one packet each:** a step with counting; a step with books (figures shown first); the customer's yes (live door in migrations 0203 and 0205). Never: staff deciding in the customer's place.

## Claims
1. `recordMoveAfter` is built before the write by both callers, and runs totals, posting rule, steps and counting in one order; a stage out of order is a fault. The architecture test refuses a caller that posts beside it.
2. Behaviour of (a) is unchanged for every design that compiles. Two run-time refusals are new, for designs the compiler already refuses: a linked move that counts, and one with a step of its own. A linked move also meets the posted-record guard a press meets.
3. An action that needs an approval may do any step an action could do before: a move, Hand over or Return.
4. The compiled step is part of what is approved. An approval that says nothing of the step does not run it. Actions without a step keep their bytes (digest pinned from the base).
5. The approver reads the step in words, with the linked record's name, on Record approvals and on the record's page. If they may not read that record they are told that there is one, without its name, and cannot approve; they can decline. The service itself refuses, not only the page.
6. The review and the confirm ask the same function. With no approval that counts, the page shows the step and a button to ask, never a confirm button.
7. If the second record refuses, or the person lacks the second permission, neither record moves and the approval is kept.
8. The form, the assistant and the design's reviewer read one sentence about it, whichever half is added first. A named approver whose role may not read the linked record is refused when the design is saved.

## Decisions
- An action that needs an approval AND asks for values still takes no step (new sentence): three things to approve at once, and an entered value could rewrite the link.
- The approval covers the step, not the state of the linked record: a later change of that record does not end it. The approver reads this. The person who confirms sees the linked record as it is, and its own checks run.
- Release verification cannot press such an action (it takes no ordinary grant, and none was added). It asserts instead that the review reports no approval and makes no token.
- Which read counts: the query the linked type's create reads back. A type may have other single-record queries with other rights (a Visit's bookings); the first run of the test caught that one being used.
- Edits outside my files, all small: `semantic-operation-gateway.ts` (the run-time twin and one review field), `linked-step.ts` (the refusal, the reader), `move-approval-service.ts`, `move-approvals.ts` of the compiler (named approver), `release-verification-service.ts` (above), the review method of the interpreter at about line 1966. `linked-step-runner.ts`, `document-stock*.ts` and `documents.ts` are untouched. `recordDisplayName` moved to `surface-composition.ts`, unchanged.
- Eight older controls follow their moved text, same mutants: five of G16-LINKED-READS-S2, one each of HOLD-WRITERS-1, CALCULATIONS-JOINT-1, UNIVERSAL-CALCULATIONS-2. `linked-step-approval-refused` (LINKED-STEP-S1) now proves the narrower refusal; its unit test changed with it.

## Block pairs (BLOCK-GAPS-1 is not in this base)
`approval+step`: refused becomes together. Limit: not with values to enter. No other pair changes.

## Found, not fixed
- `record-read-state.ts` falls back to the first single-record query of a type, which may be its bookings query. Approvals of changes of lines use that fallback on the header. Same fault as above, older than this packet.

## Controls (`test/evidence/ONE-DOOR-1.expected-red.json`)
Six new, each run red and restored in this sandbox, 6/6:
- `one-door-step-in-approval`: the step left out of what is bound → O2.
- `one-door-approver-reads-both`: the read of the linked record not asked → O5.
- `one-door-approved-step-never-skipped`: the steps never run → O3, the delivery completed alone.
- `one-door-second-permission`: the second denial ignored → O7.
- `one-door-linked-posting-refused`, `one-door-linked-counting-refused`: the run-time refusal dropped → unit.
Re-pointed controls: all nine run red and restored too, 9/9.

## Gates
Node 22.22.2, sandbox PostgreSQL 16 through `fake-docker.sh`.
- typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (5561 entries): clean.
- PostgreSQL on the finished code: `approved-linked-step` 8/8 (new), `linked-move-approval` 7/7, `linked-step` 14/14, `linked-step-move` 14/14, `linked-step-return` 7/7, `linked-step-move-controls` 4/4, `x30-approval-block` 30/30, `named-approver` 6/6, `approval-composes` 11/11, `by-name-narrows-holders` 1/1, `owner-clicks-approval-people` 1/1, `owner-clicks-repair` 1/1.
- PostgreSQL on slice (a) alone: `posting-rule-step` 4/4, `progress-quantity` 21/21, `posted-freeze` 1/1, `g16-linked-reads-s2` 13/13, `universal-calculations-2` 13/13, `hold-writers-linked-calculation` 1/1, and the linked step files above.
- After those runs three architecture tests asked for a change of the page code (only the SurfaceRuntime files may read the surface contract; the fence census lists the new read). Run again on the final code: `approved-linked-step`, `linked-move-approval`, `linked-step`, `owner-clicks-approval-people`, architecture, contracts, and the 37 unit files that load the pages or this packet (435/435).
- Unit core 1: 1157/1157. Unit core 2: 1087/1087. Unit core 3: 1262 passed; `language-conformance-ledger` was killed there for lack of memory, and run alone passed 24/24. Architecture: 403 passed, 6 failed, file by file; the same six fail on the untouched base here (four need a real `docker ps`, two test that a lease cannot be recorded). Web contracts and `surface-data-binding`: 92 and 172 passed, 0 failed.

## Not verified
- No click-through in a browser of the new pages: their forms are posted from the rendered page (O6), not clicked in Chromium.
- `BATCH-258` moved on after `18f22d472`. Joining its tip conflicts in `render.ts`, `package.json` and `ci.yml`; left to the integrator.
- No live model call. The assistant shares the form's catalog and draft function.
- A publication that adds the step while an approval stands was not played through two releases: O2 stores the approval as the earlier release would have. That release's number stops it as well.
- Two people confirming at the same moment was not tested with an approval (record and approval row are both locked).

## Test it yourself
1. In Customize make Visit (Reserved → Out, "Send out") and Delivery (Open → Completed, "Complete") in one company, with a link from Delivery to Visit. Ask for an approval on "Complete".
2. Use "A move on Delivery also does a step on a linked record": the list shows "Complete, needs an approval". Choose Send out. The preview says that the approval covers this step too. Publish.
3. Open a Delivery linked to a Reserved Visit and press Complete. The page says what will also happen to the Visit and offers "Ask for approval". Ask.
4. As a second person who may approve and may read Visits, open Record approvals: the card names the Visit and says from Reserved to Out. Approve.
5. As the first person press Complete again and confirm: both records have moved.
6. Repeat with an approver who may not read Visits: the card says there is a linked Visit they may not read. There is no Approve button; Decline works.
7. Repeat and edit the Delivery after the yes: Complete asks for a new approval.
8. With PostgreSQL: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/approved-linked-step.test.ts` (about 4 minutes).
