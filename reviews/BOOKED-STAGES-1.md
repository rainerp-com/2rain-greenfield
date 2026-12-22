Verdict: REVISE
568d3c78a15b4e40443a9826d2f849e30ff7d658

Round 1. Read: the packet's own commits on both runs of the lane, and what the nine merges changed by hand. Pure functions were run in a folder of my own (the draft, the preview, the compiler's check, the billing review). No test, control or database was run.
In short: the lock itself is sound on every route I could follow, the old approval and the old signature do not count, and the figures of the journey are right. One defect blocks: a contracted record can never be corrected, and two ordinary hires then cannot be billed at all. It is not silent (the page refuses), but the page tells the person to do something this design makes impossible. The fix is small.

## Blocking
**B1. A contracted hire whose dates differ from its booking can never be billed by the application.**
- Where: `packages/customization/src/booked-record-draft.ts`, `BOOKED_STAGES.transitions`: Contracted leads only to Closed and Cancelled, and all three are locked. The two refusals are `possessionBeforeStart` (`canonical-model/src/billing-refusals.ts:36`) and `billing.agreedEndDiffersFromBooking` (`domain/src/billing/service-use.ts:101-107`). For both, the only way out named is to edit the record's start or end.
- Case 1, picked up early. The record starts 4 May 09:00, day price 45.00. The customer comes at 08:00: staff press Change hours (allowed while Contracted), then Hand over; the unit is back on 5 May 08:00. Generate charges answers (I ran the review with these times): "The booked unit was handed over on 4 May, 08:00, before this record starts (4 May, 09:00). Change its start to 4 May, 08:00, then generate charges again." There is no Edit, no Revise, and a direct request is refused. The 45.00, and the fee drafted by the same press, cannot be charged there, now or later.
- Case 2, extended, with "Charge until the agreed end" chosen on the price form. The record ends 6 May, Change hours moves the booking to 8 May, the unit is back 7 May: "Change this record's end to 8 May, then generate charges again." Impossible in the same way. The same happens when the Hold's End is typed only a few minutes from the record's End and the unit comes back early; Hold does not fill the dates in (follow-up P9).
- Before this packet the edit was the way out, and `billing-binding-possession.test.ts:472` proves it ("moving Starts at to it bills the days out"). Correcting the hand-over time is no way out: the design adds that permission, but no action uses it.
- The clicked journey does not meet this, because it types a start ten minutes in the past and the rule that bills to the return.
- Nobody is told. The form and the approver read "To change an approved one, press Revise", nothing about a contracted one. The record does not list it.
- Fix expected: a way back of its own name from Contracted to Quote (for example "Change contract"). The booking limit already refuses it while a unit is held, confirmed or out. The approval and the signature must then be asked again, which is right, because the customer signed other dates. I applied such an action to this design, with a document to sign, by today's `extendLifecycle`: it is accepted, the lock check stays satisfied and the document is still made only while Approved. Say in the preview, in one sentence, how a contracted record is changed, and when it cannot be. Another way that keeps the dates of booking and record equal is as good.
- Test: in `booked-stages.test.ts`, contracted, Change hours to one hour earlier, Hand over, Return, Generate refused; then the way back, the start edited, approved and contracted again, Generate drafts the time once. Also: the way back is refused while the unit is out.

## The lock: routes followed, all refused by the server
| Route | What stops it |
|---|---|
| Edit page, board, bulk edit, fill from file, assistant, workflow, direct request | all use the one update operation; its condition is read on the stored row, under its lock, and again on the changed row |
| A link of the record changed on its own | reads the conditions of the record's update operations |
| A line added, changed, archived, restored | the parent guard; and a type with lines is edited in its first stage only |
| A staff-approved edit | the compiler refuses the release |
| Import | creates only, in the first stage, which cannot be locked |
| A linked step from another record | moves a stage only, under the same move rules |
| Calculated or copied values | written only inside an admitted write |
| Archive and restore | allowed, change no value; archive is refused while a booking is live |
- There is no record merge in the product.
- One way stays: an approval that itself asks for values, put later on an action that leaves a locked stage, writes those values. I drafted "Contract asks for Agreed price" on this design: admitted. Such an approval is bound to the values it shows, so somebody does approve them. With a document it is refused (SIGNED-MOVE-1). Not blocking, but `LOCKED_STAGE_HINT` ("nobody can change the record") should say so.
- **Races.** An edit and an approval take the same row lock. The approval counts only for the exact version (`image_digest`), Contract only with a signature of the present version.
- **After Revise.** Old approval, old open request and old signature: none counts, each tested. An old document sent by hand is accepted by the server and cannot be signed; the record says so.
- **`settleEditLimits`.** With no locked stage it computes exactly what `settleSignedTerms` did. With one, the two sets are joined, and retiring the signature keeps the locks. The narrower rules (lines, customer decision) win, and the compiler checks the result, not the drafting.
- **Older program.** A release with the setting asks for rung 145 and is refused below it. Without the setting no key is written; the digest of a design without the new boxes is pinned.
- **Locked for good.** The check in words is as ruled. It counts Contracted as fine because Closed is an end; that is the gap of B1.

## The approver
- Nobody approves their own request unless the owner chose Yes, or is the only person who may approve and named a role nobody stands in. Both are decided in the database, at the decision and again when it is used. The page then says "nobody else checked it".
- The form only makes a new record type, so it cannot weaken an approval that exists. The worker rebuilds the choice whole.
- Left as they are (Anyone, No), the two boxes stop an owner alone at Quote. The hint under them and the preview say it.

