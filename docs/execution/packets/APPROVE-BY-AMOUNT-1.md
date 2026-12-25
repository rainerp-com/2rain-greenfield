# APPROVE-BY-AMOUNT-1 — who must approve from which amount, and in which order

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Lane 2026-12-24, `packet/APPROVE-BY-AMOUNT-1` from `28e63b0b0`. Part 4 of the everyday map. Critical: rights, money, migration. No new role, right, grant for a person or table.

## Round 2 (review of 137f82475: REVISE, two blocking points; red first, but the third step's decline, which has a unit test only)
- **B1, one very long order stopped the whole list.** An amount that cannot be read stops its own request only: the row says "it could not be read just now", Approve of it is refused, Decline stays. Tested with an order of 1,101 lines and a claim of 1,200.00 beside it. Such an order still cannot be approved: split it (follow-up).
- **B2, an owner who is also a lead gave both yeses alone.** The rule, in the words of the form and the reviewer's text: "One person gives one step. The owner may give a second one only when no other active person could give that step, or the one the owner already gave, at that moment; the history then says that one person gave both." It is decided in the database, in the decision's own transaction, with the policy epoch, the staff accounts and the request locked. The refusal names the way out: a yes that stands in the way counts no longer, and the other person gives that step again ("Replace approval").
- **By the same rule:** whoever gave a later step does not replace an earlier one that lapsed; "the owner, then an Admin" held by one person goes through when nobody else could give either step.
- **Second note (ACCEPT at 654b18d20, four points before BUILT):** whoever asks again after a decline gives no other step of that request; "the next approver finds the request here now" is said only when a later step waits; the record; the controls on the migration.
- **Also:** with three steps the asker is told of a decline of the third; an amount emptied after the request reads "The amount is missing", not "you may not see it".

## The owner may still change (none blocks)
1. **Another currency.** An order in USD is not compared with limits in CAD: it needs every approval. Nothing is converted.
2. **Below zero.** An amount below zero counts by its size: -5,000.00 is asked for as 5,000.00 is.
3. **After the action.** A change made after the action itself (an order raised once it is released) is not asked again by this approval; the form and the reviewer's text say so. The approval of edits that exists covers it, without amounts.

## Start (what exists, what is missing, the slice)
- Exists: the approval of a move (X30), a named staff role that decides it (OWNER-APPROVER-1), the form (APPROVAL-FORM-1 and 2), the sole-owner rule. No unmerged branch builds amounts.
- Missing: an amount, more than one approver, an order between them.
- Slice: up to three steps `{above, approver}` on that same approval, for an own record type and the built-in purchase order. Each step is a request of its own in the existing table, so what the engine binds, refuses, records and uses up holds for each step as it stands.
- Not in it: a stand-in, amounts on the approval of edits, and on a line's own moves.

## Built
1. **The amount** (`approval-amount.ts`): one stored amount of the record, a total of its own lines, or the total an order page shows with taxes and charges. Worked out under the record's row lock at the request, at each decision and at the press. Totals of other records or of clocked time are refused, because they can change with no change of the record.
2. **The limit is exact.** 1,000.00 needs nobody, 1,000.01 does; compared as whole numbers, never as a float.
3. **In order.** The next request is written when the step before it is approved. The action runs only when every step its amount asks for stands: all are used up, or none.
4. **A change asks again.** The record's image, the amount and its currency are bound to each yes. An amount that cannot be worked out (a line without a price) lets nothing through and says what is missing.
5. **Nobody approves their own.** The owner's own step may be given by the person who asked only when they are the only owner; it is recorded as such. One person gives one step, and whoever asked for another step gives none. The owner may give a second one only when no other active person could give that step, or the one the owner already gave, at that moment, decided in the database under the lock; the history then says that one person gave both.
6. **Seeing the amount.** Whoever may not read the amount is not told it, is offered no Approve and reads why; they may decline. Asked again when they decide.
7. **The form.** "By amount" on "Approval of a move": the amount, and up to three limits with a role or the owner. The reviewer reads every limit. The assistant writes the same change.
8. **Closed in the real sign-in.** It waits for its own name, `staff open-kinds approvalAmount --ruling ...`, in the worker and in SQL, and its author needs the owner's seat.

