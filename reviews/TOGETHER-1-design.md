Verdict: REVISE
405d10fbb5c76fa3c6d135554f03b83387ea7ee1

Read with git only (design, brief, BOOKS-PLAN with "Wider", 0380, 0383, 0385, 0387, 0164, 0248, the engine and report blocks). Nothing was run. The design is the right one: a source, the company's own list, a wider button. Slice 1 may be built now with musts 1 to 4; slice 2 only with must 5.

**RULE ZERO: held.** The report block over a source, an own record type, and the billing button widened for every record with lines. No page, no type known by name.

## The plan's figures, worked through
A buys for 600.00, sells to B for 1,000.00.

| Case | Right | The design gives |
|---|---|---|
| all on B's shelf | sales 0.00, cost 0.00, stock 600.00 | the same |
| all sold for 1,300.00 | sales 1,300.00, cost 600.00 | the same |
| half sold for 650.00 | sales 650.00, cost 300.00, stock 300.00 | the same |
| B also bought the same item elsewhere | A's part leaves in the share of the average | the same |
| A bought from an outsider | 600.00 is the true cost | the same |
| B sells all of it back to A for 1,000.00 | sales 0.00, cost 0.00, stock 600.00 | **cost 400.00 too low, stock 1,000.00** (must 5) |
| A had it from own company C, which paid 500.00 | sales 0.00, cost 0.00, stock 500.00 | **cost 100.00 too low, stock 600.00** (must 5) |

## Musts

1. **Whether a hidden company "is in it" cannot be known without looking over the wall (section 3).** A company is in it when its list holds a row. For a company this person may not read, the engine would have to read that list to decide whether to say "Not everything is shown to you".
   **Cure:** the list of a company is read only after the person passed there. The sentence goes by the rights alone: it stands whenever the tenant has a live company in which this person lacks one of the rights, in the list or not, in the words that are there (`NOT_ALL_COUNTED`: "Something else can count here too: you may not see all …"). Whoever sees only their own rows of the list, or not all its fields, counts as lacking it. Test: the same person, with and without rows in the third company: the same page to the letter.

2. **Slice 1 shows sales between the companies twice and does not say so.** 0380 takes out only steps made by "Post intercompany step". Income and cost of an invoice and its bill (0385), and A's gain in B's stock, stay in until slice 2. Section 4 does not name it. With the plan's figures slice 1 reads sales 1,000.00 and stock 1,000.00 as if that were the whole truth.
   **Cure:** a row of the third source and a sentence under the statement, per pair and period: "North billed South 1,000.00 in this time. This income, its cost and any gain still in the goods are not taken out." With the amount from the linked papers; "could not be read" where they may not be read. Goes away in slice 2 for what is then taken out.

3. **What is not taken out can be filtered away.** The report block has a filter of its own (`keep`). A company that keeps only "own books", or one statement line, loses the difference rows; then nothing says why the balance sheet does not end at 0.00.
   **Cure:** the engine gives these sentences itself with every read (`said`, as the books source does), with number and amount, whatever the filter, the sorting or the chosen figures; also on a card, in a file and to the assistant. The same for an account without a line and for a company that is not in it. Test: a report whose filter drops the difference still says 12.50.

4. **Two promises of slice 1 do not hold with what is there.**
   - *"An invoice without a bill there":* `intercompany_bill_between` knows only linked papers. Who is an own company is told by `intercompany_parties_read`, and only to a person who may set up the books. So a plain reader would see nothing, and nobody would know. **Cure:** slice 1 says one standing sentence, "Invoices to each other from which no bill was made are not known here"; the row itself comes with the one function of slice 2. A linked bill that is a draft can be told now. Say "no linked bill", never "no bill": one typed by hand is not found.
   - *One bill over several companies makes both sides once:* 0385 refuses as soon as either company has a tax registration. Then the button makes the invoices, a person issues them, and the second half is refused: income in A, no cost in B. **Cure:** where a customer is named as an own company, the press asks the answer that is there for exactly this (`intercompany_bill_facts`, on the draft, in the same transaction) and refuses the whole press in 0385's words before anything is kept. Where the person may not make the bill there, it says beside the yes who must. No change to what is refused about tax.

