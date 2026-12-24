Verdict: ACCEPT
3ef4878eb30e106a38bdb192c15f367cf3063284

Join review, by reading only: no test, control, build or CI run was made. Read: the hand-made part of every merge that carries (BATCH-267), and its ten own commits. The seven pieces have their own reviews. Base: 0697430fc (BATCH-265 has one later commit, a record only).
No silent defect of medium or higher severity found. **Two things must happen before this reaches main: decision D1, and the record (it still says @@GATES@@, @@CONTROLS@@, @@NOTVERIFIED@@).**

## Decisions, not code defects
- **D1. One stock part does come in for a signed-in owner without the list, through the approval form.** The pair "approval on, and in which stages Take works" holds `extendLifecycle.stock`. BATCH-265's own list calls that part closed (staff-review-kinds.ts, STAFF_PARTS_CLOSED.untilOwnReview; 0277 `staff_member_closed_part`). 0285 (`OR staff_reviewable_without_storage(change)`) and the worker (`approvalWithStock` in customization-service.ts) admit it with an empty table.
  Example: nobody opened anything. Orders take stock in every stage. The owner puts an approval on "Agree" and ticks Take before the approval at Draft. On 265 this is refused; here it goes to review, and once live parts leave stock before anybody approved.
  What limits it: exact shape in SQL, rebuilt by the worker, offered only when the present answer does not fit the approval, owner seat where an approval exists, and the approver reads both sentences. The lane says so openly and asks for a look. But your ruling of 03:45Z reads "close those that BATCH-265's own list calls closed", and no accepted journey of 265 needs this one. So: either a ruling by name in the record, or close it: that clause out of 0285, `approvalWithStock` behind the same kind of row, and a sentence on the form. My advice is the ruling: it was reviewed on its own and moves no stock by itself.
- **D2. "Goods back to a supplier"** holds `sendStockBack`, also closed by that list, and passes as in 265. Not changed here, rightly: `supplier-credit-design-clicks` is an accepted journey. It needs the same ruling, in its own packet.

## The notes, point by point
| Note | Answer |
|---|---|
| SEND-MAIL-1 | done, 0280, reader 203; the later commits merged once |
| SHOP-PLAN-1 | done, 0281 and 0282; both sides kept; TIME-TOTALS-1 and LINE-HOST-1 controls follow; reader 207 |
| MAKE-STOCK-1 | done, 0284, readers 201 and 202; snapshot made anew |
| PAIRS-1, PROOF-1 | done, no product file |
| PAIRS-FIX-1 | done, 0283; both APPROVAL-FORM-2 controls moved; its version of `pairs-lost-connection-named` |
| COMPANY-RULES-1, 1 to 5 | done, see 2 and 3 |
| Finished goods closed | done, see 1 |
| Other parts of the form listed | done; D1 stands under another heading |
| Record short, results in it | not done yet |

## 1. Finished goods
- Worker, SQL and form agree. `partWaits` and `staff_part_waits` look for the same two keys (`gathers`, `ownLine`) at any depth. Every finish holds `gathers`; no other block writes either key. SQL is asked at review, at signing, at going live. An unknown answer counts as closed.
- Only the installer writes the row, with a ruling. The name is no change kind, so opening it opens no other part: every single change and every other set is judged as before. It does bring its own undo ("Finish undone", goods out) and, where missing, "record the cost of taken stock". Say that in the ruling.
- The boxes of the form are: clocked time, cost of taken stock, part of a slip back, credit for returns, ordering what is short, goods back, finished goods, customer invoice with payments. The record's list is complete.
- **Closed again while it waits:** nobody is shown it, and an approved one does not go live. Small: the author's own line then seems to read "Ready for a reviewer, but nobody else can approve changes yet: the owner names a reviewer first", which is not the cause. The same holds for every kind of 265 that is closed again. One sentence, later.
- Small: ai-draft.ts:1497 reads the offers unfiltered, so the assistant can still propose finished goods; form and review refuse it.

## 2. Company rules beside two buttons
- By hand: 60.00 for parts stands from line table Parts. The wash button asks the store with table Washing. `docgen_raised_repeats` compares the two tables: not the same, so 150.00 is made. Pressed again: Washing stands, no second one. At 249 hours nothing is named. The test does exactly this.
- Where another live button's record would answer for this one too, nothing is named. Right.
- Small: a record from a button that was since taken off can still be named at 249 hours, and at 251 hours a charge of a button without lines stops the 150.00 and the page says "open it to correct it". Nothing is silent: the page says no other one is made. That is the store's own rule.
- `removeCompanyRule` and `saveLogicBlock` stand in both never-opened lists; the table's trigger refuses them too. The closed list of steps (a move, a once-button) is unchanged: no posting, no approval, no network. A rule is read from the company's own release.
- An app without a rule: `mergedSteps` gives back the same object, and the store is asked only for a step of a rule.
- **Customer B's pins:** the pin of B's release did not change. Four digests of offered words and schemas did, and the lane says they are the same with and without COMPANY-RULES-1; the cause is the new parts of 264 to 267. Plausible from the diff; not run.

