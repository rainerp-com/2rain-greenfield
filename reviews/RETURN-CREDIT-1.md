Verdict: REVISE
b30e1ad742626ea073f6d93a5e003b7a6a3a07d7

Independent review, round 2, by reading (round 1 is kept as `RETURN-CREDIT-1.r1.md`). Range: the packet's own commits after 8f4e257c0, and what it did by hand when it joined BATCH-258 and BILL-TAKEN-1. The branch moved to eda3ef4c5 while I read (BATCH-258 with UNIT-EXCHANGE-1, migration now 0255). I read what that merge changed by hand; the money files are byte for byte the same, so both defects stand there too, and in INVOICE-WORDS-1 85f3ad750, which carries this branch.

The pure functions ran on an extracted copy (node 22.22.2) against a model of my own: slips, takes, part returns, bills by slip or whole, one to three invoices of a line, credits with and without a quantity, fees, drafts issued late or removed, voids by the packet's rule. About 8 million steps. No database, no test suite. That the record is old is not counted.

What holds in all of it: never a second credit for the same goods, never goods credited by the button that are still out, never more than a bill line, never more money than the goods were billed at. Without amounts that name no quantity the sums are exact, but for one cent after a void. Two defects remain; both are about such amounts.

## Blocking defects

**1. An amount taken off on another bill is lost to the customer when the goods of its own bill come back. The draft is too low and nobody is told.** `return-credit.ts:248` (`returnedCredits`: what a line cannot give goes only to a line that is also due; the rest is dropped), `return-credit-plan.ts:1251` (words only while `open > 0`) and `:1313`.
- Bill what was taken, 5.00 each. CB-1 is 7 for 35.00, CB-2 is 3 for 15.00. CN-1 gives 5.00 back on CB-2 without a quantity.
- 2 of slip 1 come back. The button drafts 2 for 5.00 on CB-1 and says that 5.00 of CN-1 is taken off. Issued as CN-2: 10.00 for goods of 10.00, right.
- The 3 of slip 2 come back. The button drafts 3 for **10.00** on CB-2, because CB-2 has only 10.00 left. Issued: 20.00 given for goods of 25.00. The customer is 5.00 short.
- At the draft and at its review no sentence names the 5.00 or says why 3 cost 10.00: `open` is 0, no line is above its price, the invoice has room for the 10.00, and `creditFreesSentence` compares with what is left (10.00 = 10.00). Only afterwards the page says "5 are credited for CAD 20.00; they were billed at CAD 25.00", beside "There is nothing left to credit".
- Reach: with bills by slip this is the ordinary case. I counted all small cases (slips of up to 7 and 5 at 5.00, one whole-dollar amount on the second bill, goods of slip 1 back first, then of slip 2): 2,590 of 7,700 end too low, every one silent at the draft. The ruling (point 1) wants the customer credited exactly what the goods were billed at.
- Fix: `returnedCredits` returns what could not be placed. The review and the page say it before the yes: "CAD 5.00 of these goods cannot be credited on CB-2, because CN-1 took 5.00 there that was taken off for goods of CB-1. Credit CAD 5.00 on CB-1 without a quantity as well." That way works in either order (checked: 25.00 for 25.00). Or let the button draft that amount on CB-1 itself.
- Tests: these figures by slip to the end; two whole invoices of a line; and the packet's random test must also ask for the lower side ("not below what the goods were billed at, unless a sentence names the rest"). It asks only "never more" today, so it stays green. One control that drops the rest without a word.

**2. The billing button and the order page ask for "more" credit again while an amount without a quantity is still open.** `return-credit.ts:136` (`usedAmounts`), called at `docgen-bill.ts:825` and `line-stock-position-read.ts:557`.
- This second function answers the question of `loweredCredits` without the dates: any credit by quantity that gave less than its price marks the first amount in its list as used, also one that was given later, or on another bill.
- 7 billed at 35.00. 2 back, credited 2 for 8.00 (a fee of 2.00 kept). Then CN-2 gives 5.00 back without a quantity. 1 more comes back. `usedAmounts` calls CN-2 used; `loweredCredits` rightly does not.
- Real output of the press: "Credit 1 more of it by quantity, or void the credit first, then the bill." CN-2 is not named. A person who does it gives 5.00: 18.00 for goods of 15.00.
- It needs no fee either: CN-1 5.00 on CB-2 was used, 3 of slip 2 credited for 10.00, then CN-3 5.00 without a quantity on CB-1 and 1 of slip 1 back: it marks CN-3 as used, the open one, because claims are walked in the order of supply.
- At the accepted 1caa7f2b6 the press named the credit and gave the way out. This is that packet's round 4 defect 1 back again, against the binding ONE MEANING, and it reaches every design with "Bill what was taken" and a credit by quantity, also without this packet's box. With the box the button's own words beside it are right, so the two contradict each other.
- Fix: one function. The key-prefix reader has `credited_at` of every live credit; give both callers the single credits with their dates and use `loweredCredits`.
- Tests: the two cases above on page and press. One control that forgets the dates.

## The ruling, point by point
1. Way out only while true: **cured** on the button's page and review, at the void (refused with an order that works; I found no circle with BILL-TAKEN-1's void rule: each void waits only for something later). Not cured on the billing side (defect 2).
2. An amount counts for the order line: **cured upwards** (never given twice), not downwards (defect 1).
3. Goods still with the customer: **cured**. A person may, the review says how many; the button may not; more than billed is refused; back later, nothing is proposed.
4. The three owed tests: there, and each has its control.
5. The join: `taken` lines are counted by slip, one Quantity field, both boxes, `offeredOn`, `returnCreditTerms` and `readBindings` admit them. The dead end of BILL-TAKEN-1 is cured: a refused press takes off a draft line whose own goods came back.
6. Readers 166, 167, 168: right.

