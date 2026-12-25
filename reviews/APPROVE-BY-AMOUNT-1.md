Verdict: ACCEPT
654b18d20ed14e22ef8516d8e9e2a4121aecc371

## Round 2 (the diff 137f82475..654b18d20, by reading only)
No blocking point is left. B1 and B2 are done as ruled.

**B1: done.** `move-approval-service.ts:779-833` `#amountRead` answers shown / policy / missing / unavailable and no longer throws. The list hides the amount of that row only and keeps the row and its Decline. Approve is refused twice: in `serving-gateways.ts:588` and again in `decide` (`amountRead !== 'shown'`). The test has an order of 1,101 lines beside a claim of 1,200.00: the claim is approved, the order declined. Such an order can still never be approved; the sentence gives the way out (split it).
**B2: done.** `0294_approve_by_amount.sql:166` `move_approval_instead` refuses a second step while another person could give this step or the one already given; `:195` `move_approval_stands` stops counting the yes that is in the way, so Ann can replace it. Olga as Lead, then as owner for 12,000.00: refused, "Ann can give step 1 in your place". Without Ann both go, and the history says one person gave both.

Smaller points of round 1:
1. A later giver replacing a lapsed earlier step: done (other step, not earlier step; tested).
2. "Owner, then Admin" in one hand: done (tested with and without other Admins).
3. Decline of the third step: done (`record-approvals.ts` `openApproval`, unit test).
4. "Finds the request here now" when there is none: NOT done (`return 'nextStep'` is still said when `move_approval_next_step` returned NULL). Words only.
5. Emptied amount: done ("The amount is missing"; tested).
6. Old worker with an empty list: NOT done yet; it should stand in the record, which this round has not changed.
7 to 9: not asked for, unchanged.

Looked for and not found:
- **Two presses at once that both find nobody else.** Each decision holds the policy epoch, the staff accounts and the record's row; the check is a new statement after the write, so the second press sees the first. Giving or taking a role waits on the same epoch.
- **Somebody counted who cannot give it.** Revoked rights, another company, robots, inactive accounts and the asker of that step are left out of "could give it".
- **An older test or control made weaker.** None. The two-owner case is unchanged inside a clean-up. Every control on a changed file still finds its text once. Both new controls red for their own reason.

New, not blocking:
- a. The person who asks AGAIN may give an earlier step. Carl asks for 12,000.00, Olga (Lead and owner) approves step 1, step 2 is declined, Ann (Lead) asks again. Step 2 now waits in Ann's name, Olga's yes gives way, and Ann is invited to approve step 1. Two people still approve, as if Carl had asked again, so low. But the code's own rule says whoever asked for another step gives none. Fix: in `move_approval_step_free` and `move_approval_instead` also count a PENDING other step by its `requested_by`.
- b. "Could give it" does not ask whether that person may read the amount. If Ann is a Lead without the right to the lines, Olga is held back for Ann, and Ann is refused. Way out: give Ann the right, or take the role from her. Say so in the record.
- c. Somebody getting a lost passkey back counts as another person, as everywhere since 0209. Right, but Olga then waits for a person who cannot sign in yet. One line in the record.
- d. The record still says only "One person's yes counts for one step" (Built, point 5). It must carry the ruling before BUILT. ADR-0006, the form and the reviewer's sentence do.

## For the join (BATCH-270, after BATCH-269; read against BATCH-269-final 631d238e4; updated in round 2)
- **`staff_part_waits`: YES, this piece restates it (unchanged in round 2), from the text of 0293.** BATCH-269 restates it twice, in 0294_prepaid_costs and 0295_link_days. Take the text of 0295 and add ONE row to its VALUES list:
  `('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps'))`
  With this piece's own text after 0295, `spreadCosts` and customer links over 24 hours would open in the database, with no conflict shown by git.
