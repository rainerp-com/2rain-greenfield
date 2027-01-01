Verdict: ACCEPT
5dcf36ac16d1e13b1d2174ccf9a1a29cd7f5a31b

Second read, by git only: what changed since 4c4437b44a (read ACCEPT), against packet/BATCH-307 at 955b5576ec. I ran no test, control or browser. The two merges of BATCH-307 show no hand-made resolution; what they brought is not read here.

## Musts
None.

## What was looked at
- **RULE ZERO holds.** The widened stage lookup, the list of what an act inserts and the way to what was made name no type, trade or page. `{ does: 'takesLinesFromStock' }` is a word of the starter's own data and is looked up by the declared stock binding of the type.
- **The stage of a record that only an engine moves** (`sourceStateFieldId`). Ordinary moves are still asked first, so every type that has one gets the answer it had. The rest gets the field its engine writes. Each caller, one by one:
  - A button that makes a record, and a bill with chosen stages: before, such a button always stopped; now the stored stage is compared with the chosen ones and refused outside them.
  - A bill without chosen stages: bills as before. Without ordinary moves no stage counts as called off.
  - Collecting, and one for each linked record: before, both stopped; now they read only records in the stages that the company chose.
  - Taking back a press: the stage check on the pressed record can now pass. Something made that only an engine moves is still not taken back: no ordinary action calls it off, and it says so.
  - Moving lines: gets the same field it found by its second way.
  - Reached through `overStates` and not in the record: `link-rests.ts` and `record-follows-host.ts`. The stages that count as cancelled come from ordinary moves alone, so they stay empty here, as the database has it (0308). A voided or issued document makes no room for a second one that it did not make before.
- **Money.** "Take payment" reads the balance and the stage in one statement and the revision is compared again in the create. Each use on an invoice writes the balance and raises the revision, also from "Partially settled" to the same stage, so an old balance is refused. It still only drafts.
- **What counts as made.** Revision 1, or an act whose row in `CAPABILITY_INSERTS` says that it inserts what it reads back. Only "Take ... from stock" and putting a slip back have that row, and both insert it. The record is still read under the person's own right before a way is shown.
- **The receipt** is asked by person, key and now the action: the button or the ordinary create of the same type. No wider than before.
- **The shoulds of the first read:** 2, 3, 4 and 5 are cured in code. 6 is cured for "Take payment", 7 in part, 1 is told to the owner; as the record says.
- **Tests and controls.** Run 53099142711 is green, 19 files, at ac5ab640b2. After it only `test/helpers/starter-trade.ts` and the record changed, and none of the 19 is a trading journey. That both journeys are green at the end is the record's word; the full run proves it. All five controls, and `bs1-lock-page-only`, find their text exactly once and name tests that exist.
- **Migration, function, login, right, table:** none.

## Shoulds
1. **Nothing shows a refusal by stage on an engine's record.** The unit test proves that the field is found, and the journeys press where it is allowed. One press of "Take payment" on a settled or void invoice, refused and with no draft left, would hold the money side.
2. **The record names two of the callers that changed.** Add collecting and billing with chosen stages: buttons that always stopped on an invoice or a payment work now.
3. **The engines' moves are worked out again at each question.** `engineTransitionMoves` checks every engine binding anew, and for a type with no stage at all it is asked each time (`overStates` asks twice, `link-rests.ts` once for each link). Keep the answer beside the parsed catalogue.
4. **Two line tables that both take from stock:** the starter's step marks only the first. No starter of today has two.
5. Should 1 of the first read stays: "Take payment" is marked while its draft waits.

## For the join
As in the first read: reader 426 is provisional, and the shards in `ci.yml` and `package.json` are made again.

## The owner's list
- Opened by this difference: no right and no new action. A button that a company puts on an invoice or a payment, for some stages only, works now; before, it always ended in an error.
- Good to know: "Take payment" pressed twice leaves two drafts of the whole balance. A person has to issue each.
