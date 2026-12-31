Verdict: REVISE
Commit: 8bb0aa1cd815bf941c8463ae65ff7f83d6687bbf (`packet/KIND-1`, the difference from 3a890a2e19)

**For the owner.** The check now says beforehand what it left out: I found no silent case any more. But the page of "Fill lines" now refuses lines that it added before.

- **An example.** A weaver's price is the cost of a line plus 25 percent. The pattern gives no cost, so the program takes 4.00 from the reed: price 5.00. That worked. Now the page says "Nothing in “Cost”. Nothing was added", and there is no way past it.
- No amount goes wrong. The cure is two small places in one file.

## MUST: the page refuses what the write can do (`line-fill-action.ts`, `startsOf`)

The write fills the values of a line one after another; the page takes one that is still empty as empty for good. The record's "Nothing that worked is refused" is not so. RAN, each with the page of 3a890a2e19 and with this one:

| Design                                                                                                     | Page before, then yes       | Page now | The write alone, now |
| ---------------------------------------------------------------------------------------------------------- | --------------------------- | -------- | -------------------- |
| 1: the cost is copied empty and starts from the reed; the price is that cost plus 25 %                     | 1 line added, 4.00 and 5.00 | refused  | goes                 |
| 4: a bin is remembered by the sort of the line, and the sort starts from the jam; the jam has no usual bin | 1 line added                | refused  | goes                 |

The check itself says "nothing found" for design 1. **Cure:** an empty value of the line that starts by itself is "not known" (`undefined`), in `at()` where `relationId === undefined`, and in the loop over `remembers.same` where `via` is not there. RAN with `KIND-1-2-designs/cure.diff`: both say "is looked up when the lines are added" and go; where nothing is found, the write still refuses. Make 1 and 4 its tests, and correct that sentence of the record.

## 1. The blocking cause: gone, as a class

RAN; designs and expectations pushed first (`5f79996f1`). The check said what I expected of all eight.

- **Filled line:** right, nothing found; wrong (the reed may have no cost), "not known" with "Price", and refused. **Button** (a must link, two links further on): right, nothing found, goes; wrong, a fault at the shelf of the order, refused when both are empty, and goes with either. **Changed link:** a house without a rent, nothing found, the link changes and the rent stays; a seller with two equal prices, "not known" with "Price", refused in words and nothing changed. The 7 ways that the check gives for these: none refused.

## 2. The table of ways without a form

READ, five by SHA-256 of commit and row (filled number or link, program of the company, price from a table, workflow, step) and all four READ rows: right, in the program and in the statement. The changed link I also pressed. `rowRules` has no line of its own but is "not known" (RAN).

## 3. The product file, apart from the must

- **Rights:** RAN, a role that may not see the price of a tile: the page says only "is looked up", not which tile has none. The write behind it said "Nothing in “Price of Tile”" before this cure too.
- **Two people:** RAN, the price emptied between page and yes: refused by name, nothing added. The refusal behind the lock is untouched (READ, and RAN above). **Every type alike:** READ, no type or field by name; RAN on made-up ones. RULE ZERO: no breach.
- **A hundred lines** of a hundred tiles, RAN twice each: 2.6 s for the page, 1.4 to 1.7 s before; without prices one sentence, five names "and 95 more".

## Shoulds

- Read the records together, not one after another: about a second more for a hundred lines.
- READ: a value that is too large in a further place, or a fallback amount in another currency, passes the page in silence and is refused after the yes; let it say "is looked up".
- The table has no row for the clock that makes a record. It is "not known" (`operations.timeClock`), so not silent; add the row.

NOT CHECKED: the lane's own files and count (not run again), price lists on a filled line, an archived source on the page, `packet/SETUP-CHECK-1`.
