Verdict: REVISE
221f1dad79cc133ac86013374cd25237ddb530a1

Half of the join review: money, bookings and time. Read only (git); nothing was run. One point, small. No bill that comes out wrong by itself, no double bill and no booking that is let go was found in the joined code. The branch head moved to 4a7e8cd9d2 while I read; that adds records and one control file (LOST-UNIT-1B), no product code.

## Blocking

### 1. A line in words under an agreed total: the product asks for its item for ever, and refuses it (LINES-FOLLOW-1 with STAGE-BILLS-1)
Two rules that are each right alone contradict each other:
- `packages/postgres-provider/src/unbilled-lines-read.ts:824-842` (`lines`) names every live line without an item, also one that the agreed total covers or that is marked "never billed". `billable` leaves both out (`:929-932`), `lines` does not. The bill button does the same (`docgen-bill.ts:1855`), and so do the words before a closing action (`apps/web/src/bill-stage-words.ts:186`, `:203`).
- `packages/postgres-provider/src/line-put-back.ts:173` refuses to choose the item of a covered line, also the FIRST item of a line that names none.

*Example.* A repair: "Seal, about 40 mm" in words, 40.00; "All" is the agreed total, 90.00. "All" is billed and issued, so 0.00 is owed. `billable` answers "none"; `lines` turns that into "open", no amount, "Line 3 'Seal'". So:
- The repair stands in "Ready to bill" for good, with "choose its item first". Every press of the button says it again.
- Whoever does it is refused: "the agreed total of its record stands for it, so it cannot be given another item. Make it an extra on top, or take the agreed total off first."
- The line cannot be removed either (same refusal). The total cannot be taken off, because it is on an issued bill (`billedFromIds` holds its mark).
- The one way out that still works is "Make it an extra". Then its item can be chosen and the next press bills 40.00 beside the 90.00: 130.00 for work agreed at 90.00.
- The seal can also never be taken off the shelf on its own line.
A fixed price with a part written in words is an everyday repair.

*Cure.* (a) `lines`, the note of the bill button and the closing words name only lines that the bill would take: not `covered`, not `never`, by the same `standingOf` that `billable` asks. (b) A covered line that names no item yet may be given its first one: nothing is billed for it, only stock follows. Changing an item that is there, lowering, putting back and removing stay refused. (b) departs from the join note ("choosing is refused on a covered line"); that note is about money, and here no money moves. If you want to keep the note, (a) alone clears this block, but then the sentence on the record's own page ("1 line has no item yet ... choose its item first", `held-in-part.ts:168`) must leave covered lines out too.

*Test.* In `batch-279-total-holds-lines.test.ts`: seal 40.00 in words, total 90.00. With the total issued: "Ready to bill" does not list the repair, and the press and the closing words do not name the seal. With (b): the first item is chosen, 1 is held for it, still nothing to bill; a second, other item is refused. An extra in words is still named.

This can be accepted on the difference alone; it needs no new full read.

## Join notes checked

**LINES-MOVE-1 with STAGE-BILLS-1**
- Neither a covered task nor the total moves, and none comes in: done. `lines-moved.ts` `look` (786-800) reads the agreed total of both records, `still` (1036-1056) refuses; asked at the offer (1076), for both records at the press (1271) and on the way back (1688), after the locks. Tested to the cent: `batch-279-stage-totals` (150.00 and 80.00). A total of 0.00: done in code (`billed-stands.ts` `agreedPriceOf` takes a marked line at any amount), joined test missing.
- The receiving record keeps one total: done (`bill-rules-read.ts:203-285`, `movedTo` from `module-runtime-interpreter.ts:12787-12804`).
- Credit limit on both records: done (`credit-limit-kept.ts` `lineChange` keeps `marked` and `moved`, the stored mark travels with the line). 950.00 and 1,051.25: tested in `lines-move-credit`, which is on the joined tree.
- Move against a bill at the same moment: done. The press reads the source lines and header FOR SHARE at the revisions it read (`docgen-bill.ts:2677-2700`), the move changes them; one waits or is told to read again. Joined test of both orders missing.
- 278, changed customer with a total: done in code (`requireCountedWithinLimit` counts through `ownAmount`, which knows the marks: 150.00, not 314.00). Joined test missing.

