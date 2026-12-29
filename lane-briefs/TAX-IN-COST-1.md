RULE ZERO COMES FIRST: GENERAL BLOCKS ONLY, NEVER A HAND-MADE PAGE. `git show origin/claude/lane-briefs:lane-briefs/RULE-ZERO.md`. It wins over this brief.
YOUR ID: TAX-IN-COST-1
TAX THAT A COMPANY CANNOT CLAIM BACK IS PART OF WHAT THE GOODS COST; tax it claims back never blocks anything.
THE OWNER SAID YES, 28 December 2026, after the published standards were read (IAS 2.11 and 16.16(a); ASPE 3031 the same in substance). Critical: money, stock, tax.

BASE: branch packet/TAX-IN-COST-1 from origin/packet/BATCH-286 at 3a11c645a. Merge packet/BATCH-286 again when its record says BUILT, later origin/main; never rebase. Migration number provisional (0430); whoever joins you renumbers by the scripts.
READ FIRST: in lane-briefs RULE-ZERO.md, OWNER-RULES-1225.md, CI-RULES-1227.md, "INSTALLS" and "POSTGRES IN THE SANDBOX" of FIELD-MEANING-1.md. In the tree AGENTS.md, docs/architecture/posting-kernel-guarantees.md, ADR-0093 (section 3 and its amendments), docs/design-notes/BILL-CLAIM.md, the records of BILL-PRICE-1, SUPPLIER-TAX, STOCK-COST (0261, 0330), BILL-ACCOUNT-1.

THE EXAMPLES THAT MUST COME OUT
A. 10 parts at 12.00 came in at 120.00. The bill: 120.00, tax A 6.00 claimed back, tax B 8.40 not. A part costs 12.84. Books of the bill: costs owed without a bill 120.00, stock 8.40, tax to claim back 6.00 / payable 134.40.
B. The same with 4 of the 10 gone before the bill: 5.04 to stock, 3.36 to what was sold, on the record each was taken for, by the road a price difference already takes.
C. Tax B half claimed (a share the company set): 4.20 in the goods, 4.20 claimed.
D. A carrier's bill of 50.00 with 2.50 claimed: 50.00 goes into the goods. With 2.50 not claimed: 52.50.
E. A bill with tax that names a job whose goods are then finished: claimed tax changes nothing; unclaimed tax is in the made goods.
F. Price and tax together: bill at 13.00 for goods that came at 12.00, with unclaimed tax on 13.00. A part billed. Two lines with different taxes. A tax printed on the paper that differs by a cent from the worked-out one. Rounding: the lines' shares add up to the tax of the bill to the cent.
G. A credit of the supplier, goods sent back, a void: the exact mirror; the unclaimed tax leaves with the goods it belongs to. A closed month. Another currency as far as the goods' own road allows it.

WHERE IT IS REFUSED TODAY: `billClaim.taxNotClaimed` (0348_bill_price.sql:322-326), `stockCost.taxed` (0330_goods_marks.sql, stock_cost_plan: refuses any tax, also one claimed in full), `stockFinish.taxed` (0348_bill_price.sql:805-811: the same). Expense bills already do it right: 50.00 with 5.00 claimed and 2.00 not costs 52.00.

BUILD: one rule in the shared engine: unclaimed tax of a line is part of that line's cost and takes the road the line's cost takes (stock, own equipment, a job, an expense). No second method beside the price difference. No tick to choose it, because it is not a choice; whoever could issue the bill without tax can issue it with tax. If the road of the price difference asks a right today that a person who enters bills may lack, do not pass round it silently: say in the design what happens, so that no bill is locked out and no cost is shown to who may not read it.
The three sentences that say "a question for your accountant" go. The review of the bill names it: "8.40 of tax is not claimed back and is part of what the goods cost."
The amendment to ADR-0093 is part of this lane: at most 12 lines, dated 2026-12-28, "the owner said yes", what is settled and what is not.
NOT YOURS: any rate, which tax is claimed or by what share (the company enters it), the tax report's boxes, tax the company works out itself on goods bought without it, tax in a bad debt, tax inside money received in advance, tax between own companies.
NEIGHBOURS: MADE-COST-1 states `stock_finish_plan` again and BILL-FIRST-1 the comparison of a bill and `open_item_post_claimed`, on branches of their own. Keep your changes in those functions few and apart, name each function you state again at the top of the record, and add nothing to a signature. Never merge their branches.

RIGHTS: no new role, right or grant. If a database function needs a grant, stop at the design and list it with one plain sentence: the owner says yes first.
WAY OF WORKING: a design of at most 100 lines first (docs/execution/packets/TAX-IN-COST-1.md, Status: DESIGN): the entries of A to G line by line, rounding, locks and their order, undo, who may, every sentence people read. Push it with a first line "DESIGN READY TAX-IN-COST-1" and write the red tests of A to G while it is read. Then build, with controls only for money, stock, rights and company separation. "CODE FINAL TAX-IN-COST-1" when the gates of what you touched are green.

