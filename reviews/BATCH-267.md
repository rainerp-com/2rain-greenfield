Verdict: ACCEPT
2b5dbb23beb410ea054eedd93a5c972fece177b6

Second read: only what is new since 3ef4878eb, which I accepted earlier: da467462c, 318b697e6, and the merge of BATCH-266. The hand-made parts of that merge are in 5bbc6e63c; 2b5dbb23b itself changes only the record. All by reading and by scripts over git; I ran no test, no database and no control.

No blocker found.

## 1. Stock parts that wait for a named ruling: done
- Three names: `finishedGoods`, `goodsBack`, `approvalStock`. Worker (`partsHeld`/`partWaits`, staff-review-kinds.ts), SQL (`staff_part_waits`, 0289) and both forms ask the same question. The test tries each name in SQL and in the worker: each opens itself and no other.
- Finished goods bring their own document that takes them out again; it does not ask for `goodsBack` as well. Opening `goodsBack` does not open finished goods.
- An approval WITHOUT the stock question is unchanged: `approvalStock` is asked only when the change is an `extendLifecycle` with `stock`, or when the record's action takes stock. In that case the form refuses in words until the part is open.
- A list with nothing in it is an empty list and never NULL (0277, coalesce), so the new EXISTS cannot let a part through by accident.
- Parts that no form writes (one document for each linked record, shares, credit for unused time, down time, early stop of the charge) are now refused inside every set, in worker and SQL, with a test, and no name opens them.
- The author now reads "closed again while it waited" on the line of the change.
- NOT closed, and named in the record for the owner: new record with lines, cost of taken stock, part of a slip back, ordering what is short, drafted credit note, invoice of "Add to a record type", booked record, price rule, customer credit refund, starter apps. So some forms do still carry money, stock or bookings without a row, as before 265.

## 2. What git does not show
- `companyRuleProblem` refuses a rule on an action whose own Hand over or Return moves a unit's stock, or opens a record. It reads the merged list. Test for both; control for the stock half.
- `linkedOpeningProblem` and `declaresStockStep` read the merged steps, and their type now asks for the merged design. No other raw read came in with 266.
- Snapshot: every object of BATCH-266's snapshot keeps its order, new ones are added between; `attest_booking_approval` with `released uuid` stands first. Whether it equals a fresh database is for CI.
- Customer B's word digests were taken again: four of five moved (offered targets, prompt, schema, words), because 266 adds words to the assistant's text. The digest of the change itself and the pins of B's release did not move.
- Pair list: test/helpers/block-pairs.ts holds 266's words. The record does not say plainly that the orders were tried again AFTER 266 joined (small point 1).

## 3. Files joined by hand: nothing dropped
I compared every line that either side had added with the merged file, in all product files both sides touched. The only lines missing are those replaced on purpose.
- semantic-operation-gateway.ts: `stated` and `asked` both in the request and both passed on. They cannot meet on one action: a stated time counts only where a unit's stock moves (linked-step-runner.ts:989), and a rule is refused there.
- linked-step-runner.ts: imports of both sides. booking-slot-stock.ts: 266's removal of the old refusal kept, unused imports gone. document-posting-engines.ts: both reader floors. document-generation-draft.ts: words only without a share, the share, and the role.
- surface-runtime.ts: rules, then the summary, then what a Return opens; the held warning leaves out skipped steps; the stated-time fields are there.
- The long texts in ai-draft-kinds.ts and customize-screen.ts hold every sentence of both sides.
- 266's `staff_member_closed_part` (0283) stands: no later migration restates it.

## 4. Migrations and readers
289 files, no number twice. Nothing of 266 below 0284 was changed. 0284 to 0288 are the same bytes as before under their new numbers. No function is defined twice between 0280 and 0289. No control's declared text holds an old number, and none names words that its test lost in this merge. Readers: no clash within a family.

## 5. Page reads
- test/performance/page-budgets.ts is the same as in main and in 266: no ceiling moved.
- The reads of sent emails use `withTrustedRequestRead`. The one new `withTrustedRequestTransaction` is in the send action, not in a page.
- Not quite as the notes ask: `staffOpenedKinds` still opens a transaction of its own (customization-service.ts:4336), and the Customize forms now call it in two more places (small point 2).

## 6. ci.yml and controls
- 342 shards in two lists of 171; every number once. Each numbered evidence file is fetched by exactly one download; the largest holds 18.
- 6,665 controls: no name twice, every text exactly once in its file, none lost from 266 or 267.

