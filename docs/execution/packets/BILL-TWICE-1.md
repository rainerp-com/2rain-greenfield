# BILL-TWICE-1: one delivery is billed once, also where the stock is outside the books

Status: CODE FINAL on the branch. Joined in BATCH-309 with migration 0517.
CI tier: pull request
**For the owner.** A supplier's bill can no longer be issued for goods that another bill has already. This now holds in every company; until now only a company with its stock in the books was protected.
Example: 10 pieces came in at 5.00 and bill OB-1 of 50.00 was issued. Somebody drafts a second bill of the same 10. Before the yes the program says: “nothing of it is left to bill: 10 EA came in; OB-1 for 10 EA has it already. If that bill is wrong, make it void first. If not, take the line off this bill.” Nothing is booked.
Another price is no fault: it is told before the yes, with both figures. Bills that stand twice today stay as they are, and the page of the delivery names them.
One kind of bill does not stop the right one: an older bill that is in no books and cannot be made void. It is named before the yes, and the history of the new bill keeps that the person went on.
**What people who work today notice:** a second bill, a line twice, or more than came is refused at Issue; a bill cannot be issued before its goods are received; a bill at another price has one more sentence. No new right or table; migration 0517 adds three questions for the existing pages login. The last one counts stock by company, delivery line type and ID.

Branch `packet/BILL-TWICE-1` from b058cad449 (`packet/BATCH-304`). Critical: money. Invented names and amounts only.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? It is a check of an engine and brings no page or button. The notice on the delivery is a source in the shared catalogue (`engine-sources.ts`), which every block can place, move and take off. No type is named.

## The fault, run on b058cad449, stock outside the books
Two bills of one delivery, a draft made before the first was issued, a third at three times the price, one bill with the line twice, 10 billed where 4 of 10 had gone back, and two people at one moment: **all went through.** The review said a total only. Inside the books the same were refused, but only as `stockLineExpense`, which speaks of an account.
What warned already (read, not pressed): the page of a draft tells what other issued bills have of the line, to who may read them; "the same paper is never taken twice" only where a company chose it; a limit "because of a line" (BILL-CONTROL-1) only where a company set it. The first never stops an Issue; the other two only where a company set them.

## The rule in five lines
1. For each arrival line a bill names: what all issued bills that stand say of it, of every type of bill, this one included, less what the supplier credited by quantity for goods sent back, is at most what came in less what went back.
2. The bills' own lines and the movements of stock are the only truth. Nothing new is stored, so older bills count too.
3. It is asked before the yes, and again in the transaction that issues, under the bill's lock, the turn of the number series and one turn for each arrival line.
4. Beyond it the Issue is refused: which bills have it, how much, what came and went back, what is left, and what to do.
5. The line is found by what the design declares of the bill's lines (`stockLines`: the link to what arrived, and the quantity), in both worlds alike.

## Decisions
- **Another unit** is never converted. One bill alone may use its own unit, as today; a second line of that arrival line is refused until all are in the unit of the arrival.
- **An ordinary credit note** says no goods, so it frees nothing: it could be for something else. The way on is to take it off the bill, make both void and write the bill again. A credit for goods sent back counts by its quantity.
- **The supplier bills more than came.** Today a person issues the bill for what came; goods still to come are billed with their own delivery. The refusal says so. No way around was built.
- **The price.** Inside the books, where a company chose that a bill may say another price, the review tells both prices and books the difference; without that choice such a bill is refused. Outside, the same sentence is told and nothing is booked. The figures are the price the goods came in at and the billed one, as inside; the ordered price stands on the page of the draft, as before. Who may not see a price reads that it was not compared.
- A bill whose goods are not received yet is refused in both worlds; before, only inside.
- Where refused goods are borne by the good ones, nine stay: the bill says 9 at the higher price, as inside the books today.
- Bringing in an old open bill (carry-in) asks the same rule. The number series is taken before the arrival lines, as a list takes it.

## Roads pressed
By hand; a button of the arrival; one press that makes order, arrival and bill and issues it; a yes given before the other bill, by the doors of pages, API, assistant, workflow and system. A file cannot issue at all ("unavailable for import"); what it drafts meets the rule at Issue. A bill read from a paper is a draft like these. **Not pressed separately:** a program of a company's own, ticked rows and a repeating plan; read in the code, all end in the same `#issue`.

