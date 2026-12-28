Verdict: REVISE
4ac575fd77a1817a213983a6546e4ce5ed0bd41b

Range 462244ce2..4ac575fd77, 118 files. Read with git only; no test was run. Everything below comes from reading. Names and amounts are invented.

## Blocking

### B1. Open bills of the start day can never be brought in once Issue needs a yes (a broken page)
- Where: `packages/postgres-provider/src/record-state-move.ts:160-197` with `open-item-capability-executor.ts` `#carryIn` (5241 on); the design check `packages/canonical-model/src/move-approval.ts:131` `issueProblem`.
- Case: Norrland Weaving puts "Issue above 1,000.00 needs the head" on its supplier bill, and has "Open bills at the start day" on the same type. It brings in 40 old bills. Each one is refused with "This action needs an approval of the current version of the record", also one of 80.00, also one the head approved.
- Written: `#carryIn` moves the draft to open through `#update`, which calls `assertRecordStateMove`. The loop skips other operations only for `transitionStateEffect`. "Carry in" is a capability effect that starts from the same draft stage, so the Issue's gate is asked. Nothing on this path uses a yes up (`#useApproval` is called for the operation that carries the approval, and "Carry in" carries none), and the "below the limit" way out holds only for `operation.operationId === writer.operationId`. No answer of a person can satisfy it.
- `issueProblem` refuses the two other acts that issue by themselves (card payments, issue with use) in words. It does not know this third one, so the design is accepted.
- Tried to disprove: no handling of the start day in `move-approval.ts`, `approval-lines.ts`, `compiler/move-approvals.ts`, `apply/approval.ts` or `apply/opening-bills.ts`; no test joins the two. The only ways round it are to bring the bills in first or to take the approval off for a while.
- Right: a bill issued in the old system before the books start was issued before the rule. The brief lets those stay payable.
- Smallest cure: let the bound carry-in operation of the same type pass this gate, by its binding and not by a name (it has no lines, and the kernel allows it only for the start day). Or refuse the pair in the design in words. One test: rule on, an old bill of 80.00 and one of 2,000.00 come in, a new bill of 2,000.00 still waits.
- If it is let through, say in the review of the rule that old bills brought in need no yes.

### B2. A price in another unit goes through in silence (a bill issued without the yes it needs)
- Where: `packages/postgres-provider/src/approval-lines-read.ts:198-207`; the check has no unit (`packages/canonical-model/src/approval-lines.ts:74`); the words `packages/customization/src/render.ts:4077`.
- Case: a company's own order and bill, each line with a Unit. Ordered 10 boxes of 12 at 12.00 (1.00 a piece). Billed 120 pieces at 1.50, so 180.00 instead of 120.00. The rule "price at most 5 % above the order" compares 1.50 with 12.00, finds nothing, and the bill issues and can be paid. Nobody is told. The other way round (agreed 1.00 a piece, billed 12.00 a box) asks for a yes that is not needed; that side is safe.
- Written: a missing figure or another currency is "not let through in silence". Another unit is. The author and the approver read "A line that cannot be compared, because a figure is missing or the currency is another, counts as over" and nothing about units. Only the lane record says units are compared as written.
- How far it reaches: on the ready purchase design with goods the kernel refuses unequal units (`billClaim.unitMismatch` in 0348, `PROGRESS_UNIT_MISMATCH` in 0149), so it is safe there. A quantity limit on the same line also catches this case (120 against 10). What is left is a type a company built with a plain link and a price limit only, which is what this lane offers.
- Right: it must ask, not convert and not refuse: both figures and both units shown, and a person decides.
- Smallest cure: a check may name the unit field on each side, as `documentMatches` already does (`unitFieldId`). Both given and unequal, or one empty: over, as with a currency. Where none is named, the preview says that units are not compared. One test each way.
- This is my judgement of weight: the lane chose it openly in its record. If the orchestrator rules that a sentence is enough, the sentence in the form and in `APPROVAL_BY_LINES_WORDS` is still owed.

