# DEMAND-1 — What is likely to come, beside what is ordered: expected need in the one buying plan

Status: CODE FINAL (all three slices; the cures of both reads are in)
CI tier: pull request
Branch `packet/DEMAND-1` from `packet/BATCH-286` 95b47e2644, with `packet/BUY-ENOUGH-1` 0195f3f0f2; BATCH-286 merged again at 59997560e, BUILT (tests and its record only). Critical by content: quantities on orders.
**GRANTS: none. No migration (0480 stays free), no new right or role.** Closed: the new kind of change `declareExpectedNeed` stands on "waits for a review of its own". Three new acts over ticked rows: `keepExpected`, `takeSpare`, `takeOver`. Page readers 293 and 294 and suites 859 to 864, provisional.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? A record type of its own for the numbers, any list of its own as the past, one change that says which field is which, two lists over an engine's source, a button over ticked rows, and "What to order" and "Plan for made parts" as they are. Yes. Proof on types no code names: "Kiln outlook", "Kiln firings", "Kiln dreams".
**Why a new kind**: the choices belong to the numbers' own type and work for things that are no items; "Orders from the buying list" would lose them when it is named again.
**Done when**: `test/postgres/expected-need.test.ts`: 25 there, 10 in week 2, 10 expected a week, 14 ordered for week 2, three weeks to arrive: 9 short, order now, 7 rods for them.
**The design was read at 94f2636db3; its seven rulings are built word for word.** Slice 1 was read at 2c0bd9cc75 (REVISE, `claude/review-DEMAND-1-slice-1`); its cures:
- M1: where the design expects numbers every item goes by its own day, also a part without a number: 37 rods, not 7, through both lists.
- M2: an old job uses up only the week it was written in, a draft like an open one: 70, not 40; written this week 40, before and after it is opened.
- M3: at most 120,000 rows by week, refused before they are made; opened from one thing it reads that thing alone; the long "Why" stands once for each thing.
- Second read, at 80b5274f7f (`claude/review-DEMAND-1-code-2`). R1: "What if" tells no cost where the price a supplier asks, or a field it is found by, is hidden, nor the last price in its place without a word: without the right to the price list it told 60.00 for 40.00. The button to order starts with the last price paid and says so. "Take as spare amount" asks for the counted fields of the orders. **More than the read found**: a served release holds no links, so `eatenFieldsOf` gave no field there, and "What to order" asked for none either; both now ask by the flows the engine counts. R2: more than 120,000 rows refuse the whole list, whatever is typed.
- Small: an order closed in part and written again eats once; what is expected but not kept in stock is named on "What to order"; a hidden quantity or day of the orders tells nothing; the approver reads what records already there will count for and which orders use up nothing; before the change and after taking it off both lists answer word for word the same (`expected-need-before`).

## What a company sets up
"Expected need" on a record type of its own: its link to the thing, a day, a number with decimals, a text for how it was made; optional low, high, a reason, a last day. Where the past is read: any list with a link to the same kind of thing, a number and a day, less the stages that do not count. Each week or month, how many ahead (at most a year). **Which orders the numbers stand for**, less their drafts and cancelled stages; and whether they stand for what customers order or for everything that goes out.
Then the lists "What is likely to come" (a row for each thing, with "Keep as expected") and "What is likely, by week". By hand or as a draft of the assistant (case EN01).

## How it counts
- **Estimate** (`expected-need.ts`): whole weeks or months; the last third is held back (3 to 6 months, 3 to 13 weeks); an average, a straight line and last year with 0 to 20 % more or less go on from what lies before; the least wrong one is taken and the row says how wrong each was. Low and high: its largest miss. Fewer than 6 times, or 4 with anything in them: "Too little history". Stored nowhere.
- **Kept numbers** are ordinary records. The same number for several times in a row is one record with a last day. A press changes no record: the newest counts, and archiving it brings the older one back.
- **Whose number it is** comes from the stored record of the press: it is calculated only while its thing, day, number and last day are what the press wrote. Anything else is a person's and stands above. Of two persons' numbers the one changed last counts; list and sum name both.
- **What eats it** (ruling 1): whole lines of the named orders, open or finished, by the plan's own day; without a day, by when they were written. Of a line finished after a part of it went out, that part: 20 ordered, 14 went out, 6 written again are 20, not 26. Drafts and cancelled ones eat nothing. What makes something eats only under "Everything that goes out". If the past is one of these orders it must go by the plan's day.
- **Use** (ruling 2) counts for days without a number, against what is ordered on those days alone, then both are added: 41, not 25.
- **A month** (ruling 3) is laid over the days still to come in pieces of seven, never more a day than its number divided by its days: 10 + 22.5. A week stays one piece.
- **Further ahead** (ruling 4): numbers beyond a thing's own delivery time only hand needs to its parts, each taking what lies within its own time. The sum says where the numbers end, and what below has no delivery days.
- Without the change every figure, page and draft is as before.