## One meaning, one field
- A line billed whole: the figure is `null` ("not known") on the page and in the plan, never 0. `docgen-bill.ts` writes `row.quantity ?? '0'` for its sums; under the `$taken` key every row has a quantity, so it does not bite today. QUANTITY-1 must not copy it.
- A new credit note has the one Quantity. A credit note made before BILL-TAKEN-1 still gets "Quantity back", which the database does not read: with a button that bills what was taken, the press then says "without saying how many" of a credit that says it, and bills nothing more. Loud, and only for an old credit note beside a new order. Better: do not offer the box for `taken` lines when the credit has no Quantity of its own.

## What merged silently
- Migration 0254 (now 0255) is byte for byte the accepted 0243. It wraps the live bodies of 0251 (other inner names), nothing between 0244 and BATCH-259's 0255 replaces `open_item_supply_lines`, `_mark_supplied`, `_supplied_forward` or the prefix reader. Grants, search paths and row security as accepted.
- Shards at eda3ef4c5: 270, each once in ci.yml, none without a file. All expected-red texts of my copy occur once. The 24 controls remove what they name.

## Rights
Page, button and press ask the invoice, its line and both amounts as the person's own; without them no button and no figure, and the press answers only that the right is missing. The goods' sentences carry no amount.
Small: the refusal of a void names the number and amount of the other credit also to a person who may not read that credit type, and an amount withheld by itself on the credit note is still told in the notes.

## Not blocking
1. One cent is lost after a void: 1 of 2 at 74.49 is 37.25, the other 37.24; void the first, and the button gives 37.24 again: 74.48. The page names it afterwards.
2. The billing press counts issued credits only: beside an open draft that CN-1 lowered it still says "void it and give it again". The void is then refused with the right way.
3. By slip, "2 of 2 that came back are on a credit note already" is untrue when the credited 2 are still out on slip 1 and the 2 that came back are of slip 2; the draft beside it is right. In the same case "nothing was billed for ..." can be missing.
4. A quantity of 0 is refused for lines billed by slip and accepted for lines billed whole; there it is neither goods nor an amount. Refuse it in both.
5. Two credits for less than billed, the fee given first and an amount later, cancel out without a word (62.00, 10.00, then 36.00 for goods of 108.00). Never too much.
6. `return-credit.ts:10` names a function that is gone.

## What the record must say
- No longer "No migration" and "reader 157": readers 166 to 168, BILL-TAKEN-1's migration and its number, the shards as packed.
- Claims 3, 4 and 5 after the ruling: a person may credit goods still out; an amount counts for the order line; by slip for `taken` lines; the void that is refused. The paragraph "What a credit stores" and the Decision on goods sent again, for both kinds of line. `creditWithoutQuantityWords` leaves the text and the record claim.
- 24 controls, which ran red and were restored after the join; all nine PostgreSQL files, BILL-TAKEN-1's five, the credit files, `owner-clicks-distribution`, unit, compiler, architecture, production build, with real counts on the final commit.
- Defect 1's way out, in "Test it yourself" too.

## Join notes
**BATCH-259** (trial merge of eda3ef4c5 with d7a7632a7)
- **Migration number, no text conflict:** both have an 0255 (`daily_items` and this one). This becomes 0256; also in its control file, two comments of `open-item-capability-executor.ts`, both records. If MERGE-RECORDS-1 joins first, after its numbers. Write the schema snapshot again: git merges it without a word.
- By hand: `surface-composition.ts`, the one long line of the review: keep `earlyNotice` AND the `cautions` list; losing the second silently removes BILL-TAKEN-1's warnings. `CLASSIFIED` is a sum: 1683 + 12 + 27 = 1722 if nothing else joins. `package.json`, `run-matrix.sh`, `reachability-producers.ts`: regenerate; shards after 259's.
- BLOCK-GAPS-1's test will ask for the pairs of target `credit` and line source `taken`: answer them truthfully in `block-pairs.ts`.
- COST-HIDDEN-1, DAILY-STEP, EARLY-OUT-1: no shared rule with this packet's money. No cost is read here.
**INVOICE-WORDS-1** has b30e1ad74 and must take both fixes. Its `stale` is looked up by slip line, right. A line that a refused press takes off because goods came back loses its corrected words at the next draft: say it or carry them.
**BILL-LINES-STAGE-1:** twelve text conflicts, `docgen-bill.ts` in two places. Keep this branch's `pending` by unit; the other side fills it with order lines and would bill nothing by slip. In `stop?.ended` the line `covered.add(lineId)` merges silently and must be `unitId`; the ticked stages must reach the taken button. "Ended" must not keep a draft line whose own goods came back.
**QUANTITY-1:** build on `null` for a line billed whole, and on the one function that defect 2 asks for.

## Not verified
Nothing ran on PostgreSQL or in a browser; locks and deadlocks are read, not raced. The sentences of defect 1 are read in the plan, not seen on a page; its figures and defect 2's sentences are real output. The controls were read, not run red. The model has no tax, no entered units and no serial numbers. UNIT-EXCHANGE-1 and the other pieces of BATCH-258 have reviews of their own. No real model drafted the box.
