Verdict: ACCEPT
d1f075b1547032c9dea2ac38ca6795792e2ce1e8

Round 3, after the ruling on round 2. Read only, nothing was run; only 88ebc5ec3 and d1f075b15. The lane's own merge of BATCH-265 is not in this verdict.

## 1. The company: cured
- `requireNotKept` takes the company of the write once (`editCompany`, the writer's company on a create, else the locked owner row) and refuses to go on without one. Its single `read` carries it, so the line, the record and the linked record are read and locked in that company only. `keptFigures` carries it in both total reads and in `loadRawRecord`; the lines under a total were already held to their record's company.
- Test: a second company, once with an id that sorts before and once after, has a quote and a new section under the same ids, and both of its rows are held by somebody. Drop on Weld, Drop on Paint and the archive of a task are refused without waiting; 10,000.00 stands and the other row is unchanged. Two controls, one for each reader.

## 2. Totals over linked records: the smaller cure, and no silent way found
- A held total over records that only link to the kept type is refused in words that name the total, those records and what to do. `applyCustomizationPatches` asks this of the design after every saved change, so rule first or total first makes no difference, and an hours total is refused once the Job takes it. The compiler asks the same (`keptRecordsProblem`), so no design gets round it. Making, editing, archiving, restoring, linking or moving such a record can therefore not reach a held figure.
- By hand: "Outside cost" 4,000.00 over linked Outside work, then the rule: refused. Rule, then the total: refused. "Outside hours" with the rule: allowed; then the Job adds "Hours to come" from it: refused, and the Job's total is named.
- The reason for the smaller cure is in the record and holds: such records have writers that do not pass the one place where totals follow.

## 3. What is held: as ruled
- Held: each total the Job takes from the section with the totals it is made of, the section's own totals in money, and stored money made of them. All else is free. One function (`heldFigures`) feeds the compiled rule and the sentence, and a held figure the release does not carry stops the press instead of being passed over.
- By hand: Finish on Paint (40 hours): "Hours done" 0.00 to 40.00, Price 10,000.00, goes. The same with 8 hours. Drop on Paint beside it: Price and "Tasks to do and done" would be 6,000.00, refused, both named, 10,000.00 stands. Drop on a task worth 0.00: one line fewer counts there, refused.
- The approver reads the held figures by name and the free ones ("Hours done" ... "can still change"), and reads them anew when a later total changes the list.

## Small points, none blocks
- The section's own totals in money include progress in money: with "Cost of finished tasks" on the section, Finish is refused while the Job is agreed. That is the ruling to the letter; add it to the limits in the record.
- An amount in a plain number field is held only if the Job takes it. The record and the approver's sentence say so.
- All 22 controls stand exactly once and each kill follows from its change.

## For the join
- As in the ruling: `STAFF_KINDS_AFTER_OWN_REVIEW`, `refusalForMoveCode`, the first imports of `semantic-operation-gateway.ts`, both calls of `after.totals`, `prepareMutationOnClient`.
- New here: `GuardMoveLabels` also carries `rollups` and `fields` (keep them, or a refusal names no figure), `rederived` is set in the input of `rederiveLine`, and the compiled rule has the key `held`.
