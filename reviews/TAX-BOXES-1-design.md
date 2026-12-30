Verdict: REVISE
980331bd0c9753bb08db0c8bdac815b186976897

Read by git only: the design, its brief, BOOKS-PLAN, 0072, 0152, 0296, 0317, 0318, 0322, 0326, 0402, 0404, 0405, `cca.ts`, `cca-catalog.ts`, and the branches CLOSE-LIST-1 (86d449edc3) and CURRENCY-1 (d3a02bf1d9). Nothing was run. The law text of the wear table was not looked up here either.

The plan is right and general. Two things in "Filed" must be settled first; both are a few lines of the design.

**RULE ZERO: kept.** Boxes are named lines of an ordinary report, returns are an ordinary list, filing is a button for any page. No rate, form, box number or province is new in code. The old "Tax report" page stays as debt and gets nothing new but right figures.

## Musts
**1. A return must hold every row its boxes count, not only entries with tax.** The design holds "each entry with tax of that office", but the boxes also count sales and purchases without it. "Late" is then "a day in filed days, in no return". Three cases go wrong:
- *Counted twice.* Filed quarter: 1,000.00 of sales with tax, 200.00 without, box "all sales" 1,200.00. The 200.00 is in no return, so the next quarter counts it again. If it is not to count as late, then a sale without tax entered later changes the live figures of the filed quarter, and "always equals what was filed" is not true.
- *Two offices.* A sale with only the tax of office B is a sale "without this tax" for office A. It belongs in a return of each.
- *Before the first return.* The first return starts 1 April. A bill of 28 March entered in May is in no filed days and in no later ones: it counts nowhere and nobody is told.

*Cure:* a return keeps every entry of which the source gives a row to that office, taxed or not; the unique key is entry and office, among live returns. Late means: in no live return of that office. What lies before the first filed day and is in no return stands by name on the review and in the list. The fingerprint the yes is bound to covers all these rows and the form's version, and is worked out again under the lock; the tax accounts alone would not notice a sale without tax posted in between. Tests: a sale without tax in the quarter, one that comes late, one paper with taxes of two offices, a bill from before the first return, undo and file again.

**2. Say exactly which lines "what is owed" is compared with.** As written, "refused when the box differs from the tax accounts" stops the second return, and often the first:

| | Tax on sales less claimed | Also on the tax accounts in those days | Accounts moved by | Result |
|---|---|---|---|---|
| second quarter | 300.00 | filing of the first quarter, entered 20 April: -300.00 | 0.00 | refused, every time |
| first quarter filed here | 300.00 | last year's tax paid by hand on 15 February: -300.00 | 0.00 | refused; or, if the form counts the payment, nothing owed and 300.00 too little paid |

*Cure:* for each tax account and each tax on it, the box equals the tax lines of the entries this return holds. The entry of a filing and the one that turns it back are never held, never late and in no box that says what is owed, whatever their day. "Paid or moved by hand" and "brought over" are held and moved only if the form's owed box counts them (an instalment of this period). If not, the review names each one, it stays on the tax account, it is no reason to refuse, and it does not turn up as late. The review shows the tie: balance of the account = held now + named as left + not yet filed. The entry's lines keep the tax on them, since one account may serve two taxes. Tests: two returns after each other, an instalment, a payment for an earlier period, undo, then filing again.

## Shoulds
- **The turned back entry.** The writer takes a `reversal` only with a row in `ledger_scheduled_reversals` for that very day (0326). Make that row in the same transaction, as 0402 does; day not before the filing entry, not in the future, books open. `tax_return_file` and `tax_return_undo` use the single-use grant of the press, as every posting does; the signature should say so.
- **The list of functions is not complete.** `tax_settings_read` (0296) is what the sales tax page shows of a code; without it nobody sees the new mark, nor in the history. If the owed amount is kept apart from `tax`, look at `tax_allocate_input` and `tax_allocate_printed` too: both take "tax less claimed" as what goes into the cost.
- **Names.** A row whose paper the reader may not open keeps its amount and loses its name and its customer or supplier, as in 0318. That holds for the source, for the rows behind a box and for the late ones on the review. Test it.
- **Too many rows.** Filing refuses when the source had to stop at its limit, and says which shorter days would fit. Never a return from a part.
- **Two sides.** Put the entry in the record: price 100.00, tax owed 5.00, 40 % claimed gives cost 103.00, to get back 2.00, to pay 5.00, supplier 100.00. Test it with a credit of half, a void after the return was filed, goods that arrived before, a company without a number (owed 5.00, claimed 0.00, cost 105.00), and one other printed tax on the same bill. The old tax report must not call the owed side "tax on sales".
- **Wear table.** `ccaPoolYear` has no silent choice of version: whoever asks names it, and until a person confirmed version 2 that is version 1. Under version 2 a missing day acquired is refused. The rows must cover every pair of days once: the design says nothing for acquired from 2025 and used from 2034 on. The factor for "not eligible" stays 0.5 in each new row, or says why not. The brief wants a page a person can open: make the wear list a third ready design.
- **Days of one office** may not overlap among live returns only; one taken back keeps its days and is in nobody's way.
- **Profit when paid** (0404) must not move by a filing or by paying the office. One test.
- **At the join.** 17 functions are written whole again. CURRENCY-1 already rewrites `open_item_post_account_plan` and `ledger_write_entry`; TAX-ENDS-1 will touch the tax report and the posting. Whoever comes second starts from the text that is on main that day and shows the difference; where one clause changes, change that clause only.

## The questions, as rulings
1. **Which day a paper counts:** the day of its entry in the books, as today. Go on; the accountant may say otherwise later, and the row carries the day of the paper as well.
2. **Does a late paper belong in the next return:** yes, by name, with its own days beside it. The filed return is not changed. Whoever has to correct the old one with the office takes the last return back and files it again.
3. **Class 8 at 1.5:** only as the proposal it is. 200.00 x 20 % x 1.5 = 60.00 is right, and 40.00 under version 1. The text of the law was not opened, only quoted by a search; the row says so and keeps saying so until somebody has read it at the address. Nothing claims, books or picks it by itself.
4. **The claimed share of tax a company owes itself:** the percent a person typed on the code. Never filled in beforehand, never guessed; without the company's number 0.
5. **Does the lock need the function of closing:** no, that is right. Only `ledger_write_entry` writes, and it takes the company row FOR SHARE, so FOR UPDATE puts filing wholly before or after each entry and each close. A filed quarter may stay open in the books, and a closed one may still be filed when the day of the entry is open.
6. **Does it touch what CLOSE-LIST-1 changes:** no function of the ledger. That branch adds a check when the books are closed and leaves `ledger_apply_books_close` as it is. One place meets: its test `ready-before-doors` wants every press listed as "asks" or "not offered". Whoever lands second adds filing and taking back there; "not offered" is fine for now.
7. **Too big?** No, but build it in this order, each finished by itself: the wear table; boxes and "Filed"; the code with two sides. The last one changes how bills are posted, so it can wait without holding up the others.

## For the owner (a yes is needed before it lands)
- Seven new functions; none gives a new right. But whoever may read the tax report and post journals in a company can from now on also file a tax return there and take the last one back.
- Two new tables no login reaches directly: the returns, and what each one holds.
- Whoever may enter tax codes can now also say "the company owes this tax itself", which books tax to pay on every bill with that code.
- "File a tax return" sends nothing to a tax office. It keeps the figures and makes one entry.
- The new button and lists stay closed in the real sign-in until the owner opens them; the record should say where, and test it.
- For the accountant: rulings 1 to 4.
