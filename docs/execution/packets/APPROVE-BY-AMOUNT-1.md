# APPROVE-BY-AMOUNT-1 — who must approve from which amount, and in which order

Status: IN PROGRESS
CI tier: pending full
Lane 2026-12-24, `packet/APPROVE-BY-AMOUNT-1` from `28e63b0b0`. Part 4 of the everyday map. Critical: rights, money, migration. No new role, right, grant for a person or table.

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
5. **Nobody approves their own.** The owner's own step may be given by the person who asked only when they are the only owner; it is recorded as such. One person's yes counts for one step.
6. **Seeing the amount.** Whoever may not read the amount is not told it, is offered no Approve and reads why; they may decline. Asked again when they decide.
7. **The form.** "By amount" on "Approval of a move": the amount, and up to three limits with a role or the owner. The reviewer reads every limit. The assistant writes the same change.
8. **Closed in the real sign-in.** It waits for its own name, `staff open-kinds approvalAmount --ruling ...`, in the worker and in SQL, and its author needs the owner's seat.

