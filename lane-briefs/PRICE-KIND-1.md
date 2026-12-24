# PRICE-KIND-1: a price for a kind of unit, with some prices left out
YOUR ID: PRICE-KIND-1
Critical: money. TODAY a price list has one set of time prices; a real fleet has another day, week and 28-day price for each kind of unit, and some kinds have no day price at all.
WANTED, own numbers: small pumps 90.00 a day, 330.00 a week, 840.00 for 28 days; large pumps no day price, 600.00 a week, 1,500.00 for 28 days: a large pump out for 3 days costs one week, 600.00, and the page says why. A price for one customer; a price for one unit; a price or a discount agreed on this one record.
WHICH WINS (ruling of the orchestrator, told to the owner, who may change it): the closest one: agreed on this record, then the customer's price for this unit or kind, then the unit's own, then its kind, then the list. The page and the draft invoice name which price was used and where it comes from. One missing price is taken from the same level only (never a day price of the list mixed with a week price of the customer) unless the owner's design says "fill gaps from the list".
Find the existing price records first (price lists, G15-PRICE-SELECTION, PRICE-FORMS-2, customer prices, LINES-AND-BUILT-IN): extend them, never a second price store. Prices are frozen when the hire is handed over, as today. A swapped unit of another kind keeps the agreed price unless a person chooses otherwise, as today. The same part must price an hour of work by kind of work, or an item by group: name the second trade by test.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/PRICE-KIND-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(PRICE-KIND-1): design, ready to read`; go on building, a reader answers on claude/review-PRICE-KIND-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(PRICE-KIND-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0295 only if needed; reader 206 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(PRICE-KIND-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:25Z)
GO WITH CHANGES (line 1 of claude/review-PRICE-KIND-1 says REVISE only because the script knows no other word). Build every numbered change. Migration: the next free number without a gap; the join renumbers. Plus:
- The order, made precise: 1 agreed on this record; 2 the customer's: first a price for this customer, then the price LIST that was given to this customer (GOLD); 3 the unit's own; 4 its kind's; 5 the general list. So a customer on GOLD keeps GOLD on a kind that has its own price; when GOLD has no price for it, the next one down wins, and the page says which one and why.
- Unit, kind and the prices found are frozen at the hand-over. A new table for that is allowed (no question needed); it is storage, so say so in the record.
- A price agreed on the record AFTER the first bill counts from the first period not yet invoiced, and the page says from when.
- You join after PAUSE-RENT-1 and before HIRE-CORRECT-1.

## RULING after code review round 1 (REVISE at 2a46457ee), 24 December
Read the whole review: origin/claude/review-PRICE-KIND-1.
B1. A price agreed while a draft lies there is what the next Generate charges: the draft is remade at the agreed price, or the agreement is refused in words until the draft is gone. Never shown and not charged. Also when a colleague presses Generate between Review and Confirm: Confirm then shows the review again.
B2. The promised day is true under EVERY rule, also one priced period by period and one with a single time price: 90.00 a day billed weekly, 50.00 agreed from day 8: week 2 is 350.00. A percentage fee changed later follows its new rate from its day.
B3. DECIDED: (a). The hire stays ONE stretch; days and weeks never start counting again. What is still to charge = the whole time at the new prices less what the time already billed costs at the new prices. The example: 789.00 in all, never 1,086.00. Issued invoices stay as they are. The rest is never below 0.00; if the new price makes it 0.00 for some days, the page says so. The confirmation shows, before the yes, what the hire comes to so far and what the next bill will be for the time already known.
B4. After a void the NEWEST agreement counts for the days it names; an older one never beats it. The page lists the agreements with their days and lets the same right take back one that is not billed yet.
Test on PostgreSQL, to the cent: a lower and a higher price, twice changed, back to the first price, each with a draft, an issued bill, a voided bill, early 28-day billing (origin/packet/FEE-28-1 is accepted: read it) and a swap. A random check beside the examples: for a lower price the total is never more than without the change. One control for each of B1 to B4.
The smaller points in the same round (prices frozen at the hand-over shown on the page; one true sentence about when the price starts; a percentage taken off the right day's prices; two equal prices are named), and real results where the record says @@CONTROLS@@ and @@GATES@@.
Push fix(PRICE-KIND-1): round 1, code final.

## Ruling after code review round 2 (REVISE at 300d7c9ea, one narrow point; no wrong charge found)
Full text: claude/review-PRICE-KIND-1.
1. **P1.** Under the one-stretch rule, when the kind's price rises from 330.00 to 350.00 on 5 May while a pump is out, that hire's prices page says "this record is charged ... 350.00" although every bill stays, rightly, at 330.00 (`chosenAt` / `changesAfter` in rate-prices.ts). The page asks the SAME question as the bill: it shows 330.00 for this hire, and in its own line that 350.00 counts for hires that start later. One test that reads the page and the bill of one hire beside each other, one control. The engine does not change.
2. After a void, the page sentence names a later agreement that still stands. 3. Real results for `@@CONTROLS@@` and `@@GATES@@`.
Push `fix(PRICE-KIND-1): round 2, code final`: only this is read again.

## Then merge PAUSE-RENT-1 yourself (ACCEPTED; newest origin/packet/PAUSE-RENT-1)
- `cost()` in `pricedInside` caches by the end of the time only: the key holds ALL charged spans, or a pause that ends after the review gives a wrong cached answer and the 28-day price is billed too early or too late.
- `timeSoFar` and `untilNow` see pauses, or Confirm names another next bill than Generate makes.
- Tests to the cent: a pause entered later inside billed time; a pause across the day the price changes; 789.00 without a pause stays.
- Its migration keeps its place, yours moves up.
Push `merge(PRICE-KIND-1): PAUSE-RENT-1, code final`. Then the record, `docs(PRICE-KIND-1): record BUILT`.

## Code review round 3 (at 0a127bd54, 03:00Z): one line left, pushed TOGETHER with the merge
P1 and the void sentence are closed. Full text: claude/review-PRICE-KIND-1.
1. **P2.** A unit collected BEFORE the agreed start, under a rule that charges from the agreed start: collected 31 December, start 1 January, 330.00 rising to 350.00 in between. The bill rightly charges 350.00, the page says 330.00, and "10 % off" before the first bill is agreed as 297.00 instead of 315.00. In `forCustomer` (rate-prices.ts) `opens` is the hand-over only when the rule charges from the hand-over; otherwise the later of hand-over and agreed start. One test, one control.
2. **This replaces "Then merge PAUSE-RENT-1 yourself": merge origin/packet/BATCH-266** (it holds PAUSE-RENT-1, CREDIT-AHEAD-1, DELIVER-UNIT-1 and batch 264). `quote.ts`, `charge-so-far.ts`, `rate-price-words.ts`, `surface-runtime.ts` merge WITHOUT a conflict: read them by hand. The `cost()` key holds all spans; `own` is the spans CREDIT-AHEAD-1 chooses (`used`), not `band.active`. Confirm's figures count pauses and the credits for unused time, or they name another next bill than Generate makes. `frozen_at` does not move through a pause, a charge stop or a hand-over by a delivery step. Both line-fence keys (`agreed`, `percentages`) survive. Your migration takes the next free number and the controls follow.
3. To the cent: 789.00 stays without a pause; 12 % fee and 10 % off after the first 28 days: the second 28 days, billed early, 756.00 + 90.72; the other examples in the review.
Push `merge(PRICE-KIND-1): BATCH-266, code final` (read once), then `docs(PRICE-KIND-1): record BUILT`.
