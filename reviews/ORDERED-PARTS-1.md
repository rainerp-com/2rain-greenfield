Verdict: ACCEPT
543bf84ba120d39f380ce86d14bc89a0f242bccd

Second read, `git diff dfaa06aab 543bf84ba` and the record. Read only: nothing was run, figures by hand from the code. Both blocking points are cured at the cause. No new defect.

## The two points
- **B1 cured** (`packages/postgres-provider/src/record-ordered-read.ts`, the credit loop in `billsFor`). A credit without a quantity in the unit lowers the amount only. 10 at 12.00, all billed at 120.00, 20.00 credited: 100.00 + 0.00 = 100.00. 5 of 10 billed at 100.00, 35.00 credited: 65.00 + 60.00 = 125.00. The page, the approver's text and the assistant's guidance say it. A credit that does say its quantity still gives it back: 39.00 + 84.00.
- **B2 cured.** Links are asked in groups of the gateway's four and the answers put together, for bills and credits by the same function. The test names the ordered line by the third link, which lies in the second group, so it proves the joining and not only that nothing is refused.

## Besides
- **Each bill and credit header is read once** for the page, by its own ID, in the one company and the one snapshot. Measured by the lane: 25 ordered lines, 205 questions, about 2 s on a busy machine.
- **Two bills for one line, voids, corrected bills:** unchanged and right. A bill made void and written again counts once, as the new one. A void credit takes nothing off, now tested (100.00 + 60.00). A bill line without a quantity still puts the ordered line on the amounts.
- **Rights and company separation:** the question for every list is untouched; the further reads go through the same get with the same company.
- **Red without the cure, by reading:** yes, both. B1 has its own control, `ordered-parts-1-price-credit`; `-credit-gives-back` was pointed at the new text. Every control on the files this packet changes finds its text exactly once.
- **Anything else changed?** Only the words pin (this one kind) and the record.

## Filed (no round)
- Pieces sent back on a credit without a quantity, or in another unit, stay in no figure. The page says that such a credit gives no quantity back; writing the quantity on it cures it.
- The Status says CODE FINAL while the record says "Unit and other suites: still running". Those must be green and written down before the join.
- Points 1 (speed, now measured and cured) and 7 (record) of the first round are done; 2 to 6 stay filed.

## At the join
As written in round 1 below: the next free surface reader above BATCH-275's 242, MARKUP-1's `cheaperShop` figures, pins and shards made again, and the list of tests.

---

# Round 1, given at dfaa06aabf88801ae32bdf856bca8a7123ba44f9: REVISE

Code review, first round, against 610cd3762. Read only: nothing was run; all figures are worked out by hand from the code. The lane's gates were still running and are not judged. Two blocking points, both small, neither needs a new design. The rest of the arithmetic, the rights and the company separation are right.

## Blocking

**B1. A price credit makes finished work "ordered" again.** `packages/postgres-provider/src/record-ordered-read.ts:303-305`: a credit line without a quantity sets the whole bill line's quantity to null, and `stillOrdered` (`packages/canonical-model/src/ordered-cost.ts:474-479`) then drops the ordered line to the amounts.
- 10 EA at 12.00 ordered = 120.00. All 10 EA billed at 12.00 = 120.00: ordered 0.00, right. The supplier credits 20.00 for a price too high, naming the bill line, with no quantity because no piece came back.
- Shown: posted 100.00, ordered **20.00**, together **120.00**, and "billed 100.00 CAD, after 20.00 the supplier credited. The other 20.00 still counts as ordered." Right: 100.00, **0.00**, 100.00. Nothing more comes.
- The brief: "all 10 billed: 0.00 ordered, whatever the price". Its condition for going by quantity names the ordered line and the bill line, not the credit. It is an everyday credit, and it hits every credit where the credit type has no quantity named (the binder allows that). On the customer's side CREDIT-FREES-1 has the same rule: a credit of part of the amount frees nothing.
- Cure: where the ordered line and the bill line go by quantity, a credit without a quantity in that unit lowers only the billed amount and gives no quantity back. The page says so in one sentence, so that somebody who did send pieces back knows to write the quantity on the credit. A BILL line without a quantity still puts the line on the amounts (the unit test stays). Say the same in the approver's sentence and the assistant's guidance.
- Test on PostgreSQL, red first: the figures above; and 5 of 10 billed at 20.00 = 100.00, credit of 35.00 without a quantity: 65.00 posted, 60.00 ordered (now 55.00).

**B2. Three links from a credit's line to bill lines take the figure away from everybody.** `record-ordered-read.ts:205` asks one read for the parent, the record and every link (`:291`, `:340`; for bills `:261`). The gateway takes at most 4 (`packages/runtime/src/semantic-query-gateway.ts:2734`, `:2760`) and refuses the fifth; the catch answers `withheld`.
- A company with three bill types that cost a job (goods, outside work, subcontract) and one supplier's credit whose lines can name a line of each: 2 + 3 = 5. `creditsOfOrdered` (`ordered-cost.ts:216-233`) binds all three and Customize accepts it. From the first credit line for a job on, also a draft one, that job shows no ordered figure to anybody, the owner included, and says "you may not read all of it". Before this packet it showed the figure. The same for a bill line with three links to ordered lines.
- Cure: ask the links in groups of at most `MAXIMUM_RELATION_TARGETS` and put the answers together. One test with three links.

