Verdict: ACCEPT
ee83dea5bba39c79793fc60000003ce186468faf

Second read: the cures of B1 and of rulings R1 to R4, range d2ac7ae66..ee83dea5b without what comes from packet/BATCH-283. Read with git only; no test and no control was run.

## Blocking
None.

## Filed (worst first; none stops the packet)
1. The gates after the cures are not in the record. Its status reads "BUILT (gates run after the cures of the review)", yet the counts of the new files are the old ones (`going-out-paid` 10 and `bills-paid-customize` 4, before four and three tests were added). Run the new files and the two controls named below again, and write the real counts, before CODE FINAL.
2. `packages/canonical-model/src/bills-paid.ts:281`, `letThroughStages`: the exemption belongs to the stage as it is now. A record that "Let go unpaid" brought there before the rule was made, when it asked no reason and showed no figure, goes out unasked. Nobody held it before, and Customize cannot take an action off, so no everyday action can leave such records behind. The record names it; the approver's sentence should too.
3. The yes of a let-go is to the figures of that moment. A bill made afterwards, or a payment taken back after a let-go of a paid record, is not asked at the hand-over while the record stands in that stage. The record names the second half only.
4. `apps/web/src/bills-paid-form.ts:18`: the ticks are posted by position (`held0`, `held1`). If somebody publishes another kind of held money while the form is open, a tick can land on another kind. The approver's sentence names what counts, so it is seen before it is live; post the kind itself when the file is next touched.

## 1. Ways into the stage: B1 is cured
- `otherWaysInto` (`bills-paid.ts:195`) counts every action into the stage that does not itself let go by this rule, an action the design holds without a button of its own (the supplied orders move so), every declared move of an engine, a posting's stage, the stages of an open amount, and a customer's own answer, also when that answer presses the let-go action itself. The first stage is never free. If one is found, the stage is asked like any other: it fails to the safe side.
- Another let-go action counts only if its yes was to at least as much (`asksAsMuch`: no smaller share, no kind of held money the rule leaves out).
- I followed every writer of a stage in the census (`test/architecture/record-state-writers.test.ts`). A button, a linked record's step, a workflow, company code, a ticked row, a scan and an undo all press an action of the design, through the one writer that asks its conditions. A file import cannot write a stage: the stage field is not one of its columns.
- Customize refuses in words whichever comes last: when the rule is made (`bills-paid-draft.ts`) and after every later change (`apply.ts`), so also for the assistant and for a proposal of company code. A change that is replayed is not refused, and the compiled stage is then closed by itself.
- Two at once: the record's row is held FOR SHARE while its stage is read, in the transaction that hands over.
- The case of B1 (180.00 paid, taken back, "Go on site", hand over) is a test on PostgreSQL. The slip has its own: its "Open" stage is now also led to by a let-go action, and the older refusal there must still hold.

## 2. The money
- R1 right: funds are kept by kind and currency, only ticked kinds are added, the others are named as held and not counted. Deposit 500.00 held, rent 180.00 unpaid: refused, and the sentence says so.
- Unchanged and still right: several bills, part payment, credit note, another currency, a void bill, another company's bill. Held money counts total less balance, so what a bill has used is not counted twice.
- R2 right (`booking-capability-executor.ts:2036`): an exchange of what is out asks the same question under the same lock; one that is only booked is not asked. One live booking per role, and exchange is for single units only, so the state read answers for the right booking; its revision stops one that goes out in between.
- R3 right. R4 right (`booking-capability-executor.ts:1019`, `1988`): only a press refused for this reason, whose key already has this person's receipt, is sent again without the question. The booking engine returns the first result, and refuses the key for another action, input or release (`booking.requestKeyConflict`), so nothing new can go out that way.

## 3. Who lets one go
Unchanged: an action with a right of its own, a reason that must be filled, the figures read and bound to the yes, and the person, action and reason in the history.

## 4. Rules without ticks
None counts any held money. That is stricter than before (a deposit used to pay where nothing was marked): nobody is let out who was held. The rule was never on main.

## 5. Tests and controls
The new control `going-out-only-let-go-is-free` takes away exactly the cure and must fail on "asks nothing". `going-out-asked-at-the-hand-over` now also covers the exchange. No older assertion was removed; two pins of what is offered moved with the ticks.

## 6. Grants
None. 0394 is byte for byte the 0393 I read; the new 0393 of BATCH-283 touches none of its three functions. The receipt and state reads that are used exist, and the runtime already had them.

## Not read
What BATCH-283 brought in, `package.json` lists beyond the conflict, the prompt-size arithmetic.