## Decisions
- **Migration 0294 in this lane, not 0300:** the stream must have no gaps, and main ends at 0293. It is renumbered when joined; it restates functions of 0222, 0236, 0277, 0287 and 0293, named in its head. `db/schema.snapshot.json` was made on a cluster that sorts bytes.
- Every existing approval keeps its bytes, its request and its digest. No reader number is taken: an older reader refuses the new keys, as for the named approver.
- After a later step is declined, the earlier yes stands for that same version and is not asked for again.
- A named role that lacks the right to read a claim's lines can be named; the person is refused in words when they decide. Refusing it already on the form is a follow-up.
- Release verification still witnesses that such an action is refused without a decision: there it asks for every step.
- Two people of one role each have one yes; which of two at once counts is decided under the record's lock, and the other reads that it was decided.
- "At that moment" is the moment of the yes: both yeses of one person stay good if somebody else gets the role before the press.
- **For the join (BATCH-270):** take `staff_part_waits` from 0295's text and add the `approvalAmount` row only, never this migration's whole text.

## Limits
- **Old and new workers together:** a worker from before this change sends no step, so its approvals list is empty until it is replaced. Nothing is approved or lost by that.
- **Who counts as able to give a step:** also a lead who may not read the amount, and somebody recovering a lost passkey (as in the sole-owner rule). Both hold the owner back until the owner gives them the right or takes the role away; the page says that way out.
- **An order above 1,100 lines** cannot be approved, only declined: its amount cannot be read. Split it.

## Customer B
`company-rule-pins.json`: two digests moved, the assistant's schema and its description of `requireApproval`. New are only the keys `amount` and `steps` and the sentences about them; without those two keys the schema has its old bytes. Release, offers, prompt and approver's text of a company without the part are unchanged.

## Controls (`test/evidence/APPROVE-BY-AMOUNT-1.expected-red.json`, 12)
New in round 2, run red and restored here: `aba-long-order-own-row` (B1), `aba-one-person-one-step` (B2), `aba-asker-gives-no-step`. With `aba-amount-read`, and all 23 controls that name migration 0294 (5 of this packet, 18 older): red and restored on the final code.
Run red and restored in round 1: `aba-limit-exact`, `aba-currency-not-compared`, `aba-unknown-amount-waits`, `aba-closed-worker`, `aba-every-step-used`, `aba-amount-read`, `aba-other-owner`, `aba-closed-database`, `aba-owner-seat`. A change after the yes is held by the older `x30-consume-image`.
18 older controls point at the text of 0294 now, and `x30-state-writer-approved-edge` at today's lines (APPROVAL-FORM-2, BATCH-254, BATCH-268, OWNER-APPROVER-1, PAIRS-FIX-1, SIGNIN-KINDS-1, THREE-IN-ONE-1, X30-APPROVAL-BLOCK, X42-S2). They name live text. Only `x30-state-writer-approved-edge`, whose text changed, was run red and restored here.

## Gates (sandbox: Node 22.22.2, PostgreSQL 16, vendored zone data)
Round 2, on the final code (232a90f4f):
- PostgreSQL: `approve-by-amount` 7/7, `approve-by-amount-people` 10/10, the clicked journey 1/1. Green there too, as the restored run of their controls: named-approver, -lapse, -standing, x30-approval-block, staff-review-approval-change, owner-clicks-approval-people, pairs-fix-approval, staff-open-kinds, staff-open-sets, staff-finished-goods-closed, three-in-one-rental, staff-company-memberships. By themselves: staff-approval-draft, and purchase-approvals (which ran out of its own 450 s once, beside four other jobs).
- On 654b18d20 only, before the asker's fix: approval-composes 11, approved-linked-step 8, step-posting-approval 5, signed-move-approval 4, x30-approval-validation 6.
- Unit: the new file 11/11 and twelve near it, 156/156; five customization and staff files on 654b18d20, with these 292/292. Architecture 423 of 429, the same six sandbox-only ones as below. Typecheck, eslint, prettier, `regen-shared --check`, `check:schema` (294), `check-expected-red.sh`: clean. Preflight 17 of 18, lock-observability as below.
- Not run: full CI, the browser specs, the other files.

