Verdict: REVISE
47d8c5d0da4538b21dfcb0a73ab258020b21966a

Independent code read (and, for want of a second design read, the read of the five design cures). Git reads only, no tests run. Figures marked "worked out" are from the functions' own arithmetic, by hand and with a small script, not from a database. Three faults, each with a small cure. Everything else asked about is right, with the limits named at the end.

## Faults, by weight

### F1. A supplier's credit that can never be issued: a cent with no line to bear it
**Place:** `tax_compute_credit` (0402, about 916-935), then `tax_allocate_printed` (0317:95-122).
The unclaimed part of a credit is at least "its tax less what is left claimed on the bill". It is then shared over the credited lines by `unrounded x (100 - percent claimed)`. When every line of THIS credit is claimed in full, every weight is 0: the cent goes to no line, the shares add up to 0.00 against 0.01, and the credit is refused: `openItemPost.unbalanced` at the review, `tax.allocationMismatch` at the press.

**Case (worked out).** One tax of 7 %, one bill:
- line 1: 2 at 25.00 = 50.00, claimed in full, tax 3.50
- line 2: 2 at 26.75 = 53.50, claimed by half, tax 3.745
- the bill: tax 7.25, claimed 5.37, not claimed 1.88

Line 2's goods go back first. Their credit: 3.75, of it 1.88 claimed and 1.87 not. Then line 1's goods go back: tax 3.50, but only 3.49 is left as claimed. So 0.01 is "not claimed", on a line of weight 0. Refused. The goods are gone and the credit cannot be entered. The only way out (void the first credit, issue the two in the other order) is told to nobody.

**How often:** in 200,000 random bills with one such pair of lines, credited in random parts, 12,906 (6.5 %) met it. The same function serves credits by line of expense bills. The lane's test uses 10 x 12.00 on both lines, where no cent is ever split, so it cannot see this. This is my point 5, cured only for amounts without halves of a cent.

**Smallest cure:** where all weights of a tax within the credit are 0 and its unclaimed part is not, share by `unrounded` alone. The cent then stands on Price difference. Test with the amounts above, in both orders.

### F2. A return over two bills passes when the chosen bill has no tax, and the other bill's tax is never given back
**Place:** `stock_return_one_bill` (0402:662-667) asks `stock_bills_taxed(company, receipt, NEW.bill_claim_id)`: only the chosen bill. `stock_receipt_position` (0402:641) asks whether ANY bill of the arrival has tax.

**Case (worked out).** 10 at 12.00 arrive. Bill 1 for 6 = 72.00, with a code that comes to no tax. Bill 2 for 4 = 48.00, with 2.40 claimed and 3.36 not. 8 go back on one line. The position picks bill 1 (6 left, the most). The guard finds bill 1 without tax and lets 8 pass, so bill 1 then "has left" -2. The goods leave at 98.69 (8/10 of 123.36); the credit is 96.00 with no tax. For the 2 that belong to bill 2 the supplier owes 2.88 of tax: 1.20 stays claimed although the goods went back, and the 1.68 not claimed is never asked back (Price difference takes the whole 2.69 between 98.69 and 96.00).

New with this packet: before it, a second bill on one arrival was refused for a bill type with tax.

**Smallest cure:** leave out the third argument, so any taxed bill of the arrival asks the guard. Test this case, bill 1 without tax and bill 2 with.

### F3. The last goods cannot go back, over one cent, with words about freight
**Place:** `stock_books_send_back` (0261, about 1071-1080) and `freezeStockCosts` (`document-stock-cost.ts`, about 533-556), against the bill's share from `stock_receipt_position` / `backMinor`. Neither text was changed; tax in the cost makes the case ordinary.

**Case (worked out).** 10 at 12.50 = 125.00, tax 8.75 not claimed: stock 133.75, or 13.375 each. 1 is used: 13.38 leaves, 120.37 stays. The other 9 go back: the bill's share of 9 is 120.375, so 120.38. That would leave -0.01 on no goods: refused as `stockCost.returnLeavesCost`. Sending back 8 works, but the ninth is then refused for the same cent. Other everyday amounts: 8 at 12.50, 1 used; 10 at 11.75, two takes of 1; 8 at 19.99, 4 used.

**How often:** in 100,000 random arrivals (3 to 20 goods, 1 to 4 takes after the bill, no other stock of the item), 24 % differ by a cent or more with tax at 7 % and none without tax. With other stock of the item the cent falls on that and nothing is refused.

There is a way out (take them out as used goods and enter an ordinary credit note), so no money is wrong. But the words name "a cost added later, such as freight" and "undo it on its bill first", which here means voiding the bill.

