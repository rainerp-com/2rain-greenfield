Verdict: ACCEPT
3d13254fcf5335f7e585e659933cee9710678f33

Second read of BILL-TWICE-1, by git only: nothing was run by me. Read: the cure `2d0b11df6..3d13254fcf` without its merges; of merge 8d24eac977 the schema picture and the lists. The record still says BUILDING and its nine new controls "NOT RUN on this commit": ACCEPT is for the program. It joins when those gates are green.

**For the owner.** The three faults of the first read are cured. A supplier's bill for goods that another bill has already is refused, and a line with money and no quantity as well. The one way past is a bill from before the books that the person cannot make void: it is named before the yes, and the history keeps it.

## Musts
None.

## The musts of the first read, in the program
- **M1 cured.** `allBeyond` refuses every own line of an arrival with 0 or less (an empty quantity reads as 0), and `sum` takes nothing off for a line below nothing. It is asked before the yes and again under the turns in `#issue`.
- **M2 cured.** `otherPriceSentence` compares the line's amount with quantity x cost, rounded once, and tells the amount. Another unit or currency is told without a difference.
- **M3 cured.** An older bill in no books that this person cannot make void is told and not counted. Bills in the books always count.

## What was asked
- **Billed twice?** No ordinary way found. Two people: one turn for each arrival line, and the second counts the first. A line twice: all own lines are added. A return: what is kept goes down; a credit counts by quantity, and first for the older bill, which is the strict side. A voided bill no longer counts. A made-up request: `olderBills` lets through only what 0512 calls outside the books, and outside a list the void is tried again before the write.
- **The right bill held up?** Not for good. A paid older bill is passed too: 0512 tries the void without looking at payments, so the answer is `voidBeforeBooks`. In a list, and in work that runs by itself, it stops and sends the person to the bill's own page. What acts without a reader stops on the warning.
- **What is learned of a bill one may not see?** In the refusal and before the yes: "another bill", its quantity, and that it is in no books; no number, and not that it is paid. The history is looser: should 1.
- **Companies apart.** Both functions of 0512 hold tenant, environment, company and a live membership of the asking person. `open_item_void_tried` ends in a raise on every path, so neither its void nor its approval can be committed, also where a caller catches the error.
- **RULE ZERO.** Kept: no type, page or trade is named; no new page, button or private wire.

## Shoulds (none holds the join)
1. **The history tells a number too easily.** `olderBillsWords` shows the older bill's number wherever the label is not "a record you cannot open". `readRecordLabels` also answers a person who may read names only, and for a type without title or code it answers without reading. Ask the number by that person's own read, as `namesOfBills` does and as the history does for `press.made`.
2. **Before older papers can be made void (ADOPT-2 or 4).** Who has no right to void goes past an older bill that a colleague could then make void. No such void is possible today. Then refuse, and say who can.
3. **Before the button of 0506 exists.** An older bill that was passed by can enter the books there without this rule, and then both stand in them. Nothing in the program calls it today; the record has it filed. It belongs on that packet's list of musts.
4. **More than 200 older bills in the way of one new bill.** The review hands over more than `OLDER_BILLS_MOST`, and the press then refuses the key as unknown, without words. Say it in the review: split the bill.
5. **A case on PostgreSQL for a paid older bill.** It is the commonest one and rests on reading alone.

## The owner's list, from the migration
0512 makes two functions, both for the login `north_star_runtime`; no table, no right, no login.
- `platform.open_item_outside_books`: which of these bills are in no books, and whether the person asking may make them void.
- `platform.open_item_void_tried`: tries that void and always takes it back.

The record names both, in plain sentences, and the schema picture has both.

## At the join
0512 is the last number here; another packet may hold it too. `btc-older-undeclared` and three lists in `test/architecture` name the file, so they move with it.