## Was it right (slice 2)
"Was it right": a row for each number whose week or month is over, at most a year back: expected, came, the miss, made by (worked out, a person, the assistant), with a view for each. The number that counted when that time began is judged, worked out again from the stored records of its writes; one kept, changed or archived afterwards is not. "Came" is what was really ordered, or the past itself where no orders are named. "How far off": a row for each thing, and "Most short": the most that came beyond the numbers in as many weeks in a row as goods are on the way. "Take as spare amount" writes it into the company's own spare field, after a person read what stands there; at least four weeks must be over.
By hand: 10 expected; 12, 8, 15, 14 came: wrong by 3.25; two weeks on the way: 5 + 4 = 9 spare.

## What if (slice 3)
A record type of the company's own for plans, and a link to it on the numbers. A number with that link counts in that plan alone, above the real ones. "What if" shows each item twice: what is ordered now, by when and for how much, and with the plan, with the totals. It has no order button. "Take it over" shows each real number that is replaced and whose it was; one yes makes the plan's numbers real, once, and archives the plan. Throwing it away is the ordinary archiving; brought back, it counts again.
The link is set when a number is made and never changes, and "Expected need" cannot be set up again without it, not even after it was taken off (ruling 7). A plan can be archived while its numbers name it: the change sets that up itself, and the approver reads it.
By hand: 10 a week now, 40 with the plan, a week to arrive, 2.00 each: 20 for 40.00, 80 for 160.00, 60 and 120.00 more.
By talking to the assistant: a plan and its numbers are ordinary records, so it drafts them like any other and a person confirms; it states no stock, order or total itself.

## Rights
The lists of what is likely rest on all of the past and all of the numbers; "What to order" and the plan on the numbers and the orders that eat, not on the past. Of a part only, or with a counted field hidden, nothing is told and it says so; that comes before "Too little history". The approver reads what the lists will rest on and who loses them.

## For the orchestrator to overrule, one line each
- "This week" is the first of the weeks ahead, so the last one never needs a week of last year that is not over.
- What a job takes uses up the week it should begin in; where that is over, or it has no day, only the week it was written in, a draft like an open one (M2 of the read: 30 + 40 = 70, not 40).
- Without delivery days only the running week or month counts, and the sum says so.
- One kind of thing has one record type of numbers; week cannot become month on it.

## Speed (4 cores, this sandbox): 2,000 things, 52 weeks, 200,000 rows (`expected-need-many`)
"What is likely to come" 3.2 s. All 104,000 rows by week 4.8 s. "What to order" 3.0 s without and 3.6 s with 2,000 kept numbers. One part in 2,000 things over 52 weeks, arithmetic alone: 0.4 s. Memory, measured again: what the process grew by, which stood here before (8 and 279 MB), says little: the same list gave 12 MB once and 226 MB another time, for it counts rubbish not yet cleared. What is really held when the rows go to the database: 104,000 rows with the long "Why" on each 155 MB, with it once for each thing 63 MB; at the limit of 120,000 rows 80 MB (rows as this list has them, the arithmetic alone, garbage cleared). Five people at once at the limit: about 400 MB. The list by week, and "Was it right", stop at 120,000 rows; the first before its rows are made, and it opens from one thing. "What if" with 5,000 items and three plans: 11.6 s with another suite running beside it (15.8 s before), each price asked once for each quantity; 21 plans are refused in 0.5 s, before their numbers are read (5.5 s before).

