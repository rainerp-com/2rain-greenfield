Verdict: REVISE
de77977b08976b1ff9934cd58b1863c9ec3439c4

Read: 4b0a5584d2..de77977b08, by git only; nothing was run. M4b is cured. M2b is cured as long as the credit waits. When the money is paid back, the usual end of a credit on a paid bill, the same silence is there again. The cure makes 0408 simpler. After it only that difference has to be read.

## Must

**M2c. A credit that is used, but on nothing the two companies share: costs are too low, and no word of it.**
- Place: `0408`, the credits that name no paper: `h.<total> > coalesce(u.amount, 0)`. `u.amount` is everything the credit was ever used on, also what is no paper between the two. A credit used up elsewhere is therefore not given, and on no paper of theirs is it found either.
- Harm, money paid back. Outside sales 5,000.00. North bills South 1,000.00 of work, South books the bill and pays it. North credits 400.00 on the invoice; South books its supplier credit of 400.00.
  - While it waits: right, see answer 1.
  - Then North pays the 400.00 back, and South books that with the block that is there for it ("a supplier's credit comes back", `customer-credit-refund.ts`): the paper for the money is issued with the credit used on it, by an application like any other (`openItem.apply/v1`). Used is now 400.00 of 400.00.
  - Shown, as before: sales 4,600.00, costs -400.00, result 5,000.00. Said: sales are too low by 400.00, South used no credit on its bill. **Of the 400.00 in the costs: no sentence and no row; both were there the day before.** Who corrects by what is said gets a result of 5,400.00; 5,000.00 is right.
- The same without money: South uses the credit on a bill of North that was typed by hand or brought over from the old system. It is not linked, so it is no paper here. And the same for the seller, where a company's customer credit names no invoice and is paid out: sales are too low without a word.
- Cure: count as used only what is used on the papers this answer holds. Those rows are in `credits` already, from the step just before (`paper`, `record`, `used`): what is left of a credit is its total less the sum of its own rows there. The walk over every type of use is then not needed for the sum. Say it so that it stays true: "that are used on no bill the two companies share", not "on no bill".
- Test, through the app: the paid bill of `together-credits`, then the 400.00 paid back: `waits('400\\.00')` still matches, and what is shown and said still comes to 5,000.00 and 0.00. A second one: used on a bill that is not linked. A control that counts all uses again.

## Shoulds
1. **Goods sold on count as in stock for ever.** `travels` keeps the paper once the goods went to an own company, also when that company has sold all of them outside. Example: typed by hand to South, on to West, West sells all ten: no stock is left, and every later balance sheet says that INV-1 "may still be in stock for the 1000.00", "stock and equity are too high by it". Too much said, not too little, so no must. Either look at the item in the company it went to, or say "may be too high", and put it into the limits.
2. **Whose record it was.** A credit is given to a company also by a naming that was taken back (`DISTINCT ON ... ended_at DESC NULLS FIRST`). An outsider named as South by mistake, and put right since: its credits are said to be South's as long as the two trade. No figure moves, but the amount said is another customer's. Take a naming that ended only for papers of its time, or only where a linked paper names that record.
3. **Forty trading pairs.** The record says it: the two rights cost about 45 ms a pair, so near forty pairs the 2 seconds are gone and nothing is taken out. That is seven companies that all trade with each other, well inside "2 to 50 companies". It belongs into the limits in plain words. The right of a type in a company is the same for each of its pairs: asked once for each company and type it would be about 14 questions, not 42 times two.
4. A credit note that names an invoice of one kind and is used on an invoice of another kind counts whole on the first and again on the second. Seen by reading, in this and the older sum; no test.
5. `creditRest` takes gross from net: total 452.00 with 52.00 of tax, 100.00 used: 300.00 is said where about 311.50 of the cost is left. Own bills refuse tax today; one line in the limits.
6. A kind of own bills that cannot be read at all (its shape is gone from the design) now makes every pair unread for everybody, with "could not be read whole". Before, only that kind was left out.
7. No test: the naming that ended, a credit used in part and waiting for the rest through the app (only the arithmetic), a seller's credit that names no invoice through the app.