## 3. Merged step list
linked-step.ts (limit of steps, "does steps of its own"), refused-words.ts (all three places) and the approver's text read it. No raw read is left in canonical-model, compiler and customization except the two editors.

## 4. Making into stock
- A finish cannot be asked for by a rule or a linked step: only a slip's own Take or an invoice's Issue may post in a list, and a rule may do neither. A button may make the DRAFT of a finish beside other steps; it posts nothing. So no new lock order arises.
- Anything else that posts in the same press is refused whole (`ledger.oneEntryPerTransaction`), as MAKE-STOCK-1's review says.

## 5. Email
All three places of the app use NO_MAIL_SERVICE; no other sender exists in packages or apps. The kind waits for its own review. The decision page joins both exclusions rightly (workflow steps, and email only where the app has it). No word of the approved text, address or digest changed in the join.

## 6. Migrations 0280 to 0285
- Bodies compared: `staff_kind_never_opened` = 0277 plus one name. `staff_change_admitted` = 0277 plus the two clauses. `staff_reviewable_without_storage` = 0235 plus one shape. 0284's restated functions start from 0261 and earlier; 0272 to 0283 restate none of them. 0282 found its two places.
- Grants: none widened by the join; `staff_part_waits` has none.
- Readers 201, 202, 203, 207, 208: unique in each family and all in the tables an older server is held to.
- Snapshot: all that was in 265 keeps its order; 48 more functions; `attest_booking_approval` with `released uuid` first.

## 7. ci.yml
It is 330 shards now, not 327: 165 and 165, numbers 1 to 330 without a gap, the same set in package.json; 757 files. The numbered downloads hold at most 17 each, each shard exactly once. The bound and its test are unchanged. Longest shard 946 s of recorded time (328), then 934 s (2): near the 1,000 s line. No check became weaker.

## 8. Controls
6,571 in all; no name twice; every changed text stands exactly once; none was removed; none of this batch mutates an SQL text that a later migration replaces. 108 new, 27 re-pointed. `b267-finished-goods-wait-sql` proves the wall at review; "stops a prepared change" in its claim is proven by the test in `owner-clicks-finish`, without a control.

## 9. What meets BATCH-266 (tip 0b04ac42f)
**Numbers.** 266 uses 0280 to **0283** (not 0282). 267 becomes 0284 to 0289, in its present order. No conflict is shown. No function is stated by both. Named in: control files APPROVAL-FORM-2, BATCH-267, LINE-HOST-1, MAKE-STOCK-1, PAIRS-FIX-1, SEND-MAIL-1, SIGNIN-KINDS-1, TIME-TOTALS-1, UNIT-STOCK-2, X9-RECEIVE-BOOKS-1, X9-S2-RETURN; finished-goods.test.ts, staff-review-kinds.test.ts; comments in document-email.ts (both), resource-window.ts, move-approval-draft.ts, staff-review-kinds.ts and the migrations; ADR-0081, ADR-0088, posting-kernel-guarantees.md, the records.

**Git does not show these:**
1. opened-record.ts, `linkedOpeningProblem` (266): reads the steps as stored. With a rule on the action it would not see the rule's draft beside a Return that opens a record. Give it the merged design and `stepsOfMove`.
2. linked-step.ts, `declaresStockStep` (266): the same raw read. The answer stays right (a rule never hands over), but merged-steps.test.ts turns red.
3. **company-rule.ts, `companyRuleProblem`:** "cannot stand on an action that posts to the books or the stock" looks at the pressed action and at `madeBy` steps. With 266 an action's own Hand over or Return step also moves the unit's stock. Example: "Delivered" hands over a unit that is stock, and a rule stands on it: accepted, though the sentence forbids it. Refuse it there, with a test and a control, or write down why not.
4. semantic-operation-gateway.ts and linked-step-runner.ts: `stated` (266) and `asked` (267) must both travel through review, token, rehearsal and press.
5. 202 is taken in both, but in different families (surface here, operation there): allowed. The list in line-host.test.ts needs all of them.
6. PAIRS-1's pair list and customer B's word digests: 266 adds parts and words. Try the orders again, and say why before retaking pins.
7. The snapshot merges without a conflict and is wrong: make it anew.