## Gates
- PostgreSQL after the cures, each file whole and green: `expected-need` 8 steps, `-real` 9, `-judged` 3, `-what-if` 5, `-many` 3, `-before` 3 (new), `buy-enough` 9, `buy-enough-again` 9, `made-plan` 5. Before the cures, not again since: `buy-enough-units` 2, `buying-orders-safety` 10, `made-plan-edges` 9. The new steps are red on the program before the cures: 7 for 37 rods, 40 for 70 and the rest (the hidden field in its unit test). At slice 1: `buy-enough-many` 2, `buying-orders` 6 (`-clicks`, `-counting` 11), `line-prices-buying` 4, `made-plan-clicks`, `made-plan-yard` 4, `cost-plan` 10.
- Unit and architecture: 74 of the 76 files that name what was touched, green after their cures at slice 1; 34 of them again on the final program; `part-pairs` (the new kind with every other part, both ways round: none refuses it); `customization-upgrade` 149, `change-kind-descriptors` 274. Red as before, in tests that ask a real Docker: `repository-hygiene` 10. Not run: `test-lock-observability` (over 500 seconds here), `part-pairs-1` to `-10` (the pairs that worked before).
- After the second read: `expected-need-judged` 4 steps, `-what-if` 7, `-many` 3, `-real` 9, `line-prices-buying`, `buying-orders`, `buying-orders-clicks`, `made-plan-clicks` whole and green; 17 unit and architecture files, 223 tests, `customization-upgrade` 149; types, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`. The new steps were red on the old code. Three controls more, 22 in all, seen red and restored by the runner: `en-asked-price-told`, `en-spare-tells-the-orders`, `en-need-tells-the-orders`; `en-tried-is-ordered` again. Not run again: the other suites.
- 19 controls before that, three of them new: `en-part-loses-its-day` (M1), `en-old-job-eats-each-week` (M2), `en-split-order-eats-twice`. Seen red again after the cures: those three, `en-expected-and-ordered-added`, `en-far-takes-stock`, `en-month-made-up-at-its-end`, `en-estimate-of-a-part`, `en-plan-of-a-part`, `en-link-forgotten` (by the runner), `en-finished-order-forgotten`, `en-old-order-eats-each-week` and `be-jobs-not-seen` of BUY-ENOUGH-1, for the first time (by hand, in a copy of the tree with an install of its own).
- Before the cures: 16 controls (`DEMAND-1.expected-red.json`), all seen red. By the runner, red and restored: the seven in unit tests, `en-text-says-whose`, and of BUY-ENOUGH-1 `be-late-never-comes`, `be-use-and-promises-added`, `be-slowest-day-for-all` (re-pointed). By hand in a copy of the tree, red for the declared reason: `en-person-overwritten`, `en-kept-twice`, `en-old-order-eats-each-week` (again after slice 2 moved its line), `en-another-company`, `en-finished-order-forgotten`, and of slices 2 and 3 `en-judged-afterwards`, `en-tried-is-ordered`, `en-link-forgotten`.
- Merging the two branches: suites 850 to 853 and reader 291 of BUY-ENOUGH-1 were taken in batch 286; they are 855 to 858 and 292 here.

## Limits, filed
- At most 20 plans are looked at side by side at once, one opens by itself, and one is taken over at a press. More than 120,000 rows are refused with the platform’s own words ("Too much to work out at once"), without how many there are; parts lists that go round in a circle still say "you may not" on "What if". Customize refuses to hide a price or a quantity from a role while the buying list names it. So the fields are hidden in the tests by the gateway’s answer, not by a role.
- "What if" gives an amount only for what is bought and has a price; what is made has none, its bought parts have theirs.
- Of numbers the assistant made none was judged in a database test, only by hand in a unit test.
- Small point 7 of the read, numbers side by side for each customer, is not built: a calculated number is of the thing as a whole, so adding a customer's to it would count twice. The newest counts and both are named.
- One press keeps at most 500 records; more is refused in words. For thousands of things a file import of the numbers is quicker.
- A split leaves a trace only where the design knows what went out of a line (a number on it, or its slips). Orders that are closed without that count whole: written again for the rest they eat twice, 26 for 20. Two named order types, one made from the other, eat twice as well: the set-up says to tick only one.
- Orders whose record type begins to promise lines after this was set up are added to the expected numbers until they are named in it; the approver of this change reads which are.
- A company's own list of the past has no unit: its numbers count in the thing's own unit. Lines whose unit the design knows are converted; one that cannot be is named and nothing is proposed.
- A thing whose first row is in the middle of a week or month loses that first time.
- Numbers put into the database past the program have no stored record and count as a person's.
- Between the last look and the press an expected number can change: the review's digest finds it, the lock on orders does not hold it. As stock today.
- Not checked: Customize clicked in a browser; the full run; the assistant with a real model.

## Test it yourself
1. Customize: add the two record types, then "Expected need"; make the lists "What is likely to come", "What to order"; Approve, Activate now.
2. Put in eight weeks of ten. The list says 10 and why. Tick, "Keep as expected". "What to order" counts it and says how.
3. Type a number of your own with a reason and a last day: it stands above, and the button leaves it alone.
4. Or: `node --import tsx --test test/postgres/expected-need.test.ts` (about four minutes).