## Filed
- Filed: the account for money paid ahead can only be `prepaid_expense` or `other_current_asset` (`apply/open-item-posting.ts:121`); the ledger's own `supplier_prepayments` (starter account 1600 "Prepayments to suppliers") is not offered. An accountant who wants 1600 cannot choose it.
- Filed: a line's amount is typed apart from price times quantity: price 10.00, quantity 5, amount 500.00 passes a price and a quantity limit. Only a check on the amount, or the amount step, catches it. Say so in the form.
- Filed: the file's view keeps its own filters. A view filtered to "Open" leaves out a payment the press made and settled, while the page says "What this press made, and nothing else" (`tick-actions.ts:1084`). Compare the counts, or refuse a filtered view there.
- Filed: that link stands only on the page where every row was done, not where some rows wait or changed.
- Filed: `onlyTicked=yes` or `only=` without one valid id gives the whole list instead of an empty one (`list-declaration.ts:192, 627, 655`); only CSS hides the button.
- Filed: the file starts with a byte order mark and `csvCell` puts `'` before `=`, `+`, `-`, `@` (`list-declaration.ts:1074, 1193`). Safe in a spreadsheet, but a bank may refuse the mark, or read `'+46...` as part of an account. A company should be able to see this before the first upload.
- Filed: a payment voided after the press is still in the file of its link.
- Filed: a bill credited in full still uses up its quantity (only draft, void and cancelled do not count). It asks once too often; safe side.
- Filed: two lines that reach one order line by different links (one through the arrival, one directly) are not counted together.
- Filed: who may not read the agreed price can find it by trying prices on an own draft. It lies in the nature of the rule.
- Filed: the record says the named record is locked. Only an advisory lock is taken, and only where lines are counted together. I found no harm in it.
- Filed: the record still has `GATES_HERE` and "last gates running"; the numbers are owed before the join.

## What held
- Ways in: Issue locks the bill, uses the yes up in the same transaction, and the one state writer refuses without it. Page, ticked rows, role, plan, workflow, assistant and file all reach that writer. The yes binds the lines, both figures, the amount and the release, so a changed line, a changed order or another bill's quantity asks again. It is used once.
- Limits: whole-number arithmetic, strictly above. 10.50 passes and 10.51 asks. 6 and 6 of 10 is over by 2. Two people at one moment are put in order by a lock per named record, and the count is read again after it.
- Acts that issue by themselves with a card or with their use are refused in the design.
- Money paid ahead, followed by hand: pay 500.00 (payable 500 D, bank 500 C); set aside (prepaid 500 D, payable 500 C); use 200.00 (prepaid back to payable, bill 200.00 to expense, applied); 300.00 back (bank 300 D, payable 300 C). End: payable 0, prepaid 0, bank -200.00, expense 200.00. More than is left, another supplier, company or currency is refused. A held amount cannot be voided from under its use.
- Rights: no new right, role or grant. No GRANT, REVOKE or SECURITY DEFINER in 0393; `search_path` unchanged. Two parts wait for the owner by name: `approvalLines` and `supplierMoney`. The figures are kept from who may not read them; the count is told.
- 0393 restates `staff_reviewable_without_storage`, `staff_part_waits`, `staff_approvals_kept`. Compared line by line with their newest older texts (0300, 0379, 0300): only additions, nothing lost.
- RULE ZERO: existing blocks were widened; no type name in runtime code and no page of ours. The proof uses "loom agreements", a made-up type.
- Company that chose nothing: the new keys, floors and texts appear only where declared. `company-rule-pins.json` moved because the assistant's guidance grew, not because of a design.
- Older controls: each of the nine repaired ones still breaks the same rule in the moved text; the others only point to 0393. No older test lost an assertion. The CI shard list is the old one plus 840, none lost.
- The twelve new controls each name a sentence that can go red. The race of two people is covered by `bc-other-bills-count`, though the record says it has no control.

## Not read, or read only in part
- Merge of two suppliers: only the change in `record-merge-owed.ts`; the merge of a bill with a standing yes was not followed.
- Closed period, and void in every order: taken from the ledger's own unchanged checks, not followed step by step for the new documents.
- Plans, workflows and the assistant: that they end at the one state writer, yes; what each tells the person after the refusal, no.
- The assistant's texts and `render.ts`: skimmed.
- No test and no control was run; the lane's gate results are not in its record.
