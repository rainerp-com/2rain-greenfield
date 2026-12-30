Verdict: REVISE
4b0a5584d2a1fedc0da26b30811ec450a5735dfe

Read: d99fa8ff08..4b0a5584d2, by git only; nothing was run. M1 and M3 are cured. M2 and M4 are cured but for one way each, in which a figure is still wrong without a word. Both cures are small; after them only that difference has to be read again, not the packet.

## Musts

**M2b. A credit the buyer has booked and not used on a bill yet: the costs are too low, and the page says they are too low by 0.00.**
- Place: `0408` (the credits: only what names the bill or is used on it), `goods-between.ts` (`gave`, `took`), sentence `credited` in `together-source-read.ts`.
- Harm: outside sales 5,000.00. North bills South 1,000.00 of work; South books the bill and **pays it**. North then credits 400.00 on that invoice, South books the supplier credit of 400.00. It cannot be used on the bill, which is settled (`openItem.targetNotOpen`); it waits for the next one, for months or for good.
  - Shown: sales 4,600.00, costs -400.00, result 5,000.00. Right: 5,000.00, 0.00, 5,000.00.
  - Said: "North credited South 400.00 ... and South took 0.00 off its bill: ... so sales are too low by 400.00 **and costs by 0.00**". Costs are too low by 400.00. Who corrects by the sentence gets a result of 5,400.00.
  - The same stands between the two ordinary presses, "Post credit" and "Use on a bill", with a bill that is still open.
