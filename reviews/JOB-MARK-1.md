Verdict: ACCEPT
3ecc7dd546e6dcf34f247120b8352082d3117b51

Read only; nothing was run. Base b07ff7aaa, seven commits of the lane, one migration (0304). No blocking defect.
Scope, so that nobody reads more into it: this branch adds NO new mark, no report "by job" and no sum "not marked". It uses the mark that exists (`declareJournalCostObject`, 0102) and mends two refusals. Slices 1a and 1b of SHOP-RESULT-1 are not here.

## 1. Money, worked by hand from the SQL
- Bill 1,200.00 for 12 months on J: Dr Prepaid 1,200.00 without a job, then 100.00 a month on J; 1,200.00 after the year. Undated lines beside it keep their job (30.00 on J, 7.00 on none).
- Cents: 100.00 over 3 months for J and for K: 33.33, 33.33, 33.34 each. The run groups by account, side and job, so two jobs never share a cent.
- Early end: 1,200.00 J + 600.00 K + 60.00 none = 1,860.00 against Prepaid. Undo: the writer's mirror with the original's own marks.
- Income by days, 900.00: 310.00 / 280.00 / 310.00. Credit of 300.00 on J before the first run: the credit takes 300.00 off J, the run gives 300.00 back out of Deferred (103.33 / 93.33 / 103.34) and books 206.67 / 186.67 / 206.66: J ends at 600.00.
- Invoice voided later: `undo` and `restore` rows read the job of the same schedule row, so J ends at 0.00.
- Part return: 4 of 10 at 40.00 on an archived job: 400.00 to 240.00, then 0.00.
- The mark cannot change an amount: `ledger_recognition_plan` splits the same rows, `ledger_recognition_run_complete` still ties the entry to the rows by account, and the issue check still ties Prepaid or Deferred to the schedule. Other currencies: amounts stay whole minor units, one run for each currency, as before.
- Without a job on a dated line no key is added: plan, digest and entry are the same bytes.

## 2. Restated functions against their LAST text (compared line by line)
- `open_item_post_scheduled_plan` (0294): the job is taken off the holding line, one call for a credit note. Nothing lost.
- `platform.open_item_post` (0294): one PERFORM and one column. Locks, order and early return as they were.
- `ledger_recognition_plan` (0294): third grouping key. `ledger_apply_recognition_run` (0294): the leg carries its job.
- `ledger_write_entry` (0272): one WHERE line. Every other guard stands: closed books, books start, control accounts, origin claims, plan of entries, projection.
- `ledger_recognition_lines` is renamed and wrapped; the rename keeps its REVOKE, the five new or renamed functions are revoked. No signature changed, so no second overload. No grant. The new column is on a table with row security forced; it is written only in the issue.

## 3. The proof that a mark is copied
- A month: the job stands on a frozen schedule row of this company. Only the run writes such an entry, and it builds its lines from those rows.
- A part return: the job stands on the entry (or its release) of the goods the return names. `stock_return_within_issue` already forces the same job on both movements.
- Everything else falls to "ask": a chosen archived job, one of another company or one the person may not read is refused, at the issue too (`ledger_recognition_hold_records`, NOWAIT, so no deadlock). A type no longer marked is refused at the issue, and its frozen months go on. RULE J holds: nothing is guessed from a link.
- Two at once: runs and undos take all schedule rows in key order; an archive during an issue makes the issue fail at once, not wait.

## 4. Controls
- The 5 new ones each match once and fall for the declared reason. The 55 older ones changed only their file name, each matches once in 0304, none was dropped, and none still points at a replaced body. The one changed older test asserted the refusal the brief lifts, and still asserts that new goods on an archived job are refused (it accepts any error there; name the code).