5. **Slice 2: the gain must travel with the goods; "each movement out takes its share into the cost" is right only for a sale.** Three cases go wrong, two of them listed as exact or as "named":
   - *Return.* "A mirror of the same documents turns each part back" holds for a void (both papers void, both stock documents reversed), not for a sale back (table above). A supplier return (0248) leaves at the cents of its own arrival, not at the average, so it takes the gain of that arrival line, not a share.
   - *Goods from a third own company.* A's movement to B would release C's 100.00 as if it were earned.
   - *Made into something else.* Taking out 1,000.00 and 600.00 and leaving 400.00 in the stock no longer balances.

   **Cure, as one rule to write into the design:** (a) every movement of the item carries its part of the gain. Only a movement whose other side is a cost lowers that cost. One that goes to an own company takes the part along: A's cost of 600.00 with C's 100.00 in it counts as 500.00, and B's goods hold 500.00 of gain. (b) A return that is tied on both sides (credit and goods, to the line of the invoice and of the bill) takes back exactly its own line. A return that is not tied: the returned quantity of the sale is not taken out on either side, because the two halves already cancel in the sum, and it is named. (c) What cannot follow the goods, such as goods made into something else, has one line of its own in the result: "Gain between own companies that could not be taken out: 400.00". Sales are 0.00 all the same, the stock says it is 400.00 too high, and the balance sheet ends at 0.00. (d) **Earlier periods:** the stock is lowered by the gain still in it on the last day, whenever it was sold. The cost of a period changes only by what left in it. What came before stands in equity as a line of its own ("Gain between own companies still in the goods"). Test: sold in October, sold on in November; October 0.00 and 600.00, November sales 1,300.00 and cost 600.00, both balance sheets at 0.00. (e) Sent by A and not yet arrived at B, or arrived and not billed: nothing is taken out by halves; it is named until both are booked. (f) A reader who may not read C gets C's part neither taken out nor told: only the sentence of must 1. The words "sold on to a third own company" would tell it.

## Answers to what the design asks or leaves open (to pass on)

1. **The new reading function of slice 2:** right, and one is enough. It asks in EACH company the gate of 0380, and for each pair the right to both papers (`intercompany_pair_may`); without it the pair reads "could not be read". It also gives the invoices to an own company without a linked bill (must 4). It answers amounts per paper and item, never a movement list. On the owner's list before it lands.
2. **Slice 1 with no new function, right or migration:** yes. 0380 is granted to the runtime login and not to the reading role of the report, so the figures come from the engine's own step before the snapshot (`prepare`); the entries come through 0387, asked once for each company. No grant is added for convenience.
3. **Which list is used:** chosen on the report, no default: yes. Two things in the shared code stand against it: a choice needs two options or more, or the source is left out as faulty (`engine-sources.ts`, `sourceProblem`), and an option's ID has at most 32 characters (`source-report.ts`). Allow one option; make the ID short and stable. Without any suitable list the source is not offered and is no fault.
4. **Who is in it:** whoever has a row, among those this person may read. Taking out the last row takes the company out, and it is named to whoever may read it: yes.
5. **The bill over several companies, customer from the line:** yes, one transaction, a draft for each customer, nothing posted. A line billed in part whose customer is changed afterwards: refused in words until the first invoice is void. The design says the rest stays with the same customer but names no check that holds it; add one. The last share of a line takes the last cents.
6. **Income from passing on a cost, or a lower cost?** Income in the company's own books, as built; taken out of both in the combined statement, so its result is the same either way. How the single company shows it is the accountant's answer; it holds nothing up.
7. **Two currencies:** refused before any figure, yes. `currencyDifference()` stays the one place and gives nothing until CURRENCY-1.
8. **Tax between own companies:** stays refused. Not reopened.
9. **Minority shares, ownership in percent, entries only for the combined statement:** left out, yes; say it on the source ("every company counts whole").

## Shoulds

1. **Speed.** The engine's record: with 50,000 entries a company, 3 companies were refused every time and 2 often. A comparison doubles it, and the papers are read for each pair in both directions. Measure 3 companies with 10,000 entries and a comparison before CODE FINAL. If it is refused, read each company as a step of its own, all in one snapshot, instead of raising a limit.
2. "Earnings not yet closed" has no account number. Give it a fixed line of its own; it must not read as an account without a line.
3. Say through when each company's books are closed (`closedThrough`), as 0380's record asks.
4. Without a filter the first source holds both statements at once. The ready reports each set theirs; a report of the company's own that sets none should say so.
5. Controls to add: the hidden company's list not read · the difference told in spite of the filter · tax refused before the first draft · gain carried on a sale back · gain of an earlier period.

## For the owner's list
Slice 1: nothing new. Slice 2: one function that only reads, for the existing runtime login, asking the person's right in each company and to both papers.
