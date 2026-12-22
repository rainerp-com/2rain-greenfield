Verdict: REVISE
0f92dfe006982a61ad2a8290d18cd359be408864

Independent review, round 2, by reading (round 1 is kept as `BILL-TAKEN-1.r1.md`). Range: the packet's own commits after 26e97e289, and what its ten merges changed by hand. PRICED-SUPPLY-1 9c40a591b, HOURS-TO-BILL-1 ddcaf5c02 and TAKE-QUANTITY-1 650485b10 are accepted elsewhere and were not reviewed again. Four small scripts of pure functions were run on an extracted copy; no database, no test suite.

The database rules hold. I found no order of take, put back, bill, remove, move, void and issue in which a button bills one slip line twice or loses it without a word. Two of the three round-1 defects are closed only on the path their test walks.

## Blocking defects

**1. A discount is still billed away in silence when the button is added by "Bill lines on an invoice" or by the assistant (round-1 defect 1, second path).**
Only the "New record with lines" form names the line total to compare with (`linked-document-draft.ts:495`). The other two builders go through `draftLineBilling`, which calls `lineBillingMember(target, label)` without a total (`document-generation-draft.ts:1084`). Without it the engine reads no total (`docgen-taken.ts:104`), so `typedTotalSentence` is null and neither the page before Confirm nor the press says anything. The packet's unit test pins this: `totalFieldId, undefined` (`taken-billing.test.ts:248`). This is the only way to add the button to an order type that already exists, and `bill-taken-drafts.test.ts` publishes exactly such a button.
- Typed: 10 at Quote 5.00, Charge 45.00 agreed. Take 7, press: 35.00. Take 3, press: 15.00. Billed 50.00, not 45.00. Nothing is said before, after, or in the approver's text.
- Calculated: Charge = quantity x Quote less "Percent off". I built this order with the real Customize functions. The order shows 45.00 for 10 at 5 less 10%; the button bills 50.00.
- What the owner reads when choosing, from that run. Bill lines: "Quote is the amount that is billed. Charge on the same line is another amount and can differ; it is not billed." This button: "what was taken x Quote", nothing more. The words are switched off by hand for `taken` (`document-generation-draft.ts:952`; `render.ts` returns before `pricedBillWords`). The rendered approval text contains neither "Charge" nor "Percent off".
- Claim 4 of the record ("The person reads before Confirm ... a typed total that is not quantity times price") is untrue for these buttons, and the ruling "the result decides holds for you too" is not met for a calculated amount.

Fix: a listed "what was taken" choice names the line's other amount and carries it as the total: the calculated one when the line works it out from the price, otherwise the owner chooses it or says there is none. The description, the approver's text, the page and the press then say it as on the form path. When the line's own rules take a discount off that price, refusing the line, as Bill lines does, is truer than a note; that choice is the orchestrator's. "typed on the line" is false of a calculated amount: say "the line's Charge".
Also stop offering "what was taken x Charge" when Charge is calculated from the quantity: 10 taken x 45.00 = 450.00.
Tests: the button drafted from `customizationTargets` and by the assistant, a line of 10 at 5 with 45.00, typed and calculated: both amounts on the page before and after. One control that drops the total from this path.

**2. After an edited order line the press still says goods are "still to bill" that are already on a draft (round-1 defect 3, one press later).**
`claimed` counts issued rows (`docgen-bill.ts`, inside `if (row.issued || (taken && !now))`) and what THIS press drafts. An unchanged row on the button's own open draft only becomes `covered`; a row on a live draft of another bill type is skipped too (`if (!row.issued) continue`).
The packet's own Order 10, one press further: 10 at 5, take 7, bill and issue 35.00. Edit to 12. Take 5, press: draft 25.00, "nothing more of it is to bill". Press again: "35.00 stays billed on CB-1; 5 EA of 12 EA is still to bill, at 5 each, once it is taken. Nothing new to bill on Order 10." The 5 were taken and are on the open draft. The record page beside it says 12 billed by button.
The person is told that 25.00 is missing and that the button will not bill it. The way out is to type it by hand, and the customer pays 25.00 twice: the harm of round-1 defect 3. A refused press that leaves lines waiting on their draft says the same untrue figure.
Fix: count every live claim of the line, own drafts and drafts of other types included; name separately what is on a draft ("25.00 is on an open draft").
Test: in that case press a third time with nothing new; and once with the button moved to another bill type. One control.

## Is round 1 closed
- **1:** closed for the order form. Notes stand on the Task result and in the stored receipt; a press that drafted nothing never reads "done"; both amounts are read before Confirm. Open on the second path (above).
- **2:** closed as asked. A line that takes no stock is named on every press, before Confirm and in the approver's text. It is still never billed by any button; the record says so.
- **3:** the advice to void a correct bill or type a line is gone. Open for goods on a draft (above).
- The notes of round 1: goods put back after issue are named on every press and on the page; another live draft is named; `supplyDuplicate` refuses in words.

