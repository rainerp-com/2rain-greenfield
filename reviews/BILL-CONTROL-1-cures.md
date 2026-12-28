Verdict: ACCEPT
d15e2dad1c6d0fc5219cdb7af7b8b369e9e50362

Range 4ac575fd7..d15e2dad1c, by reading only; no test or control was run. The two merges (f3a3aedd9, b62674031) have no hand resolution (`--remerge-diff` is empty). Names and amounts are invented.

## Blocking
None.

## B1, old bills of the start day: cured
- `record-state-move.ts:176-186` passes the gate only for the carry-in act of the same record type, known by its binding, and only where the approval stands on an engine's act.
- The date is held by the kernel (`0155_open_item_carry_in.sql`, `day >= period.books_start`), called in the same transaction right after the move. A refusal there undoes the move. It also refuses a bill with lines, and any carry-in once the start is sealed.
- Tried to get past it with a bill of today: by the pasted file, refused before it is saved; by the act itself on a draft of today, refused by the kernel; by "adopt", impossible from a draft; by a draft with lines, refused. The only way left is to type a false date, see the first filed point.
- Tests: 80.00 and 2,000.00 come in, a new 2,000.00 waits, the start day itself and today are refused. The control `bc-old-bill-date` removes the kernel's line (found once in 0155) and its sentence can go red.
- Both reviews (adding the approval, adding the old bills) say that old ones are not asked about.

## B2, other units: cured
- `approval-lines-read.ts:221-226`: unequal units, or a unit missing on one side, ask. Lines counted together share a unit only where all of them name the same one.
- The unit comes from the design (its type, entered units, stock, a price match) or from the author, and must stand on the same row as the figure. Where nobody names one, the form and the review say that units are not looked at.
- The yes binds both units, so a unit changed after the yes asks again.
- 10 boxes at 12.00 billed as 120 at 1.50 asks and shows both units; the same unit passes.

## The filed ones
- (a) Done. `supplier_prepayments` can be named; nothing is chosen. A bill cannot take it as its own counter account: `bindOpenItems` refuses it, with a test.
- (b) Done. A list kept to named records drops the filters of its view and keeps its columns and order (`viewOf`). The rights of the reader are asked as before. The page counts those not shown.
- (c) Done. Without a valid id the list is empty.
- (d) Done. No mark at the start; numbers and days are bare; only a text that looks like a formula keeps its quote, and the page names its row.
- (e) Done in words, as the ruling allows.
- (f) NOT done, see below.

## The three not read before
- Merge: a bill with lines is not merged away, with or without its yes, and the other one still needs its own. Tested.
- Undo: set aside, used, paid back, taken back from either end; the books return to nothing, and nothing goes while something stands on it. Tested.
- Closed period: none of the four acts books anything; after opening it again they work. Tested.

## Grants and rights
No new right, role or grant. By name, because it is the ledger's own guard: 0394 changes one line each in `ledger_write_entry` (SECURITY DEFINER, as before) and `open_item_post_account_plan`, so that a supplier's document may post to `supplier_prepayments`. The change stops the migration if the old text is not found exactly once. By hand and for a customer's document that account stays closed. No migration of batch 283 touches the five functions 0394 changes.

## Filed
- Filed: whoever may issue can type an old date on a bill of today that has no lines and bring it in without a yes, until the start is sealed. It then books against opening balances, not as a cost, and can be paid. The ruling goes by the bill's own date, so this is inside it, but the sentence "so it was issued before" says more than the program knows. Advice for the owner: seal the start once the old bills are in.
- Filed: the record is behind: status BUILDING, `GATES_HERE`, "Units are not converted: ... compared as written", migration 0393, twelve controls (there are thirteen), and nothing on the merge, the undo and the closed period. Owed before CODE FINAL.
- Filed: the page says "CAD 1.50 for each each". "CAD 1.50 per each" reads better.
- Filed: units are compared by their letters. "EA" and "ea", or a unit fixed by the design against a typed text, ask once too often; safe side.
- Filed: a limit where only one side can ever name a unit asks for every line. The review says so before it goes live.
