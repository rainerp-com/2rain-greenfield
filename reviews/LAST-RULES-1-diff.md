Verdict: REVISE
6158297e588f39af1b1e6843e7910458a1ecb1e2

LAST-RULES-1, second read: only the difference `b89b9ebdc..6158297e5`. By reading alone; no suite, control or type check was run.

A to D are cured in the figures. Cure E brings one new wrong figure (blocking 1), and one new test asks for a sentence the code cannot say (blocking 2). Both cures are small.

## Blocking

### 1. A line that was once moved is charged for another record's pieces
`packages/postgres-provider/src/bought-cost-read.ts:386-389` (`ours`) and `467-499` (`formerRecords`). Every record the line ever stood on counts as "this record", for good. When the supplier's bill came is never asked. The comment ("keeps the bills that came where it stood") and the approver's text ("one that came before the line was moved to this record is") say otherwise.

Case, 20 % on top:
- The errand "Ropes" (expected 120.00, charged 144.00, wish of 10 pcs at 120.00) is written on trip Birch by mistake and moved to Alder on Monday. Nothing is billed yet.
- On Tuesday the outfitter bills 6 pcs at 84.00 for Alder and 4 pcs at 56.00 for Birch.
- Now: Birch is a former record, so 84.00 + 56.00 = 140.00, and 168.00 - 144.00 = **24.00 more** on Alder's draft. `passedOver` is false, so nothing is said about it.
- Right: 84.00, "43.20 less", nothing more on the draft, and the sentence about another record.

This is the case of cure A. It is right for a line that never moved and wrong for one that did. A move taken back does the same: the line stands on Alder, and Birch stays in its history.

Tried to disprove:
- The SQL has no time in it, and nothing later compares one.
- A supplier's line may name the wish and another trip: the lane's own split test does it.
- The move is allowed: nothing was billed when it was made.
- Issue works out the same 140.00, so it does not stop the draft.

Cure: count a bill of a former record only if it came before the line left that record (the history has `recorded_at`); otherwise it is passed over, and said. Test: move first, then the split bill, 43.20 less; also after a move that was taken back. One control (money).

### 2. A supplier's bill that is void after the customer was billed: nobody is told, and the new test says somebody is
`bought-cost-read.ts:350`, `docgen-bill.ts:1987-1988` and `2012`, `test/postgres/bought-cost-parts.test.ts:156`.

Case: the supplier billed 135.00, the customer's 18.00 is issued, then the supplier's bill is void.
- `boughtCosts` answers nothing, so `actual` is null, `owed` is null and `open` is 0.
- Now: "Nothing new to bill", at the press and in "Ready to bill". The customer paid 18.00 that no supplier charges, without a word.
- Right: "makes CAD 18.00 less", as a credit of the same bill would say.

The silence is older than this difference; the first review took it for right, and that was a mistake. It blocks because the new test for cure E asks for "makes CAD 18.00 less" whenever Issue wins:
- That branch can only go red.
- Issue does several reads and an edit before it takes a lock, and the void is one press. So the void nearly always wins, and the branch is probably never reached.
- The test therefore proves only the order "void first", and may go red on GitHub by chance.

Tried to disprove: `BILL_RULE_WORDS.less` is said in one place only, behind `open < 0n`. The older test accepts `less|Nothing new` (`bought-cost-bill.test.ts:87`).

Cure: where the rule goes by the bought line, nobody typed a figure, no bill stands for this record and something was issued for the difference, say what was issued as "less". Not where it is left to a person. Test the order Issue, then void, without a race, and take `|Nothing new` out of the older test.

## A to E
- **A. Cured** in the press, the lists, Issue and a repeated press (one function, `boughtCosts`), except for a moved line (blocking 1).
- **B. Cured.** "1 lot", "Pcs" and no quantity go to a person; nothing is topped up. Its control is not valid, see below.
- **C. Cured** at the press and in the review of the action. "Ready to bill" shows the 6.00 without saying that 60.00 of the cost is still to come (Filed 2).
- **D. Cured** for a record that is done: no amount, and "There is something to bill". Not for a record that is listed because a line waits (Filed 1).
- **E.** Own records only: cured. Another record's bill: said. A moved line: blocking 1. The sentence that was not true: see Filed 5. The lines of `records` only: cured. The lists by ID: only in part (Filed 3). Tests: split and unit yes, void beside Issue no (blocking 2).

