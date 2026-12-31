# SAY-1: the engines of papers and stock say what they need

First `lane-briefs/KIND-SAY-COMMON.md`, binding. **Branch:** new, `packet/SAY-1`, from f1171c9661. If it exists: stop. Beside you KIND-1 states the ordinary blocks; yours is all that `open` in `config-blocks.ts` calls "engine: …", and the block `engine act`.
The refusals of many acts are listed and opened by hand: `docs/design-notes/behave/acts` on `origin/claude/list-money-1` (settlement, billing), `-list-flow-1` (docgen, workflow), `-list-booking-1`; and correct-stock, make-booking, ledger-doors. They were made at an older main: open again what changed since (batches 293 to 301: several currencies, the start of the books). Leave `docgen-collect.ts` for last: another piece works on it.

1. **One act whole, first:** Issue of a bill (`openItems` with `openItemPostings`): every need with its file and line, who, in which stage, what the company has to have set up once (an account for each role, a first day, an open month), as an `ActContract` in the words that are there. All of rule 6. Push it as `FIRST ACT SAY-1`, with how long it took and what the contract could not say. If the contract cannot carry it: stop there and say what is missing.
2. **Then by the count:** Void; using a payment (`openItemApplications`); receiving and moving stock (`operations.documentPosting`, `operations.lineStock`); making a bill, a credit, a slip (`documentGenerations.target:*`); `ordersInto` of a plan.
3. **Then the block `engine act`** says for each engine which acts are stated, and "not known" only for the others, by name.
4. Booking and clocked time, as far as the time goes, the most frequent first.
Money rule: where a statement and the engine could differ by a case that you did not press, it is "not known". Tax: state only that a rate or a treatment has to be set, never which.
Aim: of the 108 types that a company built, none is "not known" for papers or stock, or the record says which and why. Say too, per act, the minutes it took: the plan for the other acts is made from that.