## Small points (none stops the batch)
1. The final record should say whether the pair list ran after 266 joined. Its gate, control and "not verified" lines are still placeholders (@@GATES@@ and others).
2. `staffOpenedKinds` as a page read: with a stock part on offer, the Customize form costs one more transaction. No budget covers that page and the answer is right. Moving it to `withTrustedRequestRead` would follow the rule.
3. No control covers the half of `companyRuleProblem` about an own Return that opens a record; the test does.
4. The assistant's draft still lists "goods back" as possible while it is closed; the change is then refused in words.

## Not verified
Any test, compile, type check, database, page budget run or control: nothing was executed. The pull request's own full run is the gate.

## Controls to dispatch
admit-approval-shape-sql admit-only-listed-kinds b267-finished-goods-wait-sql b267-finished-goods-wait-worker b267-refusal-names-hidden-type b267-rule-asks-its-own-button b267-rule-on-stock-hand-over company-rule-answers-an-amount company-rule-busy-is-failed company-rule-called-off-keeps company-rule-changed-inside company-rule-check-unmerged company-rule-closed-list company-rule-condition-left-out company-rule-empty-field company-rule-empty-part-left company-rule-examples-skipped company-rule-guest-in-release-check company-rule-holds-a-connection company-rule-not-admitted company-rule-not-started-is-failed company-rule-older-kind company-rule-older-read company-rule-on-first-move company-rule-on-posting-action company-rule-on-save company-rule-order-by-id company-rule-other-output company-rule-own-step-left-out company-rule-posting-unseen company-rule-raise-each-press company-rule-raised-again company-rule-raised-gone company-rule-reader-always company-rule-reads-form-field company-rule-signed-in-draft company-rule-steps-answered-no company-rule-takes-hold du-already-out-again du-down-unit-offered du-due-keys-in-step-order du-hire-without-its-stock du-hours-over-no-time du-lapsed-not-found du-late-booked-now du-older-reader du-other-company du-other-stock-than-read du-return-without-check du-right-not-asked du-too-far-back-offered du-two-returns-one-key du-typed-time-dropped email-address-list email-approved-by-a-machine email-bare-button email-earlier-went-unseen email-error-text-in-the-log email-handed-over-again email-of-a-paid-amount email-of-a-voided-document email-of-another-company email-old-amount-approved email-old-amount-sent email-second-unseen email-stand-in-says-sent email-through-another-service email-to-an-old-address email-without-its-passkey evidence-download-gap evidence-download-twice evidence-download-unbounded executed-file-prior-attempt fg-reason-older-reader finish-both-rights finish-box-listed finish-closed-sources finish-company finish-cost-guard finish-counted-once finish-day-before-cost finish-journal-right finish-late-cost-named finish-made-before finish-own-product finish-parts-wait finish-review-binds finish-setup-account finish-share finish-taxed finish-undo-added-cost finish-undo-out-on-hire finish-undo-place finish-undo-stock-left finish-undo-whole finish-used-for gt-opened-has-nothing gt-opened-without-its-first-move gt-refused-part-left-out kinds-closed-after-approval kinds-closed-part-worker kinds-empty-is-today kinds-empty-sets-are-today kinds-mixed-set kinds-storage-wall kinds-wall-before-staging kinds-way-round-approval-of-edits-worker kinds-way-round-approval-worker kinds-worker-wall line-host-counted-once line-host-time-right link-later-item link-later-probe linked-doc-admission linked-step-no-time linked-step-return-no-time logic-block-review-quoting loser-at-the-invoice pairs-fix-account-never-guessed pairs-fix-account-on-the-books pairs-fix-delivery-side-closed pairs-fix-early-take-said pairs-fix-edit-keeps-approval pairs-fix-reviewed-pair-exact pairs-fix-stages-restate-stock pairs-fix-unnamed-writer-refused pairs-hours-billed-twice-over pairs-lost-connection-named receipt-books-expense reminder-of-an-old-amount reminder-sent-twice reminder-used-up-by-nothing sets-one-closed-member shop-plan-booked-counts shop-plan-booked-elsewhere shop-plan-calendar-limits-stay shop-plan-cut-is-never-whole shop-plan-day-given-once shop-plan-double-booking shop-plan-down shop-plan-far-booking shop-plan-hidden-time-full shop-plan-mints-no-right shop-plan-nameless-said shop-plan-no-diary-no-plan shop-plan-one-per-type shop-plan-one-place-each shop-plan-other-company-counts shop-plan-other-work-nameless shop-plan-own-booking-once shop-plan-shared-day-once shop-plan-waits statement-already-replaced storage-change-prepared-without-storage taken-line-total-listed time-totals-company-predicate time-totals-delegated-company time-totals-delegated-requester time-totals-open-entries time-totals-parent-ceiling time-totals-parent-uncounted time-totals-permission time-totals-round-once-entries time-totals-self-link-sql unit-stock-books-company unit-stock-books-transfer-only x9-return-scope
