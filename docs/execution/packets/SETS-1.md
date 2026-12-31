# SETS-1 — One line that stands for a set: its parts leave the stock, and how many whole sets there are

Status: CODE FINAL (again, after the code read; the seventh control was run last, red with all four of its tests)
CI tier: pull request
Branch `packet/SETS-1` from `packet/BATCH-286`, merged again at 5402467863 (its later cures are not in it), with `packet/PROVE-1` merged. Code read: REVISE at 31d6024801 (B1, S1 to S3, three small ones), all cured; not read again yet. Design read: ACCEPT with six conditions, all six kept; the ruling (orders whose priced lines take stock) is built.

**New grants: NONE. Migration: NONE.** New answer: `sets` of `extendLifecycle.stock`. That part of the kind is closed for a member of staff already and stays so, here and in SQL; the assistant may draft it, and the owner says yes.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Lines take stock" with one more answer, and "Lines can contain another list" as it is. Yes: on any record type with two line tables, also one made this morning. No page, button or record type is ours, and no code names one.

**Stock and money functions this touches: NONE.** No posting, cost or books function (SQL or TypeScript) is changed. The parts are ordinary stock lines; every engine works on them as before.

## What it is
A line of one table (the priced one) names a thing. Its parts stand on another lines table of the same record, the one that takes stock, and the platform writes them in the save of the priced line. Compiled as `lineStock.host.sets` = `lines` (the priced table), `thing` (its link), `quantity`, `of` (a part's link to its line), `each` (how many for one, as it was then), and, where chosen, `amount` and `currency` (what the line is sold for). Reader rung 284, provisional.
**A company sets up:** two line tables, a parts list, "Lines take stock" on the second, and on the page of that lines table "One line that stands for a set": which link and number, and which amount.
- A link to a list, or to an item. Goods kept in stock are one part, themselves; an item that is not kept, and that a list makes, is opened; what nothing makes has no parts. A set in a set: as deep as parts lists go, 200 parts for one line.
- **The ruling:** where the priced lines take stock too, plain goods leave from their own line and sets through their parts; both tables hold by the same moves. Two tables of a record may hold only as a line and its parts; for every other pair the old refusal stands.
- **One answer for a saved line (B1 of the code read):** while a line has live parts it is no stock line of its own, whatever its item says by then; while goods of the line itself are held or out, no parts are written, by a save or by hand. The first half is one piece of SQL, `linePartsSql` (`line-stock-guard.ts`), asked by hold, Take, what is owed, the page, what is needed (Buying, the plan for made parts) and the bill by what was taken; the second is `ownGoods` (`set-parts.ts`). It reads the stored link of the parts, so it still holds after `sets` is taken off.
- Saved again as it is with goods of its own out, a line is refused with the number that is out and what to do: put them back and save it again, or lower it to what is out and add a line for the rest. Another change is saved without parts, and Take and the hold say the same.
- A later list changes no saved line. A part changed by hand, taken off or added stays so. The number of the line changes its parts; removed and brought back they go and come with it. **To take the new list, remove the line and add it again**; naming another thing on a saved line is not offered.
- **Take `sets` off:** the parts stay as plain lines, are held, taken and let go as such, and follow no line any more.
- Take and a move that holds name each line whose parts are not there; nothing is taken too short in silence. Both say as well: a list with nothing on it, a set no parts are written for beside lines added by hand, and goods of the line itself. A set chosen on a saved line counts as a new line. Take also says what is short, by name; the slip then leaves whole or not at all.
- **Locks:** the priced line (when it stands already), then its record in the strongest lock its parts need, then the stock keys of all parts in one sorted call. Take locks the record first, so it sees a line with all its parts or without them.
- **Whole sets** (`whole_sets`, a list source): for each list and place the free stock divided by what one needs, and what stops more; if only this set is sold. **What sold sets cost** (`set_costs`): each sold line, what it is sold for, what its parts cost less what came back, and the difference. The cost is the books' own answer (`line_cost_read`); it needs "Count the parts of each line for what it names".

## Done when
| Asked | Proved in |
|---|---|
| 5 and 10 leave once, two presses; 1 comes back; short by name; list held; removed and back; serial number; second company | `test/postgres/line-stock-sets.test.ts` |
| Worked out from the order; 150.00 then 145.00, books equal; margin 350.00 then 355.00; one bill line of 500.00; packing paper lists the parts; 10 wheels wanted in Buying | `line-stock-sets-books` |
| Turned on while orders stand; plain goods beside sets once; set in a set 15 for 5; 7 and 9 say 3; taken off; a second company's same item | `line-stock-sets-shelf` |
| Sets first, stock on the priced lines later: 3 for 3; 5 carts kept in stock later: 15 wheels and no cart; the way back with 3 of 5 out; Buying once; a kept item in a list is one part; too many list lines | `line-stock-sets-later` |
| Button from a quote, Fill lines, assistant; at once without deadlock; without the right nothing; no list named | `line-stock-sets-doors` |
| Chosen, refused in words, card, form, rounding, older runtime | `test/unit/line-stock-sets.test.ts` |
| The gap of PROVE-1 row 6 turned round | `prove-1-sold-set` |

## Rights and companies
The parts are written with the right that adds, changes or removes a stock line, asked in the record's company; without it the priced line is not saved either. A sentence names a parts list only to who may read lists. Lists, items and lines are read in the record's company. Costs and what a line is sold for are shown to who may read them there.

## Controls that were run red (`test/evidence/SETS-1.expected-red.json`)
Take without parts; a hold without parts; goods from the shelf among the parts; the right on the parts; the list of another company; goods of the line beside its parts; parts beside goods of the line that are out.

## Limits
- "Free" takes off what is held, not what is booked on a calendar: the same figure "What is free" gives.
- A record with plain goods and sets is taken with two presses, one slip for each table.
- An item that is changed from "not kept" to "kept in stock" later: saved lines keep their parts, and only those leave. To sell the built goods on such a line, remove it and add it again.
- **Billing "by what was taken" never bills a set:** that button bills what left from the line itself, and names a set each time as not coming from stock. Such a company bills whole lines.
- With `sets` taken off, a line somebody links by hand as "Part of" a priced line still stands for it: the goods of that priced line then do not leave.
- The hold tells its notes to the person who presses the move, not where another record's action moves it.
- "Count the parts of each line for what it names" holds one link: a record whose parts already count for a section cannot count them for sets as well.
- `set_costs` reads at most 2,000 records with sets, `whole_sets` 1,000 lists; beyond that it says there are too many.
- A part whose lines table needs another field filled in than a text cannot be written; Customize says so. A lines table made as "linked document" makes its money columns required.
- Moving a priced line with its parts to another record is refused.
- A part followed by lot or serial number: Take asks for it; a move that holds refuses it by name, as for any goods.
- **Doors the read asked a test of, and that cannot bring such a line** (read in the code, no test): an import refuses lines of another record (`file-import.ts`, `refusalIn`); a record template writes values and no links (`record-template-content.ts`, `cells`); a workflow that acts by itself links only to the record that started it (`workflow-gateway.ts`). A template's lines and a Raise share one writer, which is proved by Raise.

## Gates, on this machine
At the first CODE FINAL (31d6024801): the four files of then and `prove-1-sold-set`, 28 neighbour files, 184 unit files, compiler.
After the code read, on the cured files: `line-stock-sets`, `-shelf`, `-later` (red before the cure: 3 leave for 3, the way back, needed once), `-doors`, `-books` and `prove-1-sold-set`; neighbours `line-stock-hold`, `bill-taken`, `made-plan`, `item-flow`, `direct-delivery-doors`, `lines-follow-item`, `waiting-stock`; 84 unit and CI tests (sets, holds, Customize of line stock, taken billing, figures, `ci-tiers`); both type checks; eslint; `regen-shared --check`; `check-expected-red.sh`; the seven controls run red and restored. The three small ones: the cost and the margin of a set say "so far", a part is named only to who may read those lines, an empty list is told by Take and by the hold.

## Not checked
The whole unit suite, integration, and the browser tests: the pull request runs them. Speed with thousands of priced lines on one record. The Customize form was tested as HTML, not clicked in a browser. One case of `repository-hygiene` and eight of `dependency-boundaries` need Docker, and `performance-budget` a machine that is idle; this one has neither.

## Test it yourself
1. Customize: a type "Order" with lines "Sold" (a link to a parts list, "How many", "Price") and lines "Goods" (a link to Item, "Quantity"), and a link to a place.
2. "Lines take stock" on Goods; then on the same page "One line that stands for a set": Sold, by its parts list, as many as How many says, sold for Price.
3. A parts list "Cart": 1 frame, 2 wheels. An order with one Sold line: Cart, 5, 100.00. Goods shows 5 frames and 10 wheels.
4. Take, read the slip, confirm; press Take again: nothing is left. Put 1 wheel back.
5. A list over "Whole sets that can be put together now", and one over "What sold sets cost".