**Smallest cure:** words. The refusal must also name tax that is not claimed back, and say the way out for it. **Better, if the lane takes it now:** the return that takes the item's last goods takes what stock holds when that differs from the bill's share only by rounding; the credit already puts such a difference on Price difference. That is one rule in two places (the TypeScript and the database's check), and touches money, so it needs its own test and control. If it is left for later, the record must say so with these amounts.

## Take along
1. **Point 1, 2.02 instead of 2.52: acceptable, but the record leaves out what follows.** 3 taken, 2 back, 8 billed: the split is off by 0.50, the total is right. The 5 left are worth 64.70 and go back at 12.84 each = 64.20. When all 5 go back, 0.50 would stay on no goods, so F3's refusal comes here too, and here it is not rounding. Same words, same way out. Say it in the record.
2. **Point 4, the return page still offers all: acceptable.** The press refuses, names the number that may go back, and books nothing. F2 is the exception.
3. The races test covers the item lock (issue and void behind held goods). Two bills of one arrival pressed at once is right by reading only.
4. Per the record: control `exact-full-quantity` was not run; the browser test is red on the base as well; four Docker architecture tests are left to the orchestrator; 60 older controls were checked only for their text still being live.
5. A record that is archived or closed by a row rule may show as `Record <id>` in the review's rows: an id, no name, no amount beyond what the person may see.

## The ten questions
1. **Five points.** Points 1 to 4 are cured in the code, each with a test; point 4 except for F2. Point 5 is cured for a credit without a number and for even amounts, not for F1. Eight `tic-` controls break the main cures; I read them, I did not run them.
2. **0402 line by line.** Each of the 16 restated functions was compared by script with its last earlier text: only the intended lines differ. No change of signature, SECURITY or search_path. The six new functions are revoked from PUBLIC and both runtime roles. Every new query filters tenant, environment and company. `taken_from` now mixes ids and records; its one reader that expands it (`ledger_mark_copied`) filters for ids.
3. **The books.** A to G, F1 to F4, 0.24/0.23/0.23, printed 8.41, price down and tax up to 0.00, ten credits of 0.10 with a void between, a closed month and an early bill with its void: each tested to the cent, with stock compared to the books. The claimed part always stays between 0 and the tax. Another currency is refused as before. Not right: F1, F2.
4. **Tax report.** Its code is unchanged, and a credit's stored claimed part equals its ledger line. Unclaimed tax stands once: the goods lines of a bill are no source for "Add cost to stock". In F2 the report keeps 1.20 claimed too much.
5. **Rights.** Without the cost right a person sees one row, "Goods on this bill", with no split and no stock or cost of sales lines. The digest is made before the hiding and holds ids that person never sees, so it cannot in practice be guessed back. The new refusals name no job and no cost; `returnTwoBills` says a quantity only.
6. **Two sessions.** Order kept: tax read, items ascending, order, arrivals. The tax read first is this transaction's own.
7. **The four controls taken off** (`t7a-goods-unclaimed`, `late-cost-tax-refused`, `finish-taxed`, `bill-price-taxed-part`) claimed refusals that the owner's yes ends. What the last one also protected, which bill came back, is now `tic-return-on-one-bill`, except for F2. The others follow their text to 0402.
8. **New refusals for an ordinary company.** Not booked yet; no cost of sales account; goods taken before the bill's day; void after goods left; credit by line for tax in goods: each tells a way out. Such bills were refused altogether before, so no road is lost. No told way out: F1. Misleading words: F3.
9. **RULE ZERO** is kept: no page, block or button, and the tests use an invented paper no code names. The record's "each line its own, never more than the bill has left" does not hold in F1, nor its return guard in F2.
10. **The join**, below.

## Joining the lanes
- **MADE-COST-1 renames two functions that 0402 here states again:** `ledger_mark_copied` becomes `ledger_mark_copied_before_cost_waits` and `stock_finish_plan` becomes `stock_finish_plan_of_parts`, with new ones under the old names. If this packet lands AFTER it, the CREATE OR REPLACE here **wipes MADE-COST-1's functions without an error**. Then restate the renamed ones instead. If it lands before, the rename carries these texts along.
- In either order `stockFinish.taxed` must go in all three places of MADE-COST-1, and unclaimed tax must count in `stock_finish_lines`, in the branch for waiting cost and in the void guard.
- **BILL-FIRST-1** states `open_item_post_claimed` and `bill_issue_exact_review` again. In the one INSERT both `movements` and the longer `taken_from` must stand; the tax is read before the item lock; the settlements come from the claims WITH their tax, not from `facts->'billClaims'`; both changed conditions of the review stay.
- At least three migrations carry 0402: renumber, then make the snapshots anew.
- Owed at the join: "bill first, tax not claimed, all in one transaction", to the cent with its void; and one bill with unclaimed tax among CASH-BASIS-1's drawn cases.

## Not read, not verified
- No test, control, browser, database or CI was run by me.
- Not read: the change to `ci.yml`, the schema snapshot. Read in part: the changes to older test files, the evidence files beyond their first part, test helpers, `scripts/run-matrix.sh`.
- `open_item_post_v1` and the ledger writer were not read whole. That a void of a bill whose tax went to a job since closed is not refused follows from the writer asking for marks only without an original entry; I did not follow the call itself.
- F3's rate is for arrivals billed before the takes. Prices with parts of a cent could meet the same refusal before this packet; I did not measure that.
