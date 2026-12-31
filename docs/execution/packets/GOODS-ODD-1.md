# GOODS-ODD-1: goods used that the list does not have, another cost for one work, refused goods

Status: BUILT
CI tier: pull request
Branch `packet/GOODS-ODD-1` from `packet/BATCH-296` b20d36da9c. Critical: stock, money, rights, one migration (0447, provisional; reader 324, suites 910 to 914).

## FOR THE OWNER
- **Two new rights, in no role and off for everybody.** "May use more than the list of stock says there is" (writes such a note and settles it) and "May say another cost of used goods, for one record only" (works only for who may see what goods cost). Each is a box on a role; nobody has it until you tick it.
- **Three new tables, only ever added to, read by no login.** `goods_beyond`: goods used that the list did not have. `goods_beyond_settled`: what became of them. `goods_work_costs`: what a used thing counts on one record, with the reason.
- **Fourteen new functions, all in 0447.** What a person may do here: `goods_odd_right`, `goods_odd_may`. Write a note: `goods_beyond_note`. Settle one: `goods_beyond_settle`. Say another cost: `goods_work_cost_say`. What a form did, for who sent it: `goods_odd_form_did`. The estimate: `goods_beyond_estimate`, `goods_beyond_cost` (told only to who may see costs). What is still open: `goods_beyond_left`, `goods_beyond_of_lines`, `goods_beyond_one`. The list with both figures: `goods_used_of`. Is the record there: `goods_odd_there`. The tables are only added to: `goods_odd_kept`.
- **Four changed functions;** beside the schema picture of the base each differs by the new lines alone. `staff_choice_grants`: the two rights. `staff_member_closed_part` and `staff_part_waits`: close the new parts. `require_record_archivable`: a record or item is not put away while goods used stand open.
- **No new setting. What stays closed:** `usedBeyond` and `workCost` (the rights and what they do) wait for your word in the real sign-in; `refused` (refused goods) waits for its own review; the three buttons wait as every engine's button does. Closed again, what is noted can still be settled. No company, seed or demo gets any of it.

## RULE ZERO: which blocks, and can a company build the same without us?
Yes, in Customize. (1) and (2) are one source of the shared catalogue ("Goods used on a record": a list, a report, a part of a page) and three entries of the step catalogue; a company puts buttons, list and part where it wants. (3) is ordinary design on the lines of any arrival at a price: four fields, two formulas, two rules. No code names a type or a trade.

## What it does
- **More than the list says.** 3 tubes on the list, 5 used: a slip for 3 is made and confirmed as always; 2 stand on the job at an estimated 4.00 each (the average there, else the last cost, else what a person who sees costs types, else "not known"). No movement, no entry, never below zero. The ordinary Take leaves out what is noted and says so. Settled as "came in after all" or "counted wrong", an ordinary slip takes them, only once the list has them, and the estimate ends when that slip is confirmed; discarded, it stands open again. "Not used" ends it at once.
- **Another cost for this work.** A lens of 80.00 counts 60.00 on one repair. Movement, stock value, entry stay. The part on the record's page and the list show both. What comes back takes its part along; empty means the books' cost again.
- **Refused goods.** People type how many arrived, how many are refused and not paid, how many are refused and borne by the good ones, and the price. 10 lamps at 9.00 with 1 borne: 9 at 10.00; with 1 not paid: 9 at 9.00. The cost of one is rounded up at 18 places, so the line always gives the very cent. Lots and numbers, the bill and the return to the supplier go by the good ones.

## The dangers
| Danger | What stops it |
|---|---|
| Two presses note it twice | The lock of the record that every slip takes, the form's key, and a second reading under the lock |
| It is taken again by the ordinary Take | Take asks what is noted, inside its own lock |
| An estimate ends though nothing moved | It is read from the movement of the slip, never from the slip |
| A cost is told to who may not see it | The database gives no amount, no reason and no word that there is another |
| Somebody writes over what was said meanwhile | What was read is compared behind the lock |

## Found on the way and cured
- Refused goods could be approved but not turned on in a business that has arrivals: a helper field that is worked out may not come to a table with rows (ADR-0094). It is gone; nothing of that guard was touched.
- A company whose lines already count "Arrived" gets "Arrived in all" beside it.
- `staff_part_waits` was first written from the text of its file and so opened again, inside a set, one bill for each customer (0444 had closed it in the database only). `closed-parts-in-sets` was red. It is changed in place now; the two pictures of the schema were compared function by function.
- Costs of goods had no form on the Customize page; only the assistant reached it. It is listed now, so that page has one more form ("What goods cost").
- `unsupported` moved from `patch.ts` to `apply/shared.ts`: a change kind that adds a field ran in a circle.

## Checked
- **PostgreSQL, on made-up types: 32 files green.** `refused-goods` (9 cases: bill, books, sevenths, half a cent, lots, both ways back), `goods-beyond` (11: both rights and the closed part, a race, a discarded slip, one with a number, put away, a second company), `goods-work-cost` (8: a part put back, a race behind the lock, who sees no cost), and the neighbours: takes, holds, sets, parts put back, merges, bill price, stock costs, cost plan, parts of a page, role boxes, sign-in kinds and sets, grants, migrations, trust-substrate.
- **By clicking, in Chromium:** `goods-odd-clicks` (5 used where the list has 3, the slip, the list, settled, another cost, both figures on the page of the job) and `refused-goods-clicks` (turned on in Customize in a business with an arrival typed before; that one came in as it was, 4 for 36.00).
- **Cents:** 4,000 odd quantities and prices, with exact half cents among them, against a slow plain sum: no cent apart.
- **13 controls,** each run red for its own reason and restored. 37 older ones that name a text stated anew here point at 0447; they were not run again, their text is the same.
- Both type projects, lint, prettier, `regen-shared --check`, `check-expected-red.sh`, general blocks, boundaries, document names, language coverage; about 150 unit files that name a source, a button, a role, a formula, stock, merging or a pair of parts.
- **How long:** Take 110 to 154 ms, before 147 to 186 (the same machine, busy). With 100,000 movements and 20,000 notes: Take the same, the page of a job 0.9 s (1.1 s with few), the list of the whole company 2.2 s (0.4 s with few).
- **Red, and just as red on the base:** `standing-authority` (two; `row_make_*`, `bank_account_holders`), `act-savepoints`, `expected-red-live-target` (`as-closed-sql`, `b296-closed-part-inside-a-set`, `xp1-every-pair`). **Red for this machine alone:** four of the matrix lock (a real Docker), `ci-checkout` (a shallow copy of the history).
- Not checked: no live model wrote a draft; the whole suites are the full run's. **Nobody else has read this piece yet:** stock, money, rights and a migration need that read before it is joined.

## Limits
- The cost plan, "Profit and loss" and finishing a job use the books' figures, not the estimate or the other cost. "Still owed", the pick list and "still to order" count noted goods as open until they are settled. A bill by what was taken bills only what a slip took.
- Refused goods are not said on lines bought in one unit and kept in another, nor on a line that is refused whole (it is not received). The order stays open for the refused ones. There is no report of refusals of its own; the fields can be reported like any other.
- "Settle" and "Another cost" stand on every row that still counts; the wrong one of the two says in words why not.