Round 1, on 713fd5e56: the same files green (approve-by-amount then 6/6, -people 7/7), gateways 52/52, language conformance and table list 32/32. The six sandbox-only architecture tests are the ones OWNER-APPROVER-1 lists: container guard 3, lock deadline 1, lease 2. lock-observability needs a folder root cannot write (as APPROVAL-FORM-1).

## Follow-ups
The right to see an amount asked without reading every line, so that an order above 1,100 lines can be approved. A stand-in. Amounts on the approval of edits. A refusal on the form for a role that cannot see the amount. A total of other records. A Task shows Confirm and Request approval side by side, whatever the amount: Confirm works where nobody is needed.

## Test it yourself
As the owner, after `staff open-kinds approvalAmount --ruling "<whose yes, when>"`: Customize, "Approval of a move", pick a move that needs an approval, choose its amount, 1,000.00 with a role and 10,000.00 with The owner; preview, save, send, approve. Press the move on records of 1,000.00, 1,000.01 and 12,000.00. Or run (about 7 min):
`PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-approve-by-amount.test.ts`

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"APPROVE-BY-AMOUNT-1","base":"28e63b0b0d555bd7920ac75118ccfedba4f8bd1a","head":"232a90f4fcaaf773baaea3dfe09ad92e841ec455","changedPaths":[".github/workflows/ci.yml","apps/api/src/staff-open-kinds.ts","apps/web/src/component-registry.ts","apps/web/src/plain-refusals.ts","apps/web/src/staff-approval-screen.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","db/migrations/0300_approve_by_amount.sql","db/schema.snapshot.json","package.json","packages/canonical-model/src/approval-amount.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/move-approval.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/move-approvals.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/approval.ts","packages/customization/src/move-approval-draft.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/change-title.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/move-approval-service.ts","packages/postgres-provider/src/move-approval.ts","packages/postgres-provider/src/record-state-move.ts","packages/postgres-provider/src/serving-gateways.ts","packages/postgres-provider/src/staff-approval-draft.ts","packages/postgres-provider/src/staff-review-kinds.ts","packages/runtime/src/record-approvals.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/write-fence-placement.test.ts","test/evidence/APPROVAL-FORM-2.expected-red.json","test/evidence/APPROVE-BY-AMOUNT-1.expected-red.json","test/evidence/BATCH-254.expected-red.json","test/evidence/BATCH-268.expected-red.json","test/evidence/OWNER-APPROVER-1.expected-red.json","test/evidence/PAIRS-FIX-1.expected-red.json","test/evidence/SIGNIN-KINDS-1.expected-red.json","test/evidence/THREE-IN-ONE-1.expected-red.json","test/evidence/X30-APPROVAL-BLOCK.expected-red.json","test/evidence/X42-S2.expected-red.json","test/fixtures/company-rule-pins.json","test/fixtures/g2/language-conformance/decisions/APPROVE-BY-AMOUNT-1.json","test/helpers/approve-by-amount-world.ts","test/helpers/reachability-producers.ts","test/helpers/staff-kind-fields.json","test/postgres/approve-by-amount-people.test.ts","test/postgres/approve-by-amount.test.ts","test/postgres/owner-clicks-approve-by-amount.test.ts","test/unit/approve-by-amount.test.ts"],"symbols":[]}
```
