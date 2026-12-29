# SETS-1 — One line that stands for a set: its parts leave the stock, and how many whole sets there are

Status: STOP (built; the last gates of the lane run)
CI tier: pull request
Branch `packet/SETS-1` from `packet/BATCH-286` de8fb8978, with `packet/PROVE-1` merged. Design read: ACCEPT with six conditions, all six kept; the ruling (orders whose priced lines take stock) is built.

**New grants: NONE. Migration: NONE. New setting: `sets` of `extendLifecycle.stock`, closed for the assistant and the staff (that part of the kind waits for its own review already).**

**RULE ZERO. Which blocks make this, and can a company build the same without us?** "Lines take stock" with one more answer, and "Lines can contain another list" as it is. Yes: on any record type with two line tables, also one made this morning. No page, button or record type is ours, and no code names one.

**Stock and money functions this touches: NONE.** No posting, cost or books function (SQL or TypeScript) is changed. The parts are ordinary stock lines; every engine works on them as before.

## What it is
A line of one table (the priced one) names a thing. Its parts stand on another lines table of the same record, the one that takes stock, and the platform writes them in the save of the priced line. Compiled as `lineStock.host.sets` = `lines` (the priced table), `thing` (its link), `quantity`, `of` (a part's link to its line), `each` (how many for one, as it was then), and, where chosen, `amount` and `currency` (what the line is sold for). Reader rung 284, provisional.
**A company sets up:** two line tables, a parts list, "Lines take stock" on the second, and on the page of that lines table "One line that stands for a set": which link and number, and which amount.
- A link to a list, or to an item. Goods kept in stock are one part, themselves; an item that is not kept, and that a list makes, is opened; what nothing makes has no parts. A set in a set: as deep as parts lists go, 200 parts for one line.
- **The ruling:** where the priced lines take stock too, plain goods leave from their own line and sets through their parts; both tables hold by the same moves. Two tables of a record may hold only as a line and its parts; for every other pair the old refusal stands.
- A later list changes no saved line. A part changed by hand, taken off or added stays so. The number of the line changes its parts; removed and brought back they go and come with it. **To take the new list, remove the line and add it again**; naming another thing on a saved line is not offered.
- **Take `sets` off:** the parts stay as plain lines, are held, taken and let go as such, and follow no line any more.
- Take and a move that holds name each line whose parts are not there; nothing is taken too short in silence. Take also says what is short, by name; the slip then leaves whole or not at all.
- **Locks:** the priced line (when it stands already), then its record in the strongest lock its parts need, then the stock keys of all parts in one sorted call. Take locks the record first, so it sees a line with all its parts or without them.
- **Whole sets** (`whole_sets`, a list source): for each list and place the free stock divided by what one needs, and what stops more; if only this set is sold. **What sold sets cost** (`set_costs`): each sold line, what it is sold for, what its parts cost less what came back, and the difference. The cost is the books' own answer (`line_cost_read`); it needs "Count the parts of each line for what it names".

## Done when
| Asked | Proved in |
|---|---|
| 5 and 10 leave once, two presses; 1 comes back; short by name; list held; removed and back; serial number; second company | `test/postgres/line-stock-sets.test.ts` |
| Worked out from the order; 150.00 then 145.00, books equal; margin 350.00 then 355.00; one bill line of 500.00; packing paper lists the parts; 10 wheels wanted in Buying | `line-stock-sets-books` |
| Turned on while orders stand; plain goods beside sets once; set in a set 15 for 5; 7 and 9 say 3; taken off; a second company's same item | `line-stock-sets-shelf` |
| Button from a quote, Fill lines, assistant; at once without deadlock; without the right nothing; no list named | `line-stock-sets-doors` |
| Chosen, refused in words, card, form, rounding, older runtime | `test/unit/line-stock-sets.test.ts` |
| The gap of PROVE-1 row 6 turned round | `prove-1-sold-set` |