## The seven questions
1. **Figures**, apart from B1. 5 of 10 at 13.00: 65.00 + 60.00 = 125.00. All billed: 0.00, also for 12 of 10. Amounts only: 60.00 + 60.00, then 135.00 + 0.00, "15.00 more"; 110.00 of 120.00: 10.00 until the order is closed. 2 credited at 13.00: 39.00 + 84.00. A draft or void bill or credit does nothing. Another unit or none: the amounts. A bill in another currency: the ordered line is left out in words, and comes back once that bill is credited in full. A credit that names no bill line, is for another record or in another currency: gives nothing back and is counted in words. Zero quantity ordered: the amounts. Negative lines stay between none and all of the order. Cents half to even: 100.00 for 3, one billed: 66.67. Two lines of one bill, one bill for two orders by two lines, two links to one record: each counted once. No amount in both columns; in neither only B1's mirror case, which the page then says.
2. **Rights.** Get and list of every order, bill and credit type are asked before anything is read, "own records only" too; one missing: `withheld`, the same words whether or not anything is ordered. A hidden amount, quantity, unit, stage or currency withholds the whole figure. No posted cost shown, nothing shown here.
3. **Company and snapshot.** Every read names the company and runs in the page's one snapshot. Reads per ordered line go from 4 to 5 with one credit link, plus 2 for each credit line of the record; never measured (Filed 1).
4. **Older designs.** Without a supplier's credit that costs the record: same bytes, reader 231. With one, the next compile adds `credits` and asks for reader 240; until then a credit gives nothing back and the page does not say so. The change from "whole" to "in part" reaches every design, as ruled. The kind is closed as a whole in the real sign-in, so its four new choices are too.
5. **Rule J.** Quantities and units are the owner's choice, all four or none, money refused. Draft and void come from the posting. No industry word in the code.
6. **Joins**: below.
7. **Tests** prove the brief's table in both trades, and by reading, the seven controls turn red for the harm they name. Missing: B1, B2, a credit that is void.

## Filed (no round)
1. Speed: 100 ordered lines on one bill read that bill's header 100 times (`:207`); read it once, as `once` does for the order. Measure one page of 100 lines.
2. A record with more than 100 credit lines now shows no figure at all (`looseCredits`, `:100`), only for the sake of a sentence. Better: show the figure and leave the count out.
3. A bill line that names two ordered lines by two links counts for the link whose ID sorts first; the other order stays open in full and nothing says so. Needs an unusual design.
4. Naming the same link again without the four choices takes the quantities off. The approver reads the new rule, not that the old one ends.
5. The page makes a stage's name from its ID (`stateLabelFromId`), so a renamed stage has its old name there.
6. A unit kept as a list of choices cannot be named, only a text; and `EA` and `ea` are two units, then it goes by the amounts.
7. The record still says BUILDING and holds no gates, controls or limits.

## At the join
- **Reader number.** BATCH-275 has surface readers 240, 241 and 242. `ORDERED_PARTS_SURFACE_READER` takes the next free number above them, 243 today (START-UNDO-1 also carries 240). Also in `reader-rungs.ts` and `line-host.test.ts`.
- **MARKUP-1.** Its code and this figure do not touch, but its test holds the old one: `test/helpers/proof2-repair-stock-days.ts`, `cheaperShop`: `['110.00','0.00','110.00']` becomes `['110.00','10.00','120.00']`, and "10.00 less" becomes "The other 10.00 still counts as ordered." Also the title of S33 in `proof2-repair-stock.test.ts:40` and the table in MARKUP-1.md. Keep: 135.00 with "15.00 more", the sentence "is in no margin on this page", margin and plan reading the posted cost only, and the line's own note "12.00 less than here".
- **CREDIT-FREES-1** works on credits to customers, this on credits from suppliers: no shared code. Keep both, and the one principle of B1: a price credit frees nothing.
- `role-reads.ts`: keep both lines for `orderedCosts`. `customize-screen.ts`: keep the skipped empty choice beside 275's new forms. Make `ci.yml`, `package.json`, shards, `staff-kind-fields.json` and `company-rule-pins.json` again, not by hand.
- **Run on the joined tree:** `ordered-parts`, `ordered-cost`, `ordered-cost-clicks`, `batch-271-joined`, `proof2-repair-stock`, `mark-up`, `mark-up-links`; unit `declare-ordered-cost-customize`, `line-host`, `ai-builder-parity`, `customization-upgrade`, `merge-points-at`; the controls of ORDERED-PARTS-1 and `small-gaps-271-ordered-*`.
