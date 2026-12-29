YOUR ID: REPORT-TWO-1
ONE REPORT FROM TWO LISTS SIDE BY SIDE: OURS AND THEIRS, PLANNED AND DONE, SOLD AND COST, WITH THE DIFFERENCE AND THE PERCENT. DESIGN FIRST, one read (rights: a figure over what one may not see).

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole. BASE: packet/<YOUR ID> from origin/packet/BATCH-286 at 95b47e2644 (cured, in its full run), then merge origin/packet/MADE-COST-1 at f8624e8a5 (accepted: real costs on what is made). Migration 0486 if any.

THE NEEDS, three of them, one block: (a) our stock against the count an outside warehouse sends as a file, by thing and place; (b) margin by product, by customer, by channel: what was sold less what it cost, from the books, with product and customer on the lines; (c) hours planned against hours clocked by job. The example is never the limit.
LOOK FIRST: the reports, lists over an engine (SOURCES-MORE-1), comparisons of periods, calculated columns, the drill to the records, the export. Widen them.
BUILD:
1. A report with a second source: any list or engine source the person may read, joined on one to three columns the company picks (thing, place, month, a link, a partner's code). A row that is only on one side is shown, with "not there" and never as 0 unless the company says that missing is nothing.
2. Columns from both sides, the difference, the percent of either side (nothing to divide by: empty, with the reason), totals that are worked out from the totals and not from the rows; "only what differs", by more than an amount or a percent.
3. Units and currencies: two units or currencies in one column are not subtracted; said in words, or turned by the unit of the thing where that is known.
4. (b): sold and cost come from the posted books, one line for each product and customer where the posting knows them; what it does not know stands in a row "without a product", never left out, so the total equals the result of that month. Say in the design what the posting knows today and what is missing.
5. A press on a figure opens the rows behind it, of that side. It can be charted, filtered, scheduled to be shown, exported, as any report.
RIGHTS: each side is read as the person reads it; where they may not see all of a side, the report says so and gives no difference that would be wrong; costs only for who may see costs.
DONE WHEN, on made-up types: the three needs by hand in Customize and once through the assistant; amounts by hand to the cent, (b) equal to the month's result; a second company has none.
CONTROLS: a side read without its right; a missing row as 0; the total of percents.
SPEED: 50,000 rows a side under two seconds, or say what it takes.
Push DESIGN READY REPORT-TWO-1, later CODE FINAL REPORT-TWO-1.


## THE DESIGN IS READ at 067eebaaf7, 29 December: the shape is right, eight musts (claude/review-REPORT-TWO-1-design). THE EIGHT RULINGS AND THE THREE ANSWERS HOLD as they stand there. Build, no second read of the design
In one line each: (1) a mark asks the read that its kind names, so shared lists work, tested with a shared list and one of a single company. (2) 0405 writes REVOKE from PUBLIC and the one GRANT; a test reads the rights after. (3) name and code of a mark as `fieldIds`. (4) somebody kept to their own records sees a part: no difference; on both sides, known before anything is read. (5) two records of one name never become one row; the form recommends the code. (6) meet by name, by code or by ID, the place too; empty meets empty only by ID or by the company's tick. (7) the page says how much stands under "Without a product" for each side. (8) a source that reaches back only so far gets its first day in every report, and the page says from which day it counts.
FROM THE ORCHESTRATOR
a. Must 8 is a fault on main: today a report over "Clocked time" is offered and then stops. Cure it in a commit of its own with its test, first of all, so that it can be taken by itself.
b. Outside the order, seen by the reader: the party and job columns of "Posted lines of the books" do not ask whether the NAME is kept from the person. Check it by a test on a made-up role that may read the statements and the list but not the name field. If a name comes out: cure it, again in a commit of its own, and say so at the top of the record. A cure may only make it narrower.
c. (b), margin by product, for the built-in shipment: packet BUILT-IN-OUT-1 takes the built-in orders out, and a company's own lines carry the mark. Write "(b) done for a company's own lines"; look again after that packet is in, and build nothing for the built-in one.
d. Showing a report at set times is not yours; it is entered as open.
