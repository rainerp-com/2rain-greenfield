Verdict: ACCEPT
2a12987666f358ee14e0bd41e2d07cf9db91d44c

Read by READ-BLOCKS-PROOF-1-3, 31 December 2026, by git only: the difference 1a57e49c52..2a12987666 (six files, tests, test helpers and the record). Nothing was run; what follows is read in the code of this commit. That the tests pass is the record's word.
In short: the must of the second read is cured, by the better of its two ways. What item 9 says of taking back is so in the code. No must.

## The must of the second read, M-1: cured
- (d) and (e) now have lines with item, quantity and place, `declareLineStock`, and the steps "Take pumps from stock" and "Take from stock" on "Hand over" and "Give up"; (d) has "Take back Hand over" on an action that leads back to the stage before. Stock is asserted 3/0, 2/0, 3/0, 3/0, then 2/0 for the second sale, and 2/0 for the repair. No test posts an adjustment for it any more.
- "No block does it" and the request for a new step are out of the record, "or writes them off by itself" is out of "Missing most", and the two comments "CANNOT BE SET UP" are gone. The one that is there now is true. The open note says that the step is not to be built.
- The unit test that stayed green whatever was offered is replaced: it lists the steps by their words and actions, and goes red when one is missing. A second one holds that taking back is not offered where the action leads to a stage of its own.
- S-1 and S-2 of that read: cured.

## Item 9, held against the code
- "moved another record with it, and that is not taken back in one press": `whatStays` in `press-steps.ts` stops for any ordinary step that moves another record, before anything is planned; so it is refused at every press.
- "Customize offers the step all the same": so. The offer in `linked-step.ts` leaves out only what `undoneOnItsRecords` names (goods moved by a document, a made record that is moved on, a copied day), not a step that moves another record.
- "can be put back only while the Sales is Handed over", and the own button in both stages: so. `line-stock-draft.ts` has one list of stages for Take and Put back, and the record has moved already when its stock is put back.
- "Taking back what an action did" (`undoes`), the steps on slips (`madeBy`), `addLinkedStep` and `declareLineStock` are closed in `staff-review-kinds.ts`, as the record says.
- The count: (e), (f), (h), (i), (j) are whole, that is five; the other six have a limit or a second press. 15 unit tests: right.

## Shoulds (words in the record only; none holds up the joining)
- S-1. (e): "a mistake is put right by hand" is true of the pump and of the stock, not of the repair. "Try again" is the only action that leads out of "Beyond repair", and with "Take back Give up" on it, it is refused also after the rest was put right by hand. Say: do not put that step on "Try again"; without it the repair opens again and the rest goes by hand.
- S-2. (d): say what the button in both stages can do. If a person takes the pump from stock by that button while the sale is "Set aside", "Hand over" is refused ("Nothing on this record is left to take from stock."), and "Let it go" makes the pump available while the stock stays one short: only a slip that still waits holds the record. It is the reason for the addition item 9 asks for. Read in the code, not tried.
- S-3. For whoever builds "Taking back also moves that record back": the plan of taking back has such moves already, for the booked one of a reported loss (`moveBooked`, `TakeBackPlan.moves`). So the sentence for the owner, "An action that also moved another record is not taken back in one press", has that one exception. Extend that, do not write a second way.

## Looked at and found right
- RULE ZERO: nothing in `packages/`, `apps/` or `db/` is changed, by this difference or by the whole piece. No migration, function, login, right or table.
- `proof-world.ts` only tells the sentence of a refused review; no check is weaker. The changed match in (d) (`"stopped":{"code":...`) still asks for the same code, and the stages and the stock are asserted after it.

## For the owner
Nothing to decide here.