## Worked out and held
- **Moved button:** a line or draft removed on the other type is released and billed again in one transaction; when the press is refused nothing is released and the next press finds it; a live draft is named with its total and the way out; a type that is gone keeps the claim and says so; issued counts until voided.
- **Two at once:** same button: one lock. A draft issued in between: the press re-reads it under a share lock and refuses. Goods and time in the same second can give two drafts, never a double amount; the record says it.
- **One draft for goods and time:** both orders are tested. Customer, currency and company must match. A draft that prices its own lines is refused at design for both. The presser needs no right to the draft's lines and is told nothing about them.
- **Bill time unchanged:** compared line by line with ddcaf5c02. The choice of types, the lookup and the words are the same code moved; asking its own `$time` rows adds nothing, because those drafts are already its first choice. Only the right to read the other draft's lines is new, as the record says. Bill lines asks more kinds of rows now, but Customize allows one such button per record type and bill type, so nothing changes there.
- **Arithmetic, run:** 7, 4 and 6 at 5.00 = 35.00, 20.00, 30.00; 2.5 at 1.23 = 3.08; 0.5 at 0.05 = 0.02; 0.7 at 0.05 = 0.04; 3 at 0.005 = 0.02; 1 at 0.025 = 0.02 (half to even). Never the whole line's amount for a part. A line that can be entered in another unit is refused at design; a different unit on the slip refuses the line.
- **Migration 0231:** byte for byte round 1's file. Against the last live bodies (0159, 0159, 0082; no later migration up to 0241 replaces them) `open_item_supplied_forward`, `open_item_supply_lines` and `open_item_mark_supplied` keep every line and only add. Grants as the design names.
- **Typed bills:** true as a warning, and the record says it is not a lock. A bill naming another order is left out, void ones too, and lines a button drafted are not called typed.

## Not blocking, fix in the same round
- The typed amounts are sums of bill LINES, but only the right to read the bill is asked (`toldBill`, and `billedQuantities` before Confirm). This packet closed the same leak for the other draft's total: use `draftReads(issue)` in both places. Claim 6 is not true until then.
- The warning before Confirm counts goods of a removed draft as billed, so typed bills are first named after the press.
- "A draft bill is corrected by pressing the billing button again" is wrong for a draft of another type: its line must be removed there.
- "It is free to bill again" is also said when those goods came back or their order line is gone.
- The Customize form over these choices still says "drafts the line amounts" and "earned on the day you press it"; both are false for what was taken.

## Tests and controls
- All 26 controls remove what they name; the kills name the right sentence. The re-pointed ones keep their mutation: `taken-returned-bill-named`, `taken-priced-document-refused` (now through `copy`), `priced-supply-checked-after-pricing` and the two BUILDER ones.
- By script, 1566 older and new entries whose file changed since round 1: every `original` occurs exactly once. No assertion was weakened; the two that changed say more. 22 of the 26 were not run again after the last merge. Nothing guards defects 1 and 2.

## Join notes
- **BATCH-256** (be170d935). Migration 0231 becomes 0242; six controls and `taken-claims.test.ts` name the file. Rung 146 merges silently BELOW 147 to 152: make it 153, or an older runtime accepts the release. Shards 211 and 212 are taken; 249 is the highest there. `CLASSIFIED` (1619 there, 1578 here): recount. Regenerate the schema snapshot.
  - Text conflicts: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, `expected-red-live-target.test.ts`, `plain-refusals.ts` (keep both branches), `surface-composition.ts` (keep the cautions list in the longer line), `docgen-time.ts` (take this packet's shared lookup; the batch's `readsOf` is `draftReads`).
  - `docgen-bill.ts` merges by itself: check that `refuseWith` still passes the names to `oneSentenceEach`.
- **CREDIT-PART-1 (in 256): needs a ruling before the join.** An invoice with a live credit cannot be voided, and rule 3 here knows only a void. 7 billed, 2 back, credited 10.00: every press and the page still say "Void CB-1", the void is refused, and the other 3 can never be billed by button until the credit and then the bill are voided. Nothing is overbilled. Smallest: say "credited, or void the credit first". The real way is slice 4 (credits counted in rule 3). Test the whole walk.
- **RETURN-PART-1 (in 254) and RETURN-PART-2.** A part return keeps the slip line and the opposite sign, also to another place, so what is out is right: 7 taken, 2 back before billing bills 25.00, whatever was answered to "Send them again?". But "still to bill" here is ordered less billed: after "No" it must also take off what is not sent again. RETURN-PART-2's sentence that Bill lines still bills the ordered amount must not stand on an order billed by what was taken. Its page says "credit the customer separately" where this one says "must be voided": one sentence. `line-position.ts` and `line-stock-position-read.ts` need a hand read (`returned` becomes a quantity). Tests: 2 of 7 back before the bill, on the draft (press again: 25.00) and after issue.
- **RATE-CARD-1, BILLING-FOLLOWUPS-1 (in 255), SUPPLIER-CREDIT-1, BILL-AT-CAP-1, BOOKED-STAGES-1, MERGE-RECORDS-1:** none restates the three functions, the dropped reader or `stock_line_out`. Their own numbers from 0232 to 0240 clash with the batch and with this one. SUPPLIER-CREDIT-1 edits the same `document-generation*` files, `projections.ts` and `render.ts`.
- **MERGE-RECORDS-1:** it moves stock between items with movements of its own document, not on slip lines, so the claims hold. It refuses a part with an open order; run one bill of an older slip after a merge.
- Run at the join: `taken-claims`, `bill-taken`, `bill-taken-drafts`, both `time-billing` files, `record-invoiced`, `put-back-part`, `credit-invoice-lines`, the distribution journeys, and the six controls on the migration.

## Not verified
Nothing was run on PostgreSQL or in a browser; red and restored runs, counts and times are the lane's own. The two defects are read from the engine; the design side of defect 1 was run. `owner-clicks-distribution` takes 709 s in the sandbox and was not split.