## Smaller points, none blocks
1. **A credit note for an archived job goes round in a circle** (`recognition.ts`, `recognition.creditRecord` and `ledger.costObjectUnavailable`). Invoice 900.00 on Installation 9, archived in February, 300.00 to give back. On that job: "archived ... Choose another record". On another or on none: "Give every line the record of the invoice". Neither says the way out: restore the record, credit, archive again. Add that half sentence to both. No wrong amount.
2. The same words reach a credit note TYPE without "Record each line against": its lines have no field for the job, so every credit of such an invoice is refused. Say "or let the owner add the record to the lines of this credit note".
3. An invoice with 900.00 over months on J and 50.00 at once on K: a credit of the 50.00 on K that names the invoice is refused, though it is right. Writing J instead passes and takes 50.00 off the wrong job. Put it in the limits.
4. **Freight added later still asks** (0261, `northstar.stock:costAddition`; finished goods of 0288 likewise). 10 parts gone on J, J archived, freight of 50.00 to spread: refused as before, and the new general sentence says "Choose another record", which nobody can there. Outside the brief, but SHOP-RESULT-1 lists both as derived or copied: put it in the limits and give it to that lane.
5. `ledger-capability-executor.ts`, `#recognitionReview`: one read after another for each job, before every review. "Reverse last recognition" does it too, for the months due NEXT, whose names it never shows. Skip it for the reversal; measure 300 jobs at the join.
6. The page of a job says the margin counts invoice and bill lines, but the table below calls the same month "Journal". It also looks only at the first 200 postings.
7. The record says "spreading costs is closed in the real sign-in". Income over months is not on that closed list (`staff_part_waits` names `spreadCosts` only) and was not before; only the pair with a job works now where it was refused. State it in the record; the orchestrator decides whether `recognizeOverTime` belongs on the list.
8. The limit "a run is compared by account, not by job" is the last check on the split by job. One more key in `ledger_recognition_run_complete` closes it; good for slice 1a.
9. The comment in 0231 "an archived record refuses" is out of date; the kernel note is right.

## Join, function by function
- T4A: `open_item_post_facts` (renamed and wrapped), `tax_confirm`. T5: inner `north_star_internal.open_item_post`, `open_item_post_preview`, `open_item_assess_tax`, `tax_confirm`. T7A (already in BATCH-272): the same two of the issue, `open_item_post_claim_plan`, `_claimed`, `_credit_plan`, `_scheduled`, `ledger_manual_plan`, `ledger_intercompany_plan`, `ledger_apply_document_post`. T8: none of the ledger's. **None restates a function of 0304.** Two functions are called `open_item_post`: keep 0304's `platform.` one and the tax lanes' `north_star_internal.` one.
- T7A with this lane, worth one test: a bill with a printed tax, 1,200.00 over 12 months on J and 100.00 at once on J. Tax not claimed back on the dated line must refuse in words; on the other line the parts must still add up in `open_item_post_counter_plan` (0188).
- BOOKS-MONTH-1 and DROP-SHIP-1 both restate `ledger_entry_planned`, which 0304's writer calls with the same arguments: their crossing with each other, not with this. A repeated journal's job is a chosen one and is asked each time. Drop-ship part returns are `return` movements and pass the proof.
- MOVE-IN-1: `stock_books_reconcile_movements` only; it calls the writer unchanged. SECTIONS-ONE-BILL-1: nothing of the ledger.
- BATCH-271 now ends at 0310 and BATCH-272 holds a 0304: renumber, then move the 5 + 55 controls and the kernel note with the file. No control of the branches I compared (271, 272, T4A, T5, T8, DROP-SHIP-1) is new on a replaced body.
- Text conflicts: with 272: `ci.yml`, the kernel note, `package.json`, `run-matrix.sh`, `CLASSIFIED` in `expected-red-live-target.test.ts`; with 271 the same without the kernel note, plus `db/schema.snapshot.json`. Add the counts up, make the picture again.

## Not verified
Any test or control run; full CI; the speed with 100,000 ledger lines (the proof reads by index: the new partial one, and the unique key by transaction; read, not measured); the fresh-tenant picture; a poster without the right to the job (read: the same branch as an archive); the older controls red on 0304.