- **`staff_member_closed_part`: not touched.** CREDIT-LIMIT-2 restates it; no clash. **`onNoForm`: not touched**, but it sits in `staff-review-kinds.ts` beside `STAFF_PARTS_OPENABLE` and `partsHeld`, which this piece extends. Keep both sides.
- The other functions restated here (`staff_reviewable_without_storage`, `staff_approvals_kept`, `move_approval_named`, `_role_standing`, `_qualifies`, `_worklist`, and since round 2 `move_approval_stands`) are not restated by 0294-0296 of BATCH-269 nor by CREDIT-LIMIT-2.
- Migration number: 0294 is taken; next free is 0297, and CREDIT-LIMIT-2 also brings a 0294. The number stands in the file name, ADR-0006, ADR-0081, a comment in `staff-review-kinds.ts`, the record, and the `file` of 22 controls: this packet 4, APPROVAL-FORM-2 4, OWNER-APPROVER-1 4, SIGNIN-KINDS-1 3, X30 2, and one each in BATCH-254, BATCH-268, PAIRS-FIX-1, THREE-IN-ONE-1, X42-S2.
- `batch-268-price-kind-open-in-sql` must point at whichever file holds the LAST `staff_part_waits`; BATCH-269 repointed it too.
- Reader number: this piece takes none. For the others: BUY-FROM-LIST-1 still says 220 in its branch, which BATCH-269 uses for customer links; it must become 222.
- Rebuild, do not merge by hand: `db/schema.snapshot.json`, `company-rule-pins.json`, `staff-kind-fields.json`, shard lists (ci.yml, package.json, run-matrix.sh). Also shared with BATCH-269: `ai-draft-kinds.ts`, `ai-draft.ts`, `render.ts`, `targets.ts`, `surface-runtime.ts`, `component-registry.ts`, `plain-refusals.ts`, `expected-red-live-target.test.ts`.

- `CLASSIFIED` in `expected-red-live-target.test.ts` is 2001 here: add this piece's own additions to the joined number, do not take either side.

## Not verified
Nothing was run, in either round: the new tests, both new controls, the gates and full CI are the lane's to show. The time the approvals list takes with many staff is not measured; the new rule asks per person and per waiting step.

# Round 1 (137f82475, verdict REVISE; kept for reference, line numbers of that commit)

## Blocking then

### B1. One very long purchase order stops every approval of everybody who would see it (loud, a dead end; rare)
Where: `packages/postgres-provider/src/move-approval-service.ts:612` calls `#amountShown` (761-812) for every listed row that has an amount step, hidden rows too. Anything but a policy refusal is thrown on (the last lines of that function). For a purchase order the read is `commercial_purchase_order_get`, and `packages/postgres-provider/src/commercial-read-model.ts:201` throws `Incomplete commercial read model` once more than 1,000 lines are read and more remain: above 1,100 lines.
The request itself goes through, because the amount is summed in SQL with no limit (`module-runtime-interpreter.ts:6745` `pricedOrderTotal`).

Example: limits 1,000.00 (Lead) and 10,000.00 (owner). An order of 1,101 lines at 10.00 = 11,010.00 is asked for. From then on `worklist` throws, so "Record approvals" fails for the Lead and the owner, with all their other requests on it. `decide` and `history` start with the same list (`serving-gateways.ts:543-546`), so they can neither approve nor DECLINE this order, nor a claim of 1,200.00 beside it.
How it is reached: the order's own page uses the same read and already fails at that size, so not from that page; through the API or the assistant, or when an order of 1,050 lines was asked for and then grew (its old request stays in the list). Before this piece the list used only the plain read, so such an order did not break it.

Fix: a failure of the amount read concerns that row only: hide the amount, refuse Approve with the "could not be read just now" sentence, keep Decline. Better, also ask the right to see the amount without reading every line, or such an order can never be approved.
Test: an order of 1,101 lines and a claim of 1,200.00, both waiting. The list shows both, the claim can be approved, the order can be declined.

### B2. An owner who also holds the first role gives both yeses alone, though somebody else could (silent, medium)
Where: `db/migrations/0294_approve_by_amount.sql:112-126`, `move_approval_decided_before`: `p_role IS DISTINCT FROM '@owner'` leaves the owner's step out of the "one person, one step" rule always, not only when nobody else is there.

