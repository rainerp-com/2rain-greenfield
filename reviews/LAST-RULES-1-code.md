Verdict: REVISE
b89b9ebdcec8860ba6fe91c25c85abcaf38360dc

LAST-RULES-1, code review by reading only (`git diff d11d42a25 b89b9ebdc`). Nothing was run. Faults of the base (point 74) are not counted.

The shape is right: one more choice in an existing block, read again at Issue, no new right. Two wrong figures can reach a customer's draft without a word about it. Both sit in one place, `boughtCosts`, and both cures are small.

## Blocking

### 1. Pieces already billed for somebody else are charged as "still to come"
`packages/postgres-provider/src/bought-cost-read.ts`, `boughtCosts`: `bills` keeps only the bill lines that are a cost of no record or of this one, and the same filtered list goes into `stillOrdered(...)`. A piece billed to another record is therefore taken as not billed yet, and counted at the order's price.

Case: trip "Alder", errand "Ropes", expected 120.00, charged 144.00, 20 %. Its wish: 10 pcs, 120.00, request in "Sent". The outfitter's note bills all 10: one line 6 pcs 84.00 for Alder, one line 4 pcs 56.00 for trip "Birch", both naming the wish.
- Now: 84.00 + 4/10 of 120.00 (48.00) = 132.00, so 158.40 - 144.00 = **14.40 more** on the client's draft.
- Right: nothing is still to come. Alder cost 84.00, and the page should say "43.20 less".

Tried to disprove:
- A bill line may name the wish and another trip. The lane's own test does it ("Mine", `bought-cost-bill.test.ts`), but with the whole wish on the other trip. Then `any` stays false and nothing shows.
- The page of "Ordered cost" counts such a piece too, but it says so there (`billedElsewhere`). Here nothing is said.
- Ending the order hides it. While the order is in a counting stage, it is charged.

Cure: give `stillOrdered` every standing bill line that names the bought line; add up amounts and credits only of those for this record. Test with the split above, and one control (money).

### 2. A bill in another unit is topped up to the order's price
Same function, `quantityIn` and the fallback of `stillOrdered`. The units are free text and compared letter for letter. When they differ, or the bill's line says none, the rest silently becomes "ordered amount less billed amount", although the owner chose to go by quantity.

Case: expected 120.00, charged 144.00, the wish was placed at 10 pcs for 150.00. The outfitter bills all of it, "1 lot" (or "10 Pcs"), at 130.00.
- Now: 130.00 + 20.00 = 150.00, so **36.00 more**.
- Right: 130.00, so 12.00 more. The client is asked 24.00 too much.

Tried to disprove:
- It needs an order dearer than expected and a bill below the order; otherwise the top-up stays at or below what was expected. That is an ordinary case.
- Ending the order before the customer's bill is issued corrects it. After Issue nothing does, and no sentence warns.
- The amounts fallback is a settled approximation on a page that only tells a cost. Here it charges a customer. Another currency is already left to a person for the same reason.

Cure: where "Ordered cost" goes by quantity, the order still counts, a rest would be added and a bill line has no quantity in that unit, answer `byHand: 'unit'` with a sentence like the one for currency. Test: the case above, and "Pcs" against "pcs". A set-up with amounts only is another matter, see Filed 1.

## New grants and migrations
None. No migration, permission, role, SECURITY DEFINER function, network access or posting. One reader number: `DOCGEN_BOUGHT_SURFACE_READER` 277, provisional. The figures are read under the module role; the person's rights decide only what the press says.

## Looked at and found right
- Two bills for one line; a credit before and after Issue; a void bill; a typed figure, also 0.00; an agreed total; an own price; an order that ended.
- The difference is what is owed over all bills less what issued ones carry, so it comes once. Nothing issued changes. Each of the two prices is rounded once, half to even, as before.
- Two presses wait for each other on the locks that were there. Issue works the figure out again inside its transaction. A supplier's paper that lands just after Issue is said as "less" or "more" at the next press.
- One bought line that two lines name, by either link and from any record type: left to a person.
- Company: the order, the bill and the credit are each held to the company of the press.
- No cost stands in the customer's bill, the Issue refusal or the claim: `difference.of` holds what is owed, not the cost.
- A company that chose nothing: `bought` is absent, no new read is made at the press or in the list, and the sentences ask for the same rights as before.
- RULE ZERO: no code names a type. The choice is offered on any line type with two costs, both ways round, and the proof uses made-up types.
- Part 2 adds no product code. Hours once, own price 350.00, refused while not agreed, not taken back after a clock ran or a bill was made: each has a test with figures.
- Tests: none weakened. The changed control `sb-own-price-no-difference` follows its code. The ten new controls fit the claims they name.

## Filed
1. For the orchestrator: with amounts only (no quantities under "Ordered cost"), a line billed in full below its order still counts the gap as to come (150.00 ordered, 130.00 billed: 36.00 more until the order ends). It follows the ruling's words; the press should at least say that a part still to come is in the figure.
2. "Ready to bill" (`unbilled-lines-read.ts`, `billable`) tells the open 18.00 also to somebody who may not read the supplier's papers, while the press keeps that amount back. The same amount stands on the draft afterwards, so it is not blocking; choose one rule for both.
3. `boughtReads` asks for the lists but not for "sees only their own records", as `record-ordered-read.ts` does (`previewOwnRecordsOnly`).
4. After 18.00 was issued, a second line that is linked to the same bought line, or a mixed currency, makes the page say "came in lower, 18.00 less" beside "type it by hand". The first sentence is not true.
5. A supplier's bill for another record is passed over in silence. So is one whose line was moved to another record since ("Move chosen lines"): the bill names the old record, and nothing is charged on or said.
6. `maybeOpen` asks `dearerThanExpected` for every line this button ever billed, and `boughtCosts` searches its lists once per line. That grows with the square: ask only for the lines of `records`, and index the lists by ID.
7. No test for a bill split between two records, another unit, or two people at once (an Issue beside a supplier's void or credit).
8. Record: the status is still BUILDING and "Gates" is empty.

## Not read
- The insides of `standingOf`, `pressStop` and the take-back engine of LINES-MOVE-1; the SQL behind `open_item_supplied_*`.
- The rest of `docgen-bill.ts` and of the Issue executor outside the changed parts and what surrounds them.
- The generated shard lists in `ci.yml` and `package.json`, beyond a glance; the pins in `company-rule-pins.json` were not worked out again.
- No test, control or type check was run, and no page was opened. The lane's wide runs are not finished.
