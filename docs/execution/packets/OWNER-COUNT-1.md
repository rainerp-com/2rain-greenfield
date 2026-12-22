# OWNER-COUNT-1 — An owner counts stock and corrects it by clicking

Status: STOP (posting a counted difference in a company that keeps stock in its books needs an account the owner has not ratified; everything else is built)
CI tier: pending full
Base `packet/OWNER-DISTRIBUTION-1` `6eb7d0592`, merged once at `d522dc22f` (its review round 1). No migration of its own, no permission or grant, no workflow dispatched. One new entry in the built-in release. Shards 181 and 182 are provisional.

**Exists (each step tried by clicking first).** Stock counts are a built-in document on main: Start, Review, Post, Return to counting, Cancel, Correct, Reverse, blind mode (`stock-count-route.ts`, `inventory-count-read-model.ts`, STOCK-COUNTS-2). They count owner-built stock as they are, because owner-built receipts and shipments write the same movements. `packet/STOCK-COUNTS` is the older design; nothing was taken from it.
**Missing.** (a) Stock that moved after it was counted was absorbed at Review: count 6 of 7, ship 1, and Review read "expected 6, counted 6", so the missing one vanished. (b) A difference had no value. (c) Every refusal in the count's dialog gave a code, not a reason. (d) A company with stock accounting cannot post any count.
**Slice.** (a), (b) and (c) are fixed for every count; the dialog part of (c) for every task. (d) is refused in words and written below as the owner's question.

## Question for the owner (ADR-0093 lines 431-451; the step stops here)

When a count finds less or more than the books say, which account takes the difference?
- X22's design note (line 24) proposes: short 8 of cost, debit a "variance" expense and credit Inventory; found with a known cost, the reverse; found with no known cost, held until someone gives it one. The role is not ratified, so nothing posts to it.
- Not chosen for you: booking a shortage to Cost of sales. The product could do it, but it would hide losses inside the cost of what was sold.
Once answered, the block needed is a valued count effect in the stock books (a migration and a Critical read), which also covers Correct and Reverse.

## Claims

1. `owner-clicks-count` (stock accounting on): an owner alone, by clicking, from a blank company receives two items at two costs in two places, ships some, counts the north depot blind, sees no expected quantity until Review, is refused for the unit that shipped meanwhile, counts again, and reads the differences: -1 worth CAD -2.67, and +2 with no value. Post is refused in words. Stock by location, Inventory value (CAD 26.72 and 19.50) and account 1200 (46.22) are unchanged and equal.
2. `owner-clicks-count-posted` (stock accounting not turned on): the same count posts once. Stock by location shows the counted quantities, Inventory value falls by exactly the 2.67 shown, the two found units read as unvalued, and the next shipment works.
3. Both follow OWNER-JOURNEYS-5's rules: request log one for one, debts exactly the two hosting steps.
4. Review refuses when stock of a counted product moved at that place after its quantity was last entered, and names the lines. The order comes from database transaction ids, not clocks.
5. The value of a shortage is derived as Inventory value derives it, from the same reads under the same permissions; without them, or with any cost withheld, no value shows.

## Gaps (none built)

1. The account for differences (above). Until then an enrolled company's count is a report only; even a count with no difference cannot be posted.
2. A new count opens with one empty line that must be removed (×) before saving, although Start counting fills the lines.
3. A Narrative is required at Review, but the form does not mark it.
4. The same number entered again is not an entry. After a movement, the person empties the box, saves, and types it again. Block: "still correct" on a line.
5. A movement is noticed by when it was entered, not by when the shelf was looked at: goods moved between looking and typing are not seen. A database restored from a dump orders old entries wrongly, so counts open across a restore should be counted again.
6. A posted count no longer shows the value of its differences: the average has moved on and a count stores no cost.
7. A count lists its products in the order of their stored ids, which means nothing to the person walking the shelves. "Back to order" is the dialog's wording on a count. Reasons are a fixed list.
8. Correct and Reverse were not clicked in the journeys (existing tests cover them). Counting by a second staff person is covered by the existing blind-counter test, not by clicking.

## Controls (`OWNER-COUNT-1.expected-red.json`)

`count-movement-lost`, `count-posted-twice`, `shortage-at-the-wrong-cost`, `found-stock-given-a-cost`, `blind-count-shows-the-book`. `count-posted-twice` shows the second Post is no longer recognised; the posted state still refuses it, so no single edit makes it post twice.

## Gates

GATES_PLACEHOLDER

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-count-posted.test.ts`: `ok 1` and the two hosting debts.
2. By hand: Stock counts, New, choose a location and "Blind", remove the empty line, write a Narrative, save, Start counting, Edit, type what is there, save.
3. Ship one of the counted items, then press Review: "Stock moved here after it was counted: line 1. Count again ...".
4. Count again and Review: each shortage shows its value. Post: stock changes, or the page says why it cannot.

## Decisions

- Review refuses after a movement rather than adjusting the count itself: only the counter knows whether the shelf was seen before or after.
- Found stock shows no value, because Inventory value states it as unvalued.
- In the shared task dialog (`surface-composition.ts`), a refusal with a plain sentence at the first step shows that sentence and no longer offers "Retry same request": nothing was done.
- Pins moved by the new release entry: two booking chain digests, the X9 release root, and the section-blocks golden (only the release hash differs).
- Edits outside the topic: `clickSupply` takes a product and a place, and `choose` the text a list shows.