- Cure, one of the two:
  - (a) give the part of such credits that is not used, where the credit stands on the supplier who is the other company (0385's parties), and name it for the pair with its amount: "South has 400.00 of credits from North that are used on no bill: they are not taken out, and costs are too low by them"; or
  - (b) no figure for what is not known: where the buyer's side is lower, the sentence says that South may have booked a credit it has not used on a bill, that this is not seen here, and that costs may be too low by up to the difference. The row then leaves "second says" empty instead of 0.00.
- Test: `together-credits`: between the paper and its use, and once with a bill that is paid: the figures above and the sentence. A control on the new words. Today `takesOff` always does both presses at once, so the state is never looked at.

**M4b. A gain in goods that went on to an own company on a sale that is tied: said in the year of the sale, not after.**
- Place: `goods-between.ts`, `inStock` (from line 632): goods of an untied paper count as gone once the item is at zero and every movement out stands on a cost. A sale to an own company stands on a cost too, but those goods are still here (`travels`).
- Harm, with two companies: North buys for 600.00 and sells to South for 1,000.00 on an invoice typed by hand; South adds the cost to stock. South then sells all of it back for 1,000.00, billed by what was taken, and North adds that cost to stock (tied). January of the next year: the second paper has a gain of 0.00, the first is untied. Stock is shown as 1,000.00 where 600.00 is right, equity 400.00 too high; no sentence and no row.
  - The same with a third own company: South sells on to West for 1,200.00: 200.00 is taken out, 1,000.00 is shown, 600.00 is right.
- Cure: in `inStock` a movement for which `travels(m)` is true counts as still in stock. One condition; "may still be in stock" is already the right wording.
- Test: both cases in `goods-between.test.ts`, asked for January: `standing.stocked` has INV-1 with 1,000.00. A control that takes the condition away.

## Shoulds
1. **A gain that is not lost is called lost.** Ten for 600.00, billed 1,000.00; South uses six (600.00), undoes the added cost, sends four back, adds 600.00 again. The rest of the gain (240.00) finds no goods. The result is right, but costs stand at 600.00 instead of 360.00 beside a line of 240.00 "could not be taken out", and the balance sheet says ever after that it may be too high by 240.00. It is not. It belongs to the cost where the added cost of goods gone went.
2. **600.00 added again (old should 5) is cured inside one time only.** Sale in December; undo, return, credit and 600.00 again in January: January shows a cost of 400.00 that is none (result -400.00, right 0.00). It is said ("0.00 stays an income of North and 400.00 a cost of South"), so no must. The record should say "inside one time".
3. **Home in one month, gone in the next.** November shows 240.00 too much and says so; December shows 0.00 and says nothing, so the two months together are 240.00 too high though the year read as one is right. One sentence in December would do.
4. **A pair that is unread for one kind of invoice and read for another** (a company with two kinds of own bills) stands in `pairs` and in `unread`: the page says "nothing of it is taken out" while the papers of the readable kind are out and are named. No leak; the sentence is not true. Say "some of what", or treat such a pair as unread whole.
5. **Credits and uses are read as they stand today.** A credit of November used on a bill in January changes November's page afterwards: named before, out after. The record says this of voided invoices only.
6. `returned` with 0.00 (gone from South, not yet at North): the figures are right there, stock 600.00; the sentence still says "0.00 ... is not taken out, so the costs of North are too low by it". Leave it out at 0.00.
7. A buyer's credit used on the next bill gives two sentences "not taken out" (INV-7: 400.00 and 0.00; INV-8: 0.00 and 400.00). True, and it cancels; one word that together they are the same would help. The usual way after a paid bill.
8. With 50 companies the sentence for unread pairs can name 2,450 pairs. Five and "... more", as for papers.
9. `readBetween` asks each company in turn, for each kind, up to four questions, before the time limit of the read begins. With 50 companies nobody has measured it. The credits in 0408 are not measured either; the record says so.
10. The hidden cost of a piece (`costed`) has a test and no control: the control of 0408 proves only the database's own right. `standing.twice` has no control of its own.
11. Two doc comments stand above `creditsOn`; the first belongs to `creditedOf`.

## Notes for the joiner
- Heads today: main 412a72fd2, BATCH-291 e857f684b2, CURRENCY-1 e2e06a6d8 (moved since the last read).
- **Migrations.** Main holds 0408 to 0415, 291 goes to 0419, CURRENCY-1 has 0408 to 0418 of its own. Both of this branch go behind the last one.
- **`staff_member_closed_part`: the one that loses something without a conflict.** The branch's 0409 is 0407's text with one `eachCustomer` line. Main stated the function again up to 0415 (formulas and more). Renumbered as it is, 0409 would open again all that 0408 to 0415 closed. Take 0415's text, or that of whoever is last, and add the `eachCustomer` line; then `closed-parts-kept.test.ts` with both lists.
- **22 older control files** name 0409 as the place of that function and conflict with main: point them at the file that states it last. They were not run again on this branch.
- **Suites.** 859 to 862 are taken on main too (859 to 872; 291 to 877; CURRENCY-1 uses 859 to 866): new numbers, and new rows in `ci.yml`, where this branch moved whole blocks. Two keys of one name in `package.json`: the second wins silently. 862 now holds two files, about 270 s by their own estimate.
- **`ledger_together_goods` takes seven arguments.** Whoever states it again must keep the REVOKE and the GRANT for the long form. `createCompaniesTogetherGateway` asks for `readBetween`; every maker of it in other lanes' tests needs it.
- **BATCH-291:** conflicts in `reader-rungs.ts`, `source-report-words.ts`, `engine-source-reads.ts`, `source-report-run.ts`. No conflict and still open: `source-beside-run.ts` asks one company only and never `seenInEach`: a source over several companies must be refused beside another, or asked in each. `limited` to unite over the companies, `askIn` for every maker of a run, `taken.stocked` inside `pressed.one`, `DOCGEN_LINE_CUSTOMER_SURFACE_READER` above the highest number.
- **CURRENCY-1:** 0408 sums `ledger_lines.amount` in three places now: sold and bought, kept, and the credits. It needs `home_amount` there; `used` of a credit and `unbilled` are in the paper's own currency and must not be set against it. Safe only while 0380 refuses two currencies first. `currencyDifference()` takes no arguments yet.
- Main's first stock and finish cost (0413, 0414): a cost they put on goods is an added cost or a movement for `goods-between.ts`; run its cases once with each.

## Answers
**1. The four musts.**
- **M1 cured.** The program asks before anything is read: every invoice, bill, credit and use of a credit, whole types, no own records only, no hidden field, in both companies. 0408 asks both papers and every credit again and only narrows. Tests: own invoices only, total hidden, no right to credits, cost hidden, no pair named; controls in the program and in the database. The first two rights are given by the test and not by a role, and the record says so.
- **M2 cured for every credit that names a paper or is used on one;** work 1,000.00 credited: 5,000.00 and 0.00; one side only: named with 1,000.00; all goods back: 0.00. Tests through the app, two controls. Open: M2b.
- **M3 cured.** Stock 600.00, result 0.00, gain 640.00, through the app and by arithmetic; also with goods from a third company, and two sold before. Control present.
- **M4 cured** for goods billed by hand, costs that may not be read, and goods made into something else, with sentence and row in later times. Tests and two controls. Open: M4b.

**2. The nine shoulds.** 1, 3 and 4 done; 2 done for voided invoices; 5 inside one time; 6 to 9 named in the record with figures.

**3. One report by hand.** North buys ten for 600.00 and sells them to South for 1,000.00 in December; South sells three for 450.00. January: four go back, 400.00 credited on both sides, two sold for 300.00.
| | December | January |
|---|---|---|
| Sales | 1,450.00 - 1,000.00 = 450.00 | 300.00 - 400.00 + 400.00 = 300.00 |
| Costs | 900.00 - 600.00 - 120.00 = 180.00 | (466.67 - 240.00 - 400.00) + 240.00 + 400.00 - 346.67 = 120.00 |
| Result | 270.00 | 180.00 |
| Stock | 700.00 - 280.00 = 420.00 | 240.00 + 233.33 - 173.33 = 300.00 (five at 60.00) |
| Equity | 550.00 - 280.00 = 270.00 | 623.33 - 173.33 = 450.00 |

It balances in both, no gain is out twice, none is left without a word. The other order in January (sold first, then back) ends at the right stock too. Credit in January and goods in February: both right. Gone in December and home in January: both right. Home in December and gone in January: December says 240.00 (should 3).

**4. Who learns what.** Without the right in one of the companies: that company is not in the read at all; no figure, name, count or sentence. Without the whole papers of a pair: one sentence with the two names, decided by the rights alone, the same whether there is a paper or not ("If there is any"); one row for the pair, no number, no amount. No paper of such a pair is read, so the time tells nothing either. Should 4 is the one place where the sentence is not exact.

**5.** No new function, right or table since the last read; one function changed its arguments, and snapshot, REVOKE, GRANT and the owner's table agree. RULE ZERO holds: no page, list or button by hand, no type named in the code. Time: the arithmetic no longer searches the whole list for each paper; 0.4 s for 2,000 papers by the record, not verified.

**6. The record** is true as far as it goes and honest about what was not run. To add: the credit that is not used (M2b; section 6, point 5 says how a credit is known, not what is shown when it is not), shoulds 2 and 5.