**Conflicts, by hand:** opened-record.ts (266's rule, read with `stepsOfMove`); booking-slot-stock.ts (266 took the refusal away on purpose: keep it away, with the unused imports); document-posting-engines.ts (both readers); document-generation-draft.ts (keep `!t.share` and `share` and also `role`); surface-runtime.ts (rules first, then the summary, then what a Return opens; `standing` and the stated time both); ai-draft.ts, ai-draft-kinds.ts and customize-screen.ts (both texts); staff-kind-fields.json, unit-stock-compile.test.ts, line-host.test.ts.
**Generated anew:** ci.yml, package.json, run-matrix.sh, reachability-producers.ts, CLASSIFIED, CI-EVIDENCE-DOWNLOADS-1 (`evidence-download-unbounded` changed in both). Merges cleanly, read once after: staff-review-kinds.ts (266's two closed parts beside `partWaits`), docgen-capability-executor.ts, module-runtime-interpreter.ts, compiler.ts, projections.ts, render.ts, targets.ts.

## Not verified
Nothing was run: not the journeys, the red runs, the timings, the pins, nor the order of locks under load.

## Controls to dispatch

admit-approval-shape-sql admit-only-listed-kinds b267-finished-goods-wait-sql b267-finished-goods-wait-worker b267-refusal-names-hidden-type b267-rule-asks-its-own-button company-rule-answers-an-amount company-rule-busy-is-failed company-rule-called-off-keeps company-rule-changed-inside company-rule-check-unmerged company-rule-closed-list company-rule-condition-left-out company-rule-empty-field company-rule-empty-part-left company-rule-examples-skipped company-rule-guest-in-release-check company-rule-holds-a-connection company-rule-not-admitted company-rule-not-started-is-failed company-rule-older-kind company-rule-older-read company-rule-on-first-move company-rule-on-posting-action company-rule-on-save company-rule-order-by-id company-rule-other-output company-rule-own-step-left-out company-rule-posting-unseen company-rule-raise-each-press company-rule-raised-again company-rule-raised-gone company-rule-reader-always company-rule-reads-form-field company-rule-signed-in-draft company-rule-steps-answered-no company-rule-takes-hold email-address-list email-approved-by-a-machine email-bare-button email-earlier-went-unseen email-error-text-in-the-log email-handed-over-again email-of-a-paid-amount email-of-a-voided-document email-of-another-company email-old-amount-approved email-old-amount-sent email-second-unseen email-stand-in-says-sent email-through-another-service email-to-an-old-address email-without-its-passkey evidence-download-gap evidence-download-twice evidence-download-unbounded executed-file-prior-attempt finish-both-rights finish-box-listed finish-closed-sources finish-company finish-cost-guard finish-counted-once finish-day-before-cost finish-journal-right finish-late-cost-named finish-made-before finish-own-product finish-parts-wait finish-review-binds finish-setup-account finish-share finish-taxed finish-undo-added-cost finish-undo-out-on-hire finish-undo-place finish-undo-stock-left finish-undo-whole finish-used-for kinds-empty-is-today kinds-empty-sets-are-today kinds-mixed-set line-host-counted-once line-host-time-right link-later-item link-later-probe logic-block-review-quoting pairs-fix-account-never-guessed pairs-fix-account-on-the-books pairs-fix-delivery-side-closed pairs-fix-early-take-said pairs-fix-edit-keeps-approval pairs-fix-reviewed-pair-exact pairs-fix-stages-restate-stock pairs-fix-unnamed-writer-refused pairs-hours-billed-twice-over pairs-lost-connection-named receipt-books-expense reminder-of-an-old-amount reminder-sent-twice reminder-used-up-by-nothing shop-plan-booked-counts shop-plan-booked-elsewhere shop-plan-calendar-limits-stay shop-plan-cut-is-never-whole shop-plan-day-given-once shop-plan-double-booking shop-plan-down shop-plan-far-booking shop-plan-hidden-time-full shop-plan-mints-no-right shop-plan-nameless-said shop-plan-no-diary-no-plan shop-plan-one-per-type shop-plan-one-place-each shop-plan-other-company-counts shop-plan-other-work-nameless shop-plan-own-booking-once shop-plan-shared-day-once shop-plan-waits statement-already-replaced storage-change-prepared-without-storage taken-line-total-listed time-totals-company-predicate time-totals-delegated-company time-totals-delegated-requester time-totals-open-entries time-totals-parent-ceiling time-totals-parent-uncounted time-totals-permission time-totals-round-once-entries time-totals-self-link-sql unit-stock-books-company unit-stock-books-transfer-only x9-return-scope linked-doc-admission kinds-worker-wall kinds-storage-wall kinds-wall-before-staging kinds-closed-after-approval