## Notes for the joiner
- Heads today: main f8fca1f721 (migrations to 0419), BATCH-292 faf86372cc (0420), BATCH-293 0dcc1056d0 (to 0424), CURRENCY-1 71f1dc96ea (0420, numbers of its own).
- **0409 is still the one that loses something without a conflict.** `staff_member_closed_part` was last stated on main in 0415; the branch has 0407's text and one `eachCustomer` line. Renumbered as it is, it opens what 0408 to 0415 closed. Take 0415's text and add the line (292 and 293 do not state it again; CURRENCY-1 does, in a 0415 of its own). Then `closed-parts-kept.test.ts` with both lists.
- 0408 and 0409 go behind the last number, together. 22 older control files name 0409 and conflict with main: point them at the new file. They were not run on this branch.
- Suites: main uses 859 to 877, 292 to 880, 293 to 886. 859 to 862 of this branch need new numbers, in the headers of the tests, `package.json` (two keys of one name: the second wins silently), `run-matrix.sh`, `ci.yml` and `reachability-producers.ts`.
- With main now also: `reader-rungs.ts`, `source-report-words.ts`, `engine-source-reads.ts`, `source-report-run.ts`. `DOCGEN_LINE_CUSTOMER_SURFACE_READER` is 293 here and 308 is taken on main: the next free one above the highest. `limited` to unite over the companies, `askIn` for every maker of a run, `taken.stocked` inside `pressed.one`.
- No conflict and still open: `source-beside-run.ts` on main asks one company (`companies: [now]`). A source over several companies must be refused beside another one, or asked in each.
- `companies-together-rights.test.ts` merges by itself; its maker of `createCompaniesTogetherGateway` needs `readBetween`. 0408 has seven arguments; REVOKE and GRANT name them all.
- CURRENCY-1: `home_amount` in 0408 for sold and bought, for kept and for the credits (one join now); `used` and the total of an unused credit are in the credit's own currency.

## Answers
**1. The two musts.**
- **M2b, while the credit waits: cured.** By hand: sales 5,000.00 + 1,000.00 - 1,000.00 - 400.00 = 4,600.00, costs 1,000.00 - 1,000.00 - 400.00 = -400.00, result 5,000.00. Said: sales too low by 400.00, costs too low by 400.00: 5,000.00 and 0.00, as is right. Used in part (100.00 on the bill, 300.00 waiting): both parts are said or taken out, and they add up. Booked in November and taken back in December: each month its own. A draft: nothing. 0.00 is said of nobody any more, and the row leaves the cell empty. Tests between the two presses and with a paid bill, a control for what is read and one for what is said, each red for its own reason. Open: M2c.
- **M4b: cured.** By hand: ten for 600.00, typed by hand to South for 1,000.00, sold back tied for 1,000.00: North's stock 1,000.00, gain of the second paper 0.00, right 600.00; January says INV-1 with 1,000.00. On to West for 1,200.00: 1,200.00 - 200.00 = 1,000.00 shown, the same sentence. Both are tests, and the control takes just that condition away.

**2. The eleven shoulds.** 2, 4, 6, 8, 9, 10 and 11 done, 9 with figures; 1, 3, 5 and 7 stand in the limits in words that anybody can read.

**3. In one go, and who learns what.** The three statements that were said another way give the same rows: the links by the same four keys, the shape of a bill by its type (one that is missing counts as before), the lines of a credit by company, record and type, in the same order. Unused credits are given only for a pair that passed both papers, every credit and now every type that says what a credit was used on; asked by the program first (whole types, no own records only, no hidden customer, total or amount) and by the database again. Nothing of a company that is not in the read is looked up. A pair unread for one kind is unread whole, so the sentence is true. No figure, name, count or time tells of a company somebody may not see. Tested without the right to either credit and to their uses.

**4. Migration and the owner's list.** No new function, table or right; the seven arguments, REVOKE, GRANT and snapshot agree. The list says what is read more and what is asked for it: true. RULE ZERO holds: no page, list or button by hand, no type named. The 0.00 for goods on their way is gone, and the figures there were right.

**5. The record** is honest about time, what was not run and what is not cured. Not true yet: section 6, point 5, "until then it is named for the pair" (M2c). To add: shoulds 1 and 3 in the limits.
