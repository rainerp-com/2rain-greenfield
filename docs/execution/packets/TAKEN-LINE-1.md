# TAKEN-LINE-1: parts on a job: a line with parts out, a part added later, two on the shelf of five, what is still to come at the end

Status: DESIGN (building goes on; corrections as commits "FOR THE LANE")
CI tier: pending full
Branch `packet/TAKEN-LINE-1` from `packet/BATCH-270` at `50bda0f31`. PROOF-2: REPAIR S26, S30, S35, MAKE 23. No migration, permission, grant, role, account or tax rule. No question for the owner stops the work.

## Design
**What exists** (`packages/postgres-provider/src/`)
- Every write of a line, by any door, runs `prepareMutationOnClient` and `executeMutationOnClient` (`module-runtime-interpreter.ts:9415, 11857`): the form, an import, the assistant, a linked step, a line's own move, a copied record, and the lines a changed header calculates again. There the waiting slip is asked (`line-stock-guard.ts:476`), the hold (`line-stock-hold.ts` `applyLineStockHold`) and, after the write, what arrived is let go (`settleArrivedHolds`).
- What is out per line: `lineStockPosition` (`line-stock.ts:1946`), taken less put back.
- What is still to come for a line: `supplyFacts` and `comingOn` (PART-FOR-JOB-1), read under the person's own rights by `ordered-for-read.ts`.
- What a person reads before a move: `previewMoveWarnings`, one place for the record's page, the board, a Task, an approval and the assistant.

**What is wrong, and the smallest cure**
- (a) Nothing compares a changed line with what is out. Cure: read the line before the write and again after it, in its transaction and under the record's lock. Refused when the stored line then asks for less than is out AND the write made it so: lowered, removed, another item, moved to another record. The words name the line, the number out and the button that puts it back. A line that was below already (old data) can still be edited or raised.
- (b) Only a move holds. Cure: while the record stands where it holds (`holdingStates`), a line that was saved holds what it still needs and is free, in the same transaction and under the same stock locks. A line may be added while others are held. What a save held follows its line: lowered or removed, it is let go. What the opening move held keeps today's refusal ("Release the hold before changing the lines").
- (c) The place move refuses the whole record when one line is short. Cure: where lines can be ordered for (`orderedOn`), it holds what is free; an arrival holds the rest up to the need, as today. Where nothing can be ordered for a line, nothing would ever bring the rest: the refusal stays, word for word.
- (d) Close and Cancel say nothing of an open order. Cure: `previewMoveWarnings` names what is still to come, per line and order. The confirmation of the page and of the board asks: keep it as free stock (chosen beforehand: today's behaviour) or take it off the order. Taking off is the order line's own Update (ordered = received), or its Remove when nothing came, after the move, with the person's own rights and the order's own stages. What cannot be taken off is named with its reason before the yes.

**Worked amounts**
| Case | Before | Now |
|---|---|---|
| 5 needed, 5 out, lowered to 1 or removed | saved | refused, names 5; 4 put back: 1 is allowed, 0 is not |
| job open, a line of 2 added, 20 free | held 0 | held 2, free 18; removed: held 0, free 20 |
| 2 on the shelf, 5 needed, Open | refused, held 0 | held 2; 3 arrive for it: held 5; another job: 0 free |
| ordered 5, received 3, Close, "take it off" | order 5, 2 to come | order 3, 0 to come; "keep": order 5, 2 to come as free stock |

**Stays as it is:** numbered stock and a line in another unit are not held by a save (the opening move still refuses them in words). Free stock that comes for nobody is held for nobody (MAKE 24, REPAIR S32). The import, assistant and workflow never take anything off an order: they read the sentence, a person chooses.