## Booking, stock, money
- Hold, Confirm and Change hours only while Contracted. Hand over needs a confirmed booking, and no action leaves Contracted while one is live. Close and Cancel are refused then, on every route.
- **Closed with a deposit still held, or with time not billed: allowed.** Nothing is lost: the record shows "still held for this record and owed back", and Generate works on a closed record. No sentence says it; add one to the preview and to "Owner may change".
- Amounts are typed and charge nothing; the form says so.

## Is the customer billed for time before the unit went out? No.
The record's note reads as if the charge began at the agreed start. The review names the pricing window from there; the amount follows the use. With the form's own rule, day price 45.00, agreed start 4 May 09:00:
- handed over 3 days late, out 20 hours: 45.00 (not 180.00); 3 days late, out 3 days: 135.00; 2 hours late, out 23 hours: 45.00, one day.
So it is not a fault in the amount and no choice is needed for one price. Correct the note under "Found": the period shown is the window's, not the time charged. For several prices the window's start does matter; that is RATE-START-1. The once-only fee is dated at the agreed start.

## The clicked journey (read, not run)
- The owner clicks every business step, alone; the customer signs in a second browser that reaches only the customer pages. The real worker process makes the eight designs live. SQL only reads. Named as fixtures: the hosting company's two steps, virtual passkeys, the scanner stand-in, a second computer.
- By my own sums: time 45.00 + fee 25.00 = 70.00. Deposit 300.00 - 70.00 = 230.00 back. Receivables -300 + 300 - 300 + 70 + 230 = 0. Trial balance: 300.00 undeposited + 4.00 stock = 304.00; 230.00 bank + 4.00 accrued + 70.00 revenue = 304.00. Five stock movements: the arrival, and two for each of the two transfers. All as asserted.
- The receipt stays in Undeposited funds, so Bank shows 230.00 credit. Right, but say it under "Found".

## Tests and controls
- All 18 controls: the `original` occurs once and the mutation removes what is named. The two of SIGNED-MOVE-1 and the two of RENTAL-FORMS-1 keep their mutation; none is weaker.
- `contract-sign-browser` got stricter: it gives no rights and checks that the owner holds each one.
- The assistant's draft equals the form's for stock, stages, approver and amounts (test read). No industry word in the packet's runtime code.

## Missing in the record (another lane is writing it; not held against the packet)
CONTROLS_HERE and GATES_HERE. No result for the journey nor for its two controls (`bs1-time-billed-twice`, `bs1-deposit-left-on-books`), nor for the lock test and its controls. The second of the two could go red earlier than on its own sentence: look at the message.

## Not blocking
- **Prices follow the lock.** A price rule copies the record's edit condition, so Publish, Override and Assign price work only on a record that is still a Quote (seen in the drafted design). Good: an approved or contracted hire cannot be given another price of its own. But the price form says "publish the price on one of the records": add "that is still a Quote", because a business with only contracted records finds no place to set next month's price. A new general price dated back still reaches time not yet billed on a contracted hire; the author reads that signed amounts are not compared with prices, the approver does not.
- `NAMED_APPROVER_WAITS` was put between `approvalSentences` and its own comment in `render.ts`; move it up.
- Status line and shard numbers in the record are behind the branch.

## Join notes
- **BATCH-254 (165de04eb).** Here to there: 0231 signed_move is 0232, 0233 is 0235, 0234 is 0236, 0235 owner_document_grants is 0233; keep 254's files and its evidence paths. 0232 receipt_names is the only new one: next free number after 0236, re-point `contract-receipt-names-record`, take the snapshot again. Rung 145 is STOCK_PART_RETURN there and 146 SIGNED_MOVE: the locked stage takes the next free after BOOKING-EDGES-1's 147 and GREEN-TAG-1's. Shards from 221: 206 would hold 1,000 s + 110 s, over the 1,100 s limit; 196 would hold 420 + 270 s. `render.ts`: keep both sides.
- **BOOKING-EDGES-1.** `guard-move.ts:663` there still calls `settleSignedTerms`, which git may join without a clash and which no longer exists: rename it to `settleEditLimits`. Clashes in `compiler.ts`, `document-posting-engines.ts`, `reader-rungs.ts`: keep every floor and both refusals.
- **RATE-CARD-1.** Clash in `booked-record-draft.ts` (`pricePlan`, `planPriceUnits`, `matchesPriceRule`) and `staff-design-screen.ts`: keep its several prices and this packet's stages. The journey reads the price form's sentences and "per day (CAD)": run it again.
- **RATE-START-1.** Same files as 254 and RATE-CARD-1. It keeps `possessionBeforeStart`, so it does not close B1.
- **BOOKED-STOCK-1.** Its clash in the draft file is RATE-CARD-1's code. Its 0231 is taken. The journey reads "Stock by location": run it again.
- **GREEN-TAG-1.** Clashes in `guard-move.ts`, `ai-draft-kinds.ts` (keep the `locked` guidance), `ai-draft.ts`, `customize-screen.ts`, `compiler.ts`; after BOOKING-EDGES-1.
- **FILL-FROM-FILE-2.** Clash only in `app-server.ts` with APPROVAL-FORM-2's controls. Filling saves by the ordinary edit, so the lock holds; it needs no rule of its own.

## Not verified
Every PostgreSQL and browser result, all controls red and restored, the journey's time, the snapshot, the production build, full CI.
