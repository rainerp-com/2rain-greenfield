# KIND-2: the rest of the blocks say what they need

Status: STOPPED (handed over on a message that gives the owner's word, 1 January; closed: no page, right, migration or company meets it yet)
CI tier: pull request

Branch `packet/KIND-2`, from `packet/CHECK-JOIN-1` at 154b806074. Grants, migration, table: none.
**RULE ZERO. Which blocks make this?** None is made: blocks say what they need, and no statement names a trade, a record type or a field.

## The list, written before the first statement
How many types are "not known" and wait for it. First of the twelve designs (108 types that a company built, 264 of ours), then of the 145 designs that the helpers of the repository make (2,306 and 3,226), because of the twelve hardly one uses these kinds.
| Kind | 108 / 264 | 145 designs |
|---|---|---|
| a button for an act of the books (`engineAction`), which the act itself states already | 0 / 6 each | 0 / 118 each |
| which acts of an engine are placed (`placedThings`) | 0 / 6 | 0 / 118 |
| a yes that is asked and sent back by a button (`approveRequest`, `sendBackRequest`) | 1 / 0 | 1 / 0 |
| a button over several rows (`tickedRows`) | 2 / 0 | 4 / 0 |
| a paper that is issued only with money on it (`targetIssue`); a credit for goods sent back (`returned`) | 1 / 0 each | 71 / 0, 14 / 0 |
| what a bill is worked out from (`billingPlans`) | 0 / 0 | 140 / 5 |
| a record that a cost is booked on (`costObjectLink`, twice) | 0 / 0 | 110 / 0, 40 / 0 |
| a part of an agreed price on a bill (`share`) | 0 / 0 | 79 / 0 |
| a step that opens a record (`opens`) | 0 / 0 | 74 / 0 |
| a step of a booking (`addLine`, `whenNothing`, `onDay`, `booked`) | 0 / 0 | 47 / 0 |
| bills of time and of taken goods; the tax of a document; figures that are asked (`rules`) | 0 / 0 | 41, 38, 28, 23 / 0 |
| a ready-made set; a copy; a record that follows another; a file that is read in | 0 / 0 | 17, 0, 12, 8 / 0 |
| costs beside an order (`orderedCosts`); what is due (`dueRules`); files and signatures | 0 / 0 | 11, 6, 5 / 0 |
| the other kinds: roles that do not see a value, trees, rules of rows, limits, deadlines, readings, forms outside, erasing | 0 / 0 | 1 or 2, or none |

Not here, because three brothers state them: booking, clocks, lines that take stock, goods out and back, credits for them, workflows.

## Where it stopped
**Done, at e4222b88b3, and run again on 1 January:** trees, partner codes, readings, what is due again, what may be taken, worth a look, numbers of earlier records, and names, deadlines, budget, erasing and ordered costs that are only read. `config-rest.proof.ts` on PostgreSQL: 3 of 3. Unit `config-ordinary`, `config-keys`, `config-check`: started on that commit; their output was cut off before the sums, so no result is claimed.
**Begun, in the last commit, not finished:** what a line of a paper is booked for (`costObjectLink`, `dimensionLinks`, `ledgerDimensions`), in `config-blocks-marks.ts`. Goods for a shop (`goodsLinks`), and a credit of a paper that names a shop, stay "not known".
- `config-marks.proof.ts` is RED, 0 of 3. In two parts every press came out as stated, by its code, but the test expects the engine's sentence and gets the bare code (`P0001: openItemPost.costObjectRole`, `dimensionRole`): a fault of the test.
- In the first part the record that a line names could not be put away: `MODULE_ARCHIVE_RESTRICTED`, because the line still names it. So the need "may not be put away" (`ledger.costObjectUnavailable`, `ledger.dimensionUnavailable`) was READ and never pressed, and may not be reachable this way.
- Ways of the check: 9 with no books in two designs, 9 with books in one; none was listed as refused in the part that ran to its end.
- **Not tested on the last commit:** unit files, type checks, build, eslint, `regen-shared --check`, `check-expected-red.sh`, `test/architecture`. The new files stand in no list of tests yet, and have no unit test.
**Not begun:** all other kinds of the list; faulty designs for R02, R04 and R07; the count after. `packet/BATCH-307` is not merged here.
**The count before, at e4222b88b3** (`config-causes.mts`, twelve designs): of 108 types that a company built 55 nothing found, 4 a fault, 49 not known; of our own 264: 118, 0, 146. The same as in CHECK-JOIN-1.
**Seen on the way:** designs with `billingPlans` were not opened; that engine is large. `packet/CHECK-JOIN-2` changes `config-blocks-papers.ts` and `config-blocks.ts` too, so the join meets both.
