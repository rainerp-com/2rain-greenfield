Verdict: ACCEPT
87a80b3552728ae887ed1cea0695c19b811b82fc

# APPROVED-AMOUNT-1, round 2: B1 is cured
Read: only the difference 0e79f79b0..87a80b355 (code final e13b0c5be; after it only the record changed). Nothing was run by the reviewer; the results of tests and controls are the lane's own.

## B1, as ruled
- `insideApproved` (`packages/canonical-model/src/approval-amount.ts:418-430`), asked only in `amountsChangedSince` (`approved-amount.ts:459-463`): an order's own total, both amounts known, the same currency, not above the approved one. The page and the three buttons read that one function. An amount typed on a record, or a total of a company's own record type, stays held exactly, down as well as up.
- The guard on the writes (`keepApprovedAmount`, the five writers, the amendment) has no changed line.
- Tests with figures: 900.00 closed at 6 of 10 is saved at 540.00, no "Changed since", the button makes its record; then 720.00 refused and 900.00 saved; 900.01 refused; 540.00 USD of an approved 900.00 CAD refused. Controls `apa-inside-bound` and `apa-inside-currency` each remove one half.

## Does the cure open a way round? No
- Lower, use, raise again: the only free way down is closing a line at what was received. From 540.00 the only total that can be saved is 900.00 again, which was approved. The total is never above it, and receipts and supplier bills follow the quantities received.
- Something else behind an equal or lower total: once released, the generic edits of an order and of its lines are refused (`editableStates`, `purchasing/definition.ts:1647`; the lines inherit it), so supplier, item, price and currency stay. Only the ordered quantity can be amended.
- The other two changes of the difference are right: the refusal no longer sends people to Customize for a built-in order, and a linked step now says the rule in words, without the figure.

## Filed (round 2)
1. An order of two lines, A 10 x 90.00 and B 1 x 100.00, approved at 1,000.00: A closed at 6 (640.00), then B amended to 4.6 gives exactly 1,000.00 and is saved. The approval goes by the amount, and this was so before the cure; a company that wants the quantities held as well has the approval of changes.
2. The neighbour tests ran before the cure, except two files; the batch's full run covers the rest.

---
# Round 1, at 0e79f79b02cd3ebc830cc41a2d6b992b98ba1c99: REVISE (kept for its join notes; B1 is cured above)
# APPROVED-AMOUNT-1: an approved amount changes only after the approval is taken back
Read from the code against base 13bc904ac. Nothing was run by the reviewer: the blocking point is proven by reading, not by a run. The record still has the placeholders CONTROLS and GATES. The guard on the writers is right; one point in what comes after it.

## Blocking
**B1. An approved order that is closed short can never be used by a button again.**
- Scene: a purchase order of 10 x 90.00 = 900.00, "Release order" approved by amount. 6 arrive. "Close open remainder" sets the line to 6; the order is now 540.00. The piece leaves that free on purpose (`purchasing-order-lifecycle.ts:328-339`, and "Choices" of the record). The company has a Customize button on the order that makes a record from it, which purchase orders allow (`generationSource`, `packages/domain/src/purchasing/definition.ts:811-830`).
- What happens: `requireAmountAsApproved` (`docgen-capability-executor.ts:1046`) compares 540.00 with 900.00 (`amountsChangedSince`, `approved-amount.ts:432-482`) and refuses: "Approved at 900.00 ..., now 540.00. Nothing was made from it. Take the approval back and ask for it again. No action does that here yet: add one in Customize, or make a new record."
- There is no way out. No action leads a released order back to draft; Customize refuses actions on a built-in type (`apply/lifecycle.ts:167`); an order with receipts cannot be cancelled; the quantity cannot go back to 10, because the rest is not coming. The order's page also says for good "Ask for the approval again before a bill or an order is made from this", which is wrong here. Before this piece the button worked.
- Right: 540.00 of an approved 900.00 is inside what was approved. The button works and the page says nothing.
- Smallest cure: in `amountsChangedSince`, where the amount is the order's own total (`amount.kind === 'orderTotal'`) and the currency is the same, an amount at or below the approved one is not "changed". The guard on writes stays exactly as it is: an amendment down that is not a closing at the received quantity stays refused. The page and the button read the same function, so one place cures both.

## Tests owed
1. For B1: 10 x 90.00 approved, 6 received, remainder closed, 540.00: the button makes its record and the page has no "Changed since". Then the line amended to 8 (720.00) is refused and to 10 (900.00) is saved. With a control: an order changed before this version to 1,800.00 is still refused.
2. The closing itself: no test closes a line of an order approved by amount. The exemption is a claim about money and wants its own test (900.00 to 540.00 is saved, the approval stands).

## Traced, no finding
- Page, assistant, linked steps, automations, calculations, a refresh of totals, undo and a move that asks for values all end in the interpreter's five writers, which ask before and after in the same transaction; an import only makes new records.
- Lines added, changed, archived or moved to another record; the link the amount is worked out through; another record's rate changed, then a note saved: 980.00 stays 980.00.
- Went through at 500.00 where nobody had to approve: another free amount is saved, 1,020.00 is refused. Approved before the move went by amount: any change is refused. Changed before this version: shown, the next step refused, writing back 980.00 open.
- Closing a line cannot raise a total: the receiving kernel admits no over-receipt, and the over-receipt percent of the settings is read nowhere in it.
- Whether an approval stands is read from the named moves, in the trusted tenant and the named company. The figure is said only to somebody whose own read shows it. No right, role or grant to a person. Locks: line, then record, FOR SHARE, both already held more strongly by the writer.

## For the owner to know (his brief orders it, so it does not block)
A company that lets a change of the ordered quantity be approved as well can ask for 900.00 to 1,800.00 and have it approved, and applying it is then always refused, because the release approval still stands and an order has no way back. A released order approved by amount can therefore never grow; the way is a second order. The record says so under "Choices" and "Filed".

## Join notes
- 278 (LINK-SET-LATER-S3) changes the interpreter heavily, and `docgen-bill.ts`, `docgen-capability-executor.ts`, `serving-gateways.ts`. `updateRecord`, `insertRecord`, `setRecordLink` and `setArchiveState` have other arguments here (the scope, or the view): every caller that 278 adds must pass them, `refillRecord` first. Joined test: a link set later that would fill the amount of a record approved at 980.00 is refused whole; one that fills another field is saved.
- 279 STAGE-BILLS-1 rewrites much of `docgen-bill.ts`: keep the one question right after the source lines and header are locked, also when a stage prepares the bill. Joined test: changed before to 1,020.00, the stage's bill is refused.
- 279 RENT-STOPS-1 changes the interpreter in a few places; keep both.
- 280: no meeting found by file names; not read in detail.
- 281: the migration is provisional 0353, as in six other pieces: renumber. FEE-AT-28-1 meets this piece in no function: Generate bills by its own rates. TASKS-REPAIR, task 21, can use a record type without lines after the join.

## Filed
1. The refusal offers "add one in Customize", which is not possible for a built-in order.
2. An order raised by an amendment before this version (900.00 to 1,800.00) and received in full has no way back either; its buttons stay refused. Say it in the record.
3. A proposed change is refused only when it is applied; asking at the proposal would be kinder.
4. Fill CONTROLS and GATES in the record.