## Figures worked out (expected 120.00, charged 144.00, 20 %)
| Case | The code | Right? |
|---|---|---|
| 6 pcs at 84.00 for this record, 4 at 56.00 for another | 84.00, 43.20 less | yes |
| the same, on a line that was moved before the bill | 140.00, 24.00 more | **no**, 43.20 less |
| 3 pcs at 42.00 here, 4 at 56.00 for another, 3 open | 42.00 + 36.00 = 78.00, 50.40 less | yes |
| "1 lot" at 130.00, ordered 10 pcs at 150.00 | left to a person, 144.00 stays | yes, as ordered |
| 10 "Pcs" at 130.00, ordered 10 "pcs" at 150.00 | left to a person | yes, as ordered |
| "1 lot" at 135.00, ordered at 120.00 | nothing to come, 18.00 more | yes |
| 135.00 billed, 18.00 issued, then 5.00 credited | 130.00, 6.00 less | yes |
| line moved after a bill of 135.00 | 18.00 more on the new record | yes |
| bill void while the customer's draft is open | Issue refuses; the press takes 18.00 off | yes |
| bill void after the customer's bill is issued | nothing is said | **no**, 18.00 less |
| bill and customer in two currencies | left to a person | yes |
| 84.00 CAD here, 56.00 USD for another, all 10 pcs | 84.00 | yes |
| order in USD, half billed in CAD | left to a person | yes |

Cents: the rest is rounded once for the bought line, half to even, over all bills together. Splits neither lose nor double a cent. A wish that two lines name is left to a person, so its rest is never counted twice.

## Who may see it
Right: the amount still to come and the sentence about another record stand behind the rights to the supplier's papers, own records only included. The plain sentences carry no amount and no line. The stored result keeps the plain form for whoever pressed. No amount was found that leaks.

## Controls
All thirteen texts to be changed occur exactly once in their files.
- `lr-billed-elsewhere-not-to-come`: goes red on "makes CAD 43" (`/makes CAD 43\.20 less/`), subtest "billed for two trips: nothing is to come". Good.
- `lr-ready-not-told`: goes red on "strictly deep-equal", subtest "“Ready to bill” keeps back what the press does". Good.
- `lr-other-unit-not-topped-up`: **not valid, cure it in this round.** The sentence it hangs on is `assert.match(words, /what is still to come is not known/u, name)` (`bought-cost-parts.test.ts:65`). With a message of its own, the failure reads only "One lot". The runner compares that text with "what is still to come is not known" and refuses: "failed for a different reason". Take `name` out of that line, or put the sentence into the message.

## Filed
1. `unbilled-lines-read.ts:1210` and `1325`: for a person without the supplier's papers, a record listed only because a line waits now disappears when a supplier's difference is open. Before, it was shown. The names of waiting lines and of lines without an item are lost too, also in the words at the finishing move (`bill-stage-words.ts`). Keep `waits` and `unchosen` beside `open`.
2. "Ready to bill" does not say that a part is still to come, nor that a bill was passed over.
3. `bought-cost-read.ts:366`: `byNamed(billed)` is built again for every pair, so the work still grows with the square, over all billed lines of records that are done. Build it once, above.
4. `otherUnit` says that the supplier's bill has no quantity, also where the ordered line itself has none.
5. The new condition at `docgen-bill.ts:2012` changes nothing: `open` is already 0 where only a person can say the cost. So Filed 4 of the first review was not a fault, and the test "not known is never said to be less" passes without the cure.
6. `boughtUnread` does not catch a failed question about rights, as `readableRecordTypes` does: the press would stop where it kept the amount back before.
7. "Pcs" and "pcs" are one unit in the unit blocks (`unitCode`, `unit-factors-read.ts:29`). The order allowed that function here, and the lane did not use it. Allowed; a person types more often.
8. In another unit, a bill as dear as the order leaves nothing to come: 5 "Pcs" at 125.00 of 10 pcs ordered at 120.00 bills 6.00 now and the rest later, without saying that more may come.
9. Record: status and "Gates" are still open, and it names ten controls where there are thirteen.

## Not read
- The new shard lists in `ci.yml` and the decision file, beyond their size in the difference.
- Part 2 (moving an agreed extra) again: this difference changes none of its product code.
- `standingOf`, `pressStop`, the SQL of `open_item_supplied_*`, and the insides of LINES-MOVE-1 beyond how a move is written to history and what stops one.
- The assistant's own code: it uses the same operations and notes, which was not followed to the end.
- Any result of the lane's wide runs.
