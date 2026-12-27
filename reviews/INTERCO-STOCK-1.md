Verdict: REVISE
c7dfec21a1f86f3afcc5ececcf567f054db798b2

# INTERCO-STOCK-1, the entry and what the lane changed since d212284b4

Last code read. Read from git only: no test, build or container was run, so "green" is the record's own word. The merges of BUTTON-ACTS-1 (6c459ef95) and BATCH-281 are not read here. The accepted engine still stands: both points below are about what the page SAYS, never about a wrong cent or half a move. `se` = packages/postgres-provider/src/step-engines.ts, `cm` = company-moves.ts beside it, `step` = company-move-step.ts beside it.

## Blocking

**1. The same form pressed twice at once: the page can say "Nothing was moved in either company" although 8 pieces went (point 27).** `se:1057`, `se:1069`, `se:1077`.
- Scene: the shop has 12 filters (58.80), 8 are to go (39.20), and the button is pressed twice. Press 2 asks `did` before press 1 has committed, so it hears nothing. Its reading then waits for press 1 and finds 4 filters. It answers "there are fewer of them than you want to move ... Nothing was moved in either company". The browser shows this last answer. For a move back it says "taken back already. Nothing was moved".
- The page then offers "Look again", which ends in a new form with a new key. With enough stock the goods go twice.
- With 5 of 12 it goes well only because the second reading comes out the same. The test of two yeses at once (`company-moves.test.ts`) calls the engine directly and never passes the button.
- Cure: merge BUTTON-ACTS-1's 12f3c69445 (it asks `did` again after every such refusal), and add one test through the button: two posts of one form at once, 8 of 12. Both answers say that the goods went; 4 and 8 pieces, 19.60 and 39.20.

**2. A lock wait that ran out says "so nothing was done; try again" while the first press of the same form is still at work.** `cm:869-871` (every wait), and `INVENTORY_POSTING_LOCK_TIMEOUT` in company-move-words.ts. The cure of point 1 does not reach this one: `did` still finds nothing, because press 1 has not committed.
- Scene: 5 filters are to go. Press 1 holds the stock keys and waits 12 s for the rental company's books, which a month close holds. Press 2 waits its 15 s for the stock keys and answers "Somebody else is working on the same records at this moment, so nothing was done; try again." One second later press 1 commits. The person looks again, gets a new key and says yes: 10 filters are gone instead of 5, and 49.00 is owed instead of 24.50.
- It can happen in the reading before the yes (the rehearsal takes the same keys) and in the yes itself.
- Cure: in the shared confirm, a wait that ran out is a reason of its own. It never says that nothing was done. It says that this is not known yet, and the page gives back THE SAME yes (same key, digest and proof) to press again, not "Look again". The same key moves goods once, whichever press ends first. The file is BUTTON-ACTS-1's, so agree there who writes it. Test: hold press 1 past the wait, as `between` does in `company-moves-beside.test.ts`, then press again: moved once.

## The seven questions

1. **Rights and ways in: right.** Shown: only to who holds both rights in two or more companies. Read and pressed: both named companies, in the gateway, in the engine and in the database, again under the locks. Amounts, total and entry numbers only for who reads costs in both; else "not shown to you". A forged company or move gets the one refusal that names nobody; a forged product, place or document moves nothing and names nothing. Family `engine`, not `proposable`, no operation of its own: no step, company rule or import reaches it on this tree, and the database refuses assistants, robots and automations at every door.
2. **Two presses: no**, see Blocking 1 and 2. A lost answer sent again later is right. A COMMIT whose answer was lost is thrown and never told as "nothing". Two presses that both reach the engine are right too: the second waits, finds the stored move and tells it.
3. **`locks` null: safe for one press.** Stock keys go in one sorted order, then the lower company ID first, so opposite directions cannot circle; that is tested both ways. For ticked rows see the join.
4. **The figures, by hand.** 58.80 / 12 = 4.90; 5 x 4.90 = 24.50; 58.80 - 24.50 = 34.30. Right. The bill: 12 x 0.90 = 10.80 more, 7.20 for the 8 that stayed and 3.60 for the 4 that went; after the void 60.00 and 0.00. Right.
   Reading them, each of the seven would fail without its guard: closed stock, the undo beside the bill, and held goods would give a review instead of a refusal; the lost answer would fail on the spent yes; dated ahead would come in other words; costs in one company would show 23.31; the lot would arrive without its date.
5. **Widened for all: nobody sees more.** `record-choices.ts` lists as the person and says "a record you cannot open" for the rest. `DesignIndex.operation` is a lookup. The other company of a named record only changes a link, which asks its own rights. The refusal words without names name nobody. The narrower offer of the record's values touches no older act, because no older act has lines.
6. **RULE ZERO: met.** No page, route or list of its own under apps. A company puts the act on a made-up type through the ordinary button block, and the test does it by clicking.
7. **`stock_difference_read`: right.** Compared with 0309 two things changed: the day of counting is asked only where something was counted, and the cents of a move need the cost right in both companies. Nothing else.

## Filed

1. Behind the button a lost answer is NOT given again once the act was closed or a right went away: `may` refuses first, with "Nothing was moved in either company" (`MOVE_REFUSALS.notAllowed` and `.notFound`). The record and the test claim it for the closed act, but only through the engine. That person cannot send again. Cure with Blocking 2: take that sentence out of both.
2. `cm:1152`: reading the finished move stands inside the `try`. A connection lost there says "nothing was done", which the merge of Blocking 1 cures. A release or policy changed in that instant says "This move does not exist, or you cannot open it". Cure: read outside the `try`, and say that the goods went and cannot be shown now.
3. A review left open until its yes ran out ends in a thrown error, not in "read it again". Nothing moved.
4. `company-moves-owed.test.ts`, costs in one company: the pattern `/7\.77|23\.31|2331|777/` also reads random IDs and the digest. By my count "777" turns up there about once in twenty runs. Look at the amounts, or leave the IDs out.
5. `company-moves-bill.test.ts` does not check the shop beside the standing bill: 8 pieces at 47.20.
6. `recordChoices` gives no company to a list that needs one. Products and places need none; a type kept per company would throw.
7. The button to take a move back asks the posting right in both companies when shown, and the right to make a document there only when read. Then it is refused in words.
8. The cure of question 7 is read back on a move only, not on an ordinary adjustment.
9. The record: "A lock wait that ran out says that nothing was done" goes with Blocking 2; CI tier as in point 40.

## For the join of batch 282

- Numbers: 0379 stands also in INTERCO-BILL-1 (keep ONE `companies_taxed`), 0380 also in INTERCO-BILL-1 and TICK-ACT-1. Renumber; the controls and `CLASSIFIED` follow; snapshot and shards anew.
- No other branch of 280 to 284 restates `stock_books_reconcile_movements` or `stock_difference_read` today: the text here is the last one. Look again at the join.
- Point 33 (`onlyByYes` read to the approver and to the person who presses) must be in the joined tree: here it is only written.
- TICK-ACT-1 (51d5d417a) does not read `locks` yet, and `moveToCompany` has no `ticked` part, so nothing is open today. When it gets one: `each` only, never `all` (a second move in one transaction is refused by the ledger), and each row a key of its own, or `did` answers row two with row one's move.
- Four control files of other packets name pages the contract deleted; BUTTON-ACTS-1 re-points them.
- INTERCO-BILL-1 beside a move: goods that are moved and also invoiced are owed twice. Its review says so; this one speaks only of a price ("make an invoice"). One sentence here would close it.
