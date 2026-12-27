# RULE ZERO (owner, 27 December): batch 282 takes the ENGINES only; no hand-made page of INTERCO-REPORT-1, INTERCO-STOCK-1, INTERCO-BILL-1 or LEDGER-FILE-1 joins. Screens come from the general blocks of batch 283.

# BATCH-282 (between your own companies, the ledger as a file): what the join must watch (grows with each review)
LEDGER-FILE-1 ACCEPT 9c7c79897, BUILT f0171c9f6 (e18585512). Next free migration instead of 0353, also in four control entries and the snapshot; run check:schema (its lane could not). INTERCO-REPORT-1 changes the same place in record-inquiries.ts: its statement block stands BEFORE this packet's "if (!open) continue;", or the way to the combined report is lost. BUDGET-GROUPS-1 (281): keep "paged" on the tables, and "Account totals" first with its column order. ONE-SHOP-ROLE-1's right (280) stays apart from ledger_report_access; a person with only "own result" gets no file. Useful: one test of the statement by shop as a file. Filed: one person can take both places for files at once; to settle before the real sign-in.

## Between own companies, from the design reads (27 December)
- INTERCO-REPORT-1's record wrongly says linked papers book on the pair's accounts; they stand on receivable and payable and count twice. The JOIN puts INTERCO-BILL-1's reading (what is still owed on linked papers, per pair and day) into "All companies together". Test: an invoice of 314.00 and its bill, combined receivable and payable 0.00; after a credit of 14.00 again.
- Goods moved by INTERCO-STOCK-1 and also invoiced by INTERCO-BILL-1 are owed twice: both reviews say so.
- One shared refusal for sales tax (from INTERCO-STOCK-1).
- Migration 0362 is claimed by both and by STAGE-BILLS-1 (which keeps it); reader 268 is provisional.
- INTERCO-REPORT-1 ACCEPT 24eee8f23 (d38258e22): migration 0353 (six controls name it) and shard 730 provisional; make the classified count, button list and schema picture anew; the sentence on papers must also cover bills made with "Make the bill" once INTERCO-BILL-1's reading is in; all companies share the 2 s of one statement: measure on the joined tree.

## INTERCO-STOCK-1 (engine only), ACCEPT d212284b4 (claude/review-INTERCO-STOCK-1, 715117a36)
- Renumber its migrations 0363 and 0364 above everything of 280 and 281; snapshot, table count, shards and CLASSIFIED anew. Neither batch restates the two functions it replaces (checked at 0d200c9aa and 78441c555): check again at the join.
- It joins without a screen; the act becomes one STEP_CATALOG entry with batch 283 (BUTTON-ACTS-1).
- Filed: after a move and its undo an earlier added cost can no longer be taken back, nor an earlier bill with a price difference voided (refused in words).

FROM THE CODE REVIEW OF INTERCO-BILL-1 (claude/review-INTERCO-BILL-1-code): join only after P1. Keep one 0363 (the same file as INTERCO-STOCK-1), renumber both 0364. In the combined report an answer of null reads "not taken out", never 0.00. Test 314.00 with a draft bill, an issued bill and after a credit of 14.00.

## 27 December, 07:50Z
- INTERCO-BILL-1 accepted at 3b1593fff (f1a5dfb8c). Both INTERCO-STOCK-1 and INTERCO-BILL-1 carry 0379_companies_taxed (the old 0363, same bytes): keep ONE; renumber one of the two 0380, above everything of 280 and 281 (which end at 0379).
- `owedOnDay` null reads "not taken out", never 0.00.
- INTERCO-REPORT-1 is ENGINE BUILT at 4e5ca7b30, without a page; its screen is a source of BOOKS-REPORT-1 (batch 283).
- Points 27, 28 and 29 of BATCH-283-NOTES.md hold for both engines: two presses at once never answer "nothing was done" wrongly (goods could be sent twice); INTERCO-BILL-1's lock key becomes the full text its database function hashes.

## 27 December, 09:50Z: a small cure to take along at the join
**The offers of "Opens a record" on a design that is still being drafted.** Found by the lane of BUILT-IN-OUT-1 in the unit logs ("Customize could not read the opened record catalog; its form is hidden", TypeError at document-generation.ts `serverWritten`, `m.stateField.fieldId`). By reading: the Customize page is not touched, because a live release always carries `stateField` (normalize.ts:990). But `apply/lifecycle.ts:801` writes a new stage list without it, and `targetsAfter` (ai-draft.ts:2450-2470) reads the offers from that unfinished design. So when the assistant drafts a set that first gives a list its stages and then uses a step that opens a record, that step's offer is missing without a word to the person.
Cure: `openedRecordTargets` (opened-record.ts:111) reads the design the way its neighbours do, through `catalogDefinition(source)` (once per release), not the raw one. Look through the other `safe(...)` catalogues in targets.ts for the same raw reading. One ordinary unit test: a set of two changes, stages first, then the opened record; the offer stands and nothing is logged. No control.

## 27 December, 11:15Z: INTERCO-STOCK-1 is ACCEPT at 785e40048 (claude/review-INTERCO-STOCK-1-delta, 7eb6dd21e). Join it now.
- Its 0378, 0379, 0380 go above what 282 already holds, in the order engine_buttons_closed, companies_taxed, company_moves; companies_taxed is the same file as INTERCO-BILL-1's: keep ONE. `engine_buttons_closed` (0372's text plus one row) comes last of all in 282.
- It brings BUTTON-ACTS-1 (ACCEPT 9b66081c6) with it. That lane's cures of points 49 to 52 of BATCH-283-NOTES.md must be in before BUILT; also the sentence for `step.notKnown`, which an architecture test asks for.
- "Give the move again" in a second window is a second order after a second yes: allowed; the filed cure (the review names a move of the same goods to the same company in the last minutes) may come later.
- INTERCO-BILL-1 follows when its record says BUILT.
- 11:20Z: INTERCO-BILL-1 is BUILT at ac8af2271 (code ACCEPT f1a5dfb8c; its later difference read by the orchestrator: fine). Join it after INTERCO-STOCK-1. Its 0380_intercompany_bills gets the number after company_moves; companies_taxed stays ONE. Prove on the joined tree: 314.00 invoiced and billed between two own companies reads 0.00 receivable and 0.00 payable in the combined figures, after a credit of 14.00 again 0.00, a draft bill reads as owed; the same goods moved AND invoiced are named in both reviews.