Example: Ann and Olga hold Lead, Olga is also the owner. Carl asks for 12,000.00. Olga approves as Lead, then as owner. The action runs on one person's word, although Ann holds Lead and is there. The same line lets an owner who asked for step 1 give the owner's step after another owner declined it, once a colleague asks again.
The text of ADR-0006 says "the owner may add the owner's own", so it is meant. But the record says flatly "One person's yes counts for one step" (Built, point 5), the form and the reviewer's sentence (`packages/customization/src/render.ts:3339`) do not mention it, it is not among the choices left to the owner, and no test holds it.

Fix, one of two: (a) refuse the owner's step to whoever gave or asked for an earlier one while another owner stands, and refuse the owner the FIRST role's step while another person holds that role; or (b) the business owner says yes to it, and the form, the reviewer's sentence and the record say it. I advise (a): the rule then equals the sole-owner rule everywhere else.
Test: the example above, once with Ann (Olga gets one of the two yeses) and once without Ann (both go, marked sole-owner).

## Not blocking
1. The rule looks only at EARLIER steps (same function, `<`). Whoever gave step 2 may later replace a lapsed step 1. As one person has one staff role in a company, in practice only the owner can. Compare with `<>`.
2. Dead end: steps "owner, then Admin" where the only owner is also the only Admin. Step 2 finds them as named approver, not as sole owner, so they get `sameDecider`; nobody else can. The page says to name another role, which is a way out, but slow.
3. `apps/web/src/surface-runtime.ts:8848-8861`: with three steps, 1 and 2 approved and 3 declined, `findLast` looks only one request ahead, so step 1 still counts as open. The asker lands on the ordinary confirmation, not on "declined" with its reason. The action itself stays refused.
4. After a lapsed step 1 is replaced while step 2 stands, `decide` still says the next approver "finds the request here now"; there is none.
5. An amount emptied after the request, or an archived record, reads "you may not see the amount". Untrue, and it sends the owner to change rights. Say it could not be worked out.
6. 0294:211: `binding.step = least(step, binding.steps)`. A worker from before the change sends no `step`, so its approvals list is empty while old and new run together. `coalesce(binding.step, 1)` cures it.
7. `stepsNeeded` tells a presser who may not see the amount which band it is in. Small; the asker sees who approves in any case.
8. A role that may not read the order's lines can be named and then cannot approve. Declared by the lane; the form should warn.
9. A plain number field takes limits without a currency; the form offers only CAD and USD.

## Checked and found right
- **Every yes:** all steps are used under the record's row lock in one savepoint, all or none. Each yes is bound to header, all lines, attachments, release, step, amount and currency; the amount is worked out again at the press. A changed price, line, charge, currency or design asks again.
- **Other routes:** assistant, API, workflow, company rule, linked step and opened record reach the same gate. The state-move check in SQL is only a backstop behind it.
- **Two at once:** one yes counts, one next request is written, only by the one who just gave the yes.
- **Who:** robots and assistants are refused in SQL. A revoked role, and a role held only in another company, do not count, also at the press. An asker is refused except as only owner on the owner's step.
- **Amounts:** whole-number comparison; 1,000.00 needs nobody, 1,000.01 does. Rounding per line as on the page. A line without a price gives no amount, never a partial one. The three declared defaults are done as said.
- **Migration:** each restated function keeps every rule of its last text. All new ones have a fixed search path and are revoked from PUBLIC; only two are granted. Two CHECKs are rechecked under a short exclusive lock on a small table. Waiting requests count as step 1.
- **Company B:** in the pins only the assistant's description of `requireApproval` changed, by the new keys. Approvals without amounts keep request and digest.

## Controls
- The nine new ones break the right thing. `aba-amount-read` would not pass the type check, but the runner does not check types and it reds for its own reason. None covers B1 or B2.
- The older controls repointed to 0294 keep the same mutation, and each original text is found exactly once. `x30-state-writer-approved-edge` changed text, not meaning. None made weaker.