FROM THE READ OF CASH-BASIS-1 (accepted at 7e301c0d0; it lands before you): your entries fit it as designed (goods 128.40, claimed tax 6.00 outside the profit). When it is under you, one bill with unclaimed tax joins its drawn cases.

THE READ OF THE DESIGN: REVISE at 24166b6de (28 December, 21:55Z). The full text: `git show origin/claude/review-TAX-IN-COST-1-design`. The rule and the entries A to G are right. All five points and all "take along" are taken with the cures the review names. Rulings:
- 1. `goodsBack` is asked only when the price differs. For tax alone the trace stays as it is (2.02 in the case with 3 taken before 2 went back); the design says so. No second way of weighing.
- 2. `beforeGoods` is asked only when the price differs. The paper keeps its own day, always.
- 3. The split is taken out in the database after the digest, for both callers; tested on the raw answer.
- 4. "the rest on another return", tested through to both credits.
- 5. The weight of `tax_allocate_printed`, for each returned line, never above what the bill left unclaimed; both cases tested.
- Archived job: the tax share goes to it, because the take names it already.
- Every early check that a bill with unclaimed tax now meets and that does not concern its tax is asked only when the price differs: no bill that passes today without the tax may be refused because of it, unless the design names the case and its way out.
Because each cure is given, there is NO second read of the design: put them into it and build. The read of the code asks for each by its test. Push CODE FINAL TAX-IN-COST-1 when the gates of what you touched are green.

FOR THE JOIN WITH BILL-FIRST-1: it writes `movements` in `open_item_post_claimed` too. Both changes must stand after the join; if `movements` is lost, every bill with its goods in one press is refused.

THE READ OF THE CODE: REVISE at 47d8c5d0d (29 December, 01:55Z). Full text: `git show origin/claude/review-TAX-IN-COST-1-code`. All else is right. Three cures:
- F1. Where every weight of a tax within a credit is 0 and its unclaimed part is not, share by the unrounded tax. Test with the review's amounts (50.00 claimed in full, 53.50 by half, 7 %), in both orders, to the cent, and with the void.
- F2. `stock_return_one_bill` asks about every bill of the arrival, not only the chosen one (leave out the third argument). Test: bill 1 without tax, bill 2 with, 8 of 10 go back: refused with the number that may go, then both returns and both credits to the cent.
- F3. RULING: take the better cure NOW, because one return in four of an item without other stock would meet it. The return that takes the LAST of an item's stock takes what stock holds, when that differs from the bill's share only by rounding (bound: one cent for each movement of that item since the arrival, never more); the difference goes where the credit already puts it, Price difference. One rule, the same in the TypeScript and in the database's check, with its own test (10 at 12.50 with 8.75, 1 used, 9 back; 8 at 19.99, 4 used; and one with a larger difference that is still refused) and one control. For the larger difference (the 0.50 after 3 taken and 2 back) the refusal names tax that is not claimed back beside freight, and says the way out for each. The record says both cases with their amounts.
- Take along 4 and 5 stay as the record has them. Say in the record what the review writes about 2.02 and 2.52.
NOT YOURS: the join notes in the review; the orchestrator keeps them for the batch.
Then CODE FINAL AGAIN TAX-IN-COST-1 with only the gates of what you touched; the same reader reads only the difference.


## YOUR STOP, 29 December: right to stop. RULING: cure the check exactly, do not loosen it
1. `unshared_receipts` in `stock_books_reconcile_movements` accepts a line gone whole that gave back a cent more or less ONLY when all of this holds, worked out from the stored rows and not from what the return says: after that return the item stands at 0 units AND at exactly 0.00 in that currency; the difference is what stock held at that moment beside the line's share; one line of the item took it; at most one cent for each movement since the arrival, and at most 0.05 over the whole return. Take the numbers from `stock_return_last`'s own rule (one place that says it, asked by both, if the function can be shared without a grant). Anything else is named as today.
2. Tests: your case every time (1 at 10.00, 3 at 10.01, 1 used, 3 back at 30.02) is clean; "two lines of one arrival" with BOTH orders of the IDs, so no chance is left in that file; and four wrong books that must still be named: a cent off while units are left, a cent off while value is left, two lines that each took a cent, 0.06.
3. The 18 controls on 0384 follow their text; both live-body tests name it; one new control: the condition "0.00 left" taken away.
4. In your record for the join: MADE-COST-1 (f8624e8a5, its 0402) states the same function again; write the ONE joined text of that clause, ready to paste.
5. Run `tax-in-cost-back` ten times on fresh databases; say the count.
Push CODE FINAL AGAIN TAX-IN-COST-1; its reader reads that change alone, because it touches a check of the books.
