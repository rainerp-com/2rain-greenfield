Verdict: ACCEPT
SHA 2ce80aab95d76f8e2377a3edd8f04919d3f002bd

Round 2. Read: the packet's own commits after 74fdbef16 (82323e8ab, cf3b42395, a38408605, 2ce80aab9) and the hand-made parts of the two merges (01e1e7980 for BATCH-253, a6eebeff9 for older-controls-254). By reading only.

## Blocking defects
None.

## The three asked fixes
1. Credit note on an invoice recognized over months: closed at the cause. `draftSettlement` (linked-document-draft.ts) refuses it. That one function builds the change for the form's preview and save, for the assistant, and for the rebuild at approval, so a hand-made post with such an invoice type is refused on the server too. The form and the assistant's list leave the type out, and the form says why. The mark is read from the invoice type's own bound posting rule. That rule can carry recognition dates only on a customer invoice with lines, so supplier bills and ordinary invoices are not refused; the test drafts a supplier credit and a payment on the same design. A posting rule cannot be edited after it is declared.
2. "Already billed / left unbilled": closed. Every type of bill of the same direction whose lines link to the arrival's line is listed, the open bill's own type included. The open bill itself is left out by its record ID, so no bill is counted twice. Only open, part paid and paid bills count: drafts and voided bills do not. A list the person may not read, a list with more pages, over 100 lines in all, a hidden cell, another unit, or a design without a known quantity makes that type "not counted", in words; then neither "left to bill" nor "leaves N unbilled" is said. Currencies: these sentences add quantities only, never amounts, so no currencies are mixed; a price is compared only within one currency.
3. The second Issue is pressed. The journey reads the refusal, compares the ledger before and after (equal), goes back to the bill, and the draft is still a draft without a number at the end. By reading 0181: what is still open is counted per stock movement of the arrival, over all bill types, so a bill of another type is refused the same way. The refusal comes at the review step, before any confirmation exists.

## The merges
- Compared mechanically with 74fdbef16, 3fe4ec9f6 and a970f63e3: no test file is missing from package.json, run-matrix.sh, reachability-producers.ts or ci.yml; no script and no file is lost (0219 was renumbered by batch 253). The one test name that is gone in price-lists and the one in record-import come from older-controls-254 itself, whose files are unchanged here; the price-lists checks were moved into the parent test.
- app-server.ts keeps both the credit account and the starter in the exact count of posted fields. The form keeps the hidden credit account, the title, the refusal words and the credit form in batch 253's new layout.
- Every control in the repository whose file differs from batch 253 still finds its `original` text exactly once, and no control names a test that disappeared.
- No migration, grant or permission differs from batch 253.

## Controls
- All eight anchors occur once. The three new ones remove the rule they name, and each expected text is the assertion's own message.
- Not covered by any control or test: the reader's own decision to put a type on the "not counted" list (staff-charge-sources.ts, `elsewhere!.uncountedBills.push(label)` and the three permission questions before it). The unit test hands the finished list to the sentence. If that line were dropped, an unreadable type would again read as "0 billed", and nothing would go red. The code is right today.

## Non-blocking notes
1. Add a small test of `staffChargeSources` (or of the loop, taken out as a function) with one type that may not be listed and one whose list has more pages, plus a control on the push. The record's "unit test only" for this point is a little too strong: only the sentence is tested.
2. "Its revenue is recognized over months" is said of the invoice TYPE; one invoice of that type without a start date is not deferred, and is left out too. Better: "its lines can be recognized over months". The refusal is on the safe side.
3. When a hand-made post names such a type, the refusal sentence speaks of the type, the account and the names, not of the months. The form under it says the reason.
4. An owner can still build a credit member by member with the general posting forms, without the "credits this invoice" link. That was so before this packet; the reviewed text names the account it debits.
5. Gap 10's last sentence (an invoice type that starts recognition after its credit type was made) can happen only by rolling the posting back and declaring it again. Keep it listed.
6. When the units of bill and receipt differ, the page still stops at "The units differ" and says nothing about other bills. No smaller number is shown.
7. The two quantity sentences on a bill with several lines still depend on the lines visible on the page (as in round 1).
8. Each type of bill now costs three permission questions and a list on every view of a bill; fine for a few types.

## Join notes
- Shard 203 is also taken on SUPPLIER-RETURN-1 (203, 204) and APPROVAL-FORM-2 (203 to 205): renumber through regen-shared.
- learn-tour counts 27 submit buttons and surface-runtime-contract counts forms: add up with the other rows.
- SUPPLIER-RETURN-1: once goods can go back, "left to bill" and "unbilled" here must take returned goods off the received quantity, or the page will offer to bill goods that went back. 0181 still decides at Issue. Check this at the join.
- `billTypesOfReceiptLine` takes any type whose lines link to the arrival, so a new kind of supplier bill from another row is counted, or named as not counted, without a change here.

## Not verified
Nothing was run: no test, control, type check or browser. Taken from the record: the 911 s journey, the eight controls red and restored, the six architecture reds said to be the same as before, tsc. Full CI has not run on this SHA. The other clicked journeys after the merge, a person without the list right through PostgreSQL, and a recognized invoice on the live form are untested, as the record says.
