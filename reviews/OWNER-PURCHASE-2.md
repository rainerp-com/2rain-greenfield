Verdict: ACCEPT
SHA 74fdbef166de3b5e5cc4aa2f07d8760d6fad21c6

Diff read: the packet's own commits c3739bb42..74fdbef16 over packet/OWNER-DISTRIBUTION-1 c12649b26. The merge 2cb4071f2 brings only that branch's review round (12 files, none touched by hand). No migration, grant, permission or Critical-list file in the packet's own commits.

## Blocking defects
None. I found no way for this diff to post or store a wrong amount or quantity by itself. The page sentences post nothing; issue is still decided by 0181.

## What I checked
- Received / ordered / billed. 0181 lines 245-312 refuses a closed receipt, any quantity other than the whole unbilled one, another amount, and another unit price. A bill of 5 against 4 received, or a second bill for the same arrival, cannot post. The new sentences are integer arithmetic at fixed scale; "above", "already billed", "left" and "unbilled" are right for one bill type (note 1).
- Cost shown to someone who may not read it. Order price, receipt cost, other bill lines and bill numbers all come through the person's own governed list/get. A denied or incomplete list gives no sentence about other bills. Order price and currency are required stored fields, so reading them cannot make the older comparison disappear.
- Credit account. Checked against the direction in one place (draftSettlement), used by the form, the assistant and approval. Approval rebuilds the whole change, and a changed account no longer matches. Payment and receipt designs come out as before. The settings kept from preview to save include the account, and a difference refuses.
- Assistant: gets the same choices from the same readable list as the form, and no more.
- Second press: this packet adds no new posting step; issue and application use the existing single-use confirmations.
- The journey. Every step the record lists is a press, fill or choose in the browser. Database reads only assert. The request log is compared one for one, from the first click. The two debts are the hosting steps. The record is honest that goods back to a supplier is NOT delivered and that the duplicate bill was left unissued.
- No industry word in runtime code. The variance account was not chosen: a price difference stays refused.

## Non-blocking notes
1. "Already billed / left to bill / leaves N unbilled" counts only bills of the SAME record type (staff-charge-sources.ts, issuedElsewhere lists line.entityId only). If an owner has two bill types on one arrival, and type A billed all 4, a type B draft for 2 says "This charge leaves 2 EA of this receipt line unbilled", which is false. Issue is refused, so no money moves. Fix: read every bill type that links to the receipt line, or say "on this type of bill". Claim 4 and the comment "every other issued bill" are too strong today.
2. No test presses Issue on a second bill for an arrival already billed in full. The journey drafts it and stops; no test names billClaim.receiptClosed. The refusal is right by reading, but the harm the brief names deserves the press: in the journey, press Issue on "Bill 1 again", expect "Bill remains a draft", and check payable is unchanged.
3. New credit note is offered for an invoice type that recognizes revenue over time, without the "credits this invoice" link that exists for that case. A CAD 1,200 credit on a 12-month CAD 1,200 invoice takes all 1,200 off Revenue now while the schedule keeps adding 100 a month: the total ends right, the months are wrong. The preview does say it debits Revenue, so it is not hidden. Leave such invoices out of the form, or set the link; at least list the gap.
4. The refusal page says "The bill page compares it with the order, the receipt and other issued bills". For a bill with several lines this is true only after a line is selected (the record's gap 8), and it is not true for other bills when their list cannot be read.
5. The refusal page names quantity and price only, but the same page also appears for a wrong supplier, order line, unit or currency, or a tax line. Add "supplier, order line, unit and currency".
6. PROGRESS_EXCEEDED is also raised when an undo or a reduction would go below zero; there "Lower the quantity to what is left, or raise it on a new source record" does not fit. Rare, nothing is changed.
7. Two unissued drafts for one arrival do not mention each other. Only the first can be issued.
8. Up to 100 other bill lines cost two reads each on every page view of a bill.
9. A supplier credit for stock lowers Expense, not stock cost. Form and record both say so; an owner will still use it for returned goods until gap 1 is built. Gap 1 should be next.

## Controls
- All five anchors occur once and each mutation removes the protection it names; the expected texts are the assertion's own messages.
- same-arrival-billed-twice-silent covers the PAGE's silence only, not the posting (note 2). It removes only the "open" state; a bill already part paid or paid has no control.
- credit-against-the-wrong-direction expects just "cash": genuine, but a very short match. Prefer a full sentence in the assertion.
- "Goods sent back at the wrong cost" has no control because the step does not exist. That is stated.

## Join notes
- Shard 181 is already taken on packet/BATCH-252 (180-189 in use): renumber in the test's first line, ci.yml, package.json and run-matrix.sh through regen-shared.
- learn-tour counts submit buttons (18 to 19) and surface-runtime-contract counts forms (3 to 4, 4 to 5). BATCH-252, BATCH-253, AI-NEW-RECORD-1, PRICE-FORMS-2, STAFF-PICKERS-1 and LINKED-STEP-MOVE-2 edit the same tests: add up the counts, do not pick a side.
- app-server.ts counts the exact number of posted form fields: keep "+ (form.previewCreditRole === undefined ? 0 : 1)" beside the others, or every credit preview is refused.
- component-registry.ts, surface-runtime.ts, ai-draft.ts, ai-draft-kinds.ts, targets.ts, staff-field-preview.ts: several lanes add beside these lines (OWNER-DEPOSIT-1 too). plain-refusals.ts clashes with OWNER-COUNT-1. customization-ai-draft-gates.test.ts is edited by other rows and may need the new selection counted.
- If STAFF-PICKERS-1 changes how a line is chosen, the journey's "First four" / "Last six" picks need a look.

## Not verified
Read only: I ran no test, control, type check or browser. Not checked by running: the 788 s journey and its database size; the lane's gate counts; that the sale, distribution and purchase journeys still pass; a customer credit clicked end to end; a real model drafting a credit note; the refusal of an arrival past its order on the page. I did not review the merged OWNER-DISTRIBUTION-1 round.