**RENT-STOPS-1 with LOST-SAYS-1, FACTS-OF-DATES-1, STAGE-BILLS-1**
- An undo never leaves a collection behind without a word: done and tested (`press-steps.ts:1243-1276`; `batch-279-collected-by-mistake`, 420.00 and not 270.00).
- A collection counts again only where no stop stands: done (`apps/web/src/booking-moment-review.ts:82-96`).
- After many corrections at most one stop comes back, none from before the hand-over that stands: done and tested (`0356_rent_stops.sql`, `booking_stop_taken_off`).
- Included hours until the charge ended, a stop still to come not before its moment: done (`0357_booking_moments.sql`, `back_at` from `booking_charge_ended`). It is the one rule in the database; no second one was found.
- Freight waits for the real return, not the collection: done and tested (`batch-279-freight-waits`, 60.00 beside 180.00 of rent).
- A total of 200.00 that covers the rent: done in code (`billing-generate.ts:929`, `:974`), joined test with a stop or a collection missing.

**CLOCKS-1 with 277, SHOP-PLAN-2, STAGE-BILLS-1**
- Named work with nobody pricing it: done, all three steps (`next`, a link that fills itself in, `suggest` skipped): `clock-starts.ts:253-330`; four unit cases.
- A forgotten clock is neither 0 nor billed; it still means "begun": done (`readWorkPlan`, `clocks > 0`), tested in `batch-279-work-begun`. A person who may not see time gets no wrong end: kept.
- Running time under an agreed total is not billed: done in code (`docgen-time.ts`, `pressStop` with no exception; covers key before the time key). Joined test missing.

**LINES-FOLLOW-1 with 277, 278, LINES-MOVE-1, STAGE-BILLS-1**
- Choosing the item prices as an edit does; a moved line fetches no new price: done and tested (`batch-279-line-prices`).
- The old record goes on holding for lines added later: done and tested (`line-stock-hold.ts:757-1025`, `batch-279-lines-move-follow`).
- A covered line is not lowered, put back or removed: done and tested before the bill is issued; after the issue the same code answers, test missing. Choosing: see point 1.
- What waits and what has no item yet are both named; no difference for a line without its item: done (`unbilled-lines-read.ts:841`, `:1022`; `docgen-bill.ts:1898`). Joined test of the 54.00 missing.

**STAGE-BILLS-1 in the undo**
- The undo passes over a bill step only where its lines come off the draft: done (`press-steps.ts:1343-1355`, `draftsOf` 1909-2036). A bill step that had nothing to bill leaves no receipt and does not stop the undo. Joined test (128.00 and 54.00 on a draft, then undo) missing.
- Issue, void and credit ask the same `standingOf`; the mark and the amount of a billed total stay.

**One transaction, one order of locks (ADR-0094 point 9)**: done. All keys go through `billKeyOrder` (covers, bill, time, draft, shares), then the coverage of charges, the diaries, the company, the numbers, the rows (`record-follows-host.ts:590-830`, `billing-generate.ts:2786`, `docgen-time.ts:448`). The undo and the move use the same frame. No crossing order was found by reading.

## Filed
- Joined tests still missing, as marked above; the merge says itself that crossing tests are owed. No defect was found behind them. Worth most: the undo with 128.00 and 54.00 on a draft, and bill against move in both orders.
- An agreed total written in words alone is on no bill until its item is chosen, and the work it covers is not billed either. It is named, so nothing is silent.
- "cannot be given another item" is also said where the line names none.
- `docs/execution/packets/BATCH-279.md` does not exist yet at this SHA.