## The cure after the first read (`reviews/BILL-TWICE-1.md` on `claude/review-BILL-TWICE-1`: REVISE)
- **M1.** A line that names an arrival and says no quantity above 0 is refused, and one below nothing takes nothing off other bills.
- **M2.** The difference in price is told from the amount of the line, not from the typed price. Lines of a type without a price are told from their amount too.
- **M3.** An older bill in no books that this person cannot make void is told and not counted. Whether it can be made void is asked of the void itself, so the answer stays right once such bills can enter the books. Inside a list, and for work that runs by itself, nobody can be asked: there it stops the new bill, and the refusal says to issue it from its own page.
- A paid bill in the way: the payment or credit comes off first. A bill before its goods: enter the payment alone and use it on the bill later.
- 0517, both for `north_star_runtime`, both of the asking person's company alone: `platform.open_item_outside_books` (which of these bills are in no books, and whether this person holds the right to make them void) and `platform.open_item_void_tried` (tries the void and always raises, so nothing of it can stand).
- Two unit tests changed: a quantity of 0 was expected to pass, and the price case gave no amount.
- The places of the lines are counted once and the turns are taken in one statement: Issue of 500 lines 0.71 to 0.19 s, the page before the yes 1.84 to 1.38 s (measured by the lane before this one).

## A read of the cure at 1ab2d77332, by git and the two functions of 0517: REVISE, one must, put right here
- **Must.** A bill kept as `undeclared` (issued while its type had no rule to book it) was not known as one in no books, so the right bill had no way on. 0517 knows it now.
- It found no ordinary road on which goods are still billed twice. It ran the two functions of 0517 and read the rest; it ran no TypeScript.

## Controls, all eleven run red for the reason they name and restored
`BILL-TWICE-1.expected-red.json`: `bt-other-bills-count`, `bt-one-turn-each`. `BILL-TWICE-CURE.expected-red.json`: `btc-no-quantity`, `btc-below-nothing`, `btc-price-from-amount`, `btc-credit-counts`, `btc-old-bill-asked`, `btc-older-outside-alone`, `btc-older-told`, `btc-older-undeclared`, `btc-older-asked-again`.
Both `bt-` ones, `btc-credit-counts`, `-old-bill-asked` and `-older-outside-alone` ran at 8d24eac977, the others at 3d13254fcf, `btc-older-told` once more with the case of a paid bill. Between the two the program changed only in the words of a refusal.

## The reads
The two above said REVISE. The last one, of the whole cure, at 3d13254fcf: **ACCEPT, no must** (`reviews/BILL-TWICE-1-2.md` on `claude/review-BILL-TWICE-1-2`).
**Final read.** ACCEPT at cf93d82f63 after the two refusal sentences, the Back link and the paid-bill case. The join must preserve the price warning when a program asks to issue a bill.

## Checked on the cure (4 cores, PostgreSQL 16, Node 22.22.2; on BATCH-307)
- `pnpm build`, both type checks, `check-expected-red.sh`, `regen-shared --check`, the naming check: green; eslint and prettier on every changed file. The commit they passed on is named at the end.
- The gates found a refusal of 673 characters, of which nothing would be shown (600 is the most). It is shorter now, and tried at every length. They also found five lists in `test/architecture` that did not know 0517, and that the page of this refusal had no way back.
- PostgreSQL here: the four of `bill-twice` and 36 more files on supplier bills, credits, returns, old bills and tax: green. On GitHub, run 53099520457 at 3d13254fcf: 20 jobs green, one red: `owner-clicks-part-purchase` expected the old words for a second bill; that text and the name of the link back changed, and it is green here.
- `proof2-repair-stock` is red in this sandbox, also on BATCH-307 itself at 4d2119149a; the desk has it green on GitHub (run 52992799491, of batch 303).
- `test/architecture` whole: green but seven cases this sandbox cannot run: five want a real Docker (`repository-hygiene` 1, `dependency-boundaries` 4), two of `ci-checkout` the whole history of git.
- Four older files were put right by the first lane for the same reason; it also ran 54 files at 2d0b11df67.

## At the join

- An older bill is identified by its type and number in storage. It cannot excuse an issued bill of another type with the same ID. A trial to make it void refuses an ID shared by two companies and always rolls back.
- `stock_line_out(uuid,text,uuid[])` counts only that delivery line type. The earlier two-argument function remains for existing callers. The history needs permission to see the earlier number and quantity.
- A different price requires a person to read it even where the stock is outside the books. The confirmation and history use the same warning path as the other checks.

## Filed
- A type of bill that a company took off, or whose link to arrivals was replaced, is no longer known to the rule, so its old bills do not count.
- A bill line linked to an arrival by an ordinary link, without `stockLines`, says nothing about billing it and is not compared.
- `goods taken in again` is refused for a company without stock in its books (known, READ-SAY-1); those goods come in on one more arrival.
- The unit of a bill's line is found by its field name (`_unit`), as the kernel finds it (0181, 0407). A type that names it otherwise is compared by number alone.
- Inside a list an input that names older bills is not asked again whether they can be made void. No such bill can be today; to close with ADOPT-2 or ADOPT-4. 0506 does not ask this rule when an older bill enters the books.
- From the last read, none holds the join. (1) The history shows an older bill's number also to somebody who may read only names of bills. (2) Before ADOPT-2 or ADOPT-4: who may not void goes past an older bill that a colleague then could. (3) More than 200 older bills in the way: refused without words.
