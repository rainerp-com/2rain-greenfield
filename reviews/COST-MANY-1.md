Verdict: REVISE
b57007b49c7d03494de8cf622ae893d89deca689

Independent review, round 1, by reading only; nothing was run. Range: ba211bdf2..b57007b49 (seven commits) and what the merge ba211bdf2 changed by hand (generated lists only, nothing dropped). No migration, grant, permission or reader rung. The posting side is sound. REVISE is for one thing: the unit's "Together" line looks complete when it is not.

## Blocking
**B1. "Together" leaves records out without a word on the page.**
`packages/postgres-provider/src/record-linked-figures-read.ts` (`linkingCostTypes`, `linkedIds`), `apps/web/src/record-invoiced.ts` (`linkedFiguresWords`, notes).
The table counts only records whose own ordinary link names this record, and only of types that collect cost. Four cases drop out in silence:
1. **The link is left empty or names another unit.** "Rented unit" is optional and nothing compares it with the booked unit. Take the packet's own journey and leave it empty: Loader 1 is booked, handed over and billed 70.00, with supplies of 2.50. The unit's page then says `Rental orders (0) | 0.00 | 0.00 | 0.00` and `Together | 45.00 | 7.50 | 37.50`. The true figures are 115.00, 10.00 and 105.00. Without a job, the page says "Nothing is invoiced or posted on this record or those linked." If the rental books Loader 2 but names Loader 1, Loader 1 gets the profit of Loader 2.
2. **A type links here but does not collect cost.** Mark Jobs and Units, but not Rental orders (Customize allows any order): the rentals have the link, yet the table shows Jobs and Together only.
3. **A type linked to itself** (a unit that is part of another unit) is left out by a code comment, not by a sentence.
4. **A chain.** A repair linked to the rental, not to the unit, is not in the unit's total. The page does not say so.
The record lists cases 1 and 3 under "Listed, not built" and case 4 under "What was built". The person who reads the profit never sees the record.
- **Fix, no migration needed.** (a) Always say beside the table which records count, for example: "Only records whose own link names this record are counted. A record that only books it, names it on a line, or links to one of these records is not." (b) Cases 2 and 3 can be read from the release: name each such type as not counted, and give no "Together" figure while one is left out, or call that line "Together, without ...". (c) "Nothing is invoiced or posted ..." must carry the same limit. Finding rentals by their booking stays a question for the owner, as the record says.
- **Tests.** A rental booked on the unit with the link empty: the page must say that bookings alone are not counted. A type with the link but no cost collection, and a type linked to itself: both named. One control that removes the sentence or the left-out type.

## Checked and found right
- **One cost, one record.** A ledger line holds one `costObject` member at most (kinds are strictly sorted, so never two alike), and lines are append-only. A stock take has one record role. A posting rule's leg and a bill line name one link each.
- **Counted twice in a total: no way found.** Two links to one record count once (tested, with a control). Each linked record brings only its own posted lines, so chains and cycles cannot repeat a cost; there is no recursion.
- **One invoice line for two records.** A Bill button's key holds the record and its only stored source is that record's own line. A collected record's key and source name that record only. A price rule also stores the parent as a source, but only for a line table; line tables are refused by the price-rule form and not offered as cost types.
- **Design changes.** Marking a type appends to `costObjects` and touches nothing else. A journal already bound is refused, with the old link and with a new one, so no second type can take it. No change kind takes a type off the list. The first type's change is the same bytes, and its apply path is unchanged.
- **Rights.** Every linked record, its posted figures and its invoices go through the person's own queries in the page's company. `previewEligibility` is asked first and writes no denied row. Unread types, refused invoices and a withheld cost give "Not shown" there and in every sum; no zero, and nothing to subtract from a shown total. No panel at all for somebody who may not read the books.
- **More than 50.** The read stops and returns no figure; the page says so and every "Together" cell is "Not shown". By reading only: see T1.
- **Currencies** are never mixed; a currency with only a cost keeps its row; negative costs work.

## Fix in the same round (not silent, not blocking alone)
- F1. **`three-in-one-profit` is too slow.** 278 s alone and 356 s beside other jobs in the sandbox means about 470 to 560 s on GitHub. The enforced ceiling is 1,100 s, so it will not go red, but the brief says to keep each file under 300 s and to split. Its tag (280 s) is the sandbox figure, not a hosted one.
- F2. **A put-back that waits to be posted.** A linked record's cost still contains the take. The ledger answers `putBacksWaiting` for this; `figuresOf` passes on only `partsNotIncluded`. Say it, as for parts without a cost.
- F3. **"Costs on a record type" on the Customize screen** offers a change that, by the record, cannot be sent for review alone. The form does not say so. So a signed-in owner cannot make a unit collect cost with it, while R5 in the THREE-IN-ONE table reads "works". Say it on the form and in the table ("set up by us").
- F4. **The box's sentence** "Manual journal lines can name only one of these types: the first that collected costs" is untrue when the first type joined without the journal (the new Customize form, or the assistant): the journal is then still free and a later type takes it.
- F5. A linked type that no button bills shows invoiced 0.00 and a loss (the test shows -15.00 for a request with a charge of 33.06). True only for invoices made from the record; add "an invoice typed by hand is not counted".

## Tests and controls
- All five controls are genuine: each text occurs once, the mutant removes what the claim names, and test name and message exist. All 316 controls of any packet that point at a file changed here still find their text once.
- T1. **No test reaches the 50 limit in the reader.** The words are tested with a made-up "tooMany". A mutant that stops at 50 and adds those up stays green. Add a reader test with 51 linked records, and a control.
- T2. No test has a second company, a cycle, or a type linked to itself.
- T3. "Existing designs replay to the same bytes" is tested on the drafted change, not on a compiled release. By reading I agree with the claim.
- Older tests: `linked-document-options`, `record-additions` and `three-in-one-setup` asserted the old limit and now assert the new rule, with more checks than before. Nothing else weakened; no control names a renamed test.

## Notes
- N1. **Page time.** Each linked record costs a full record read, a ledger check that sums whole accounts of the company, and a search through every billed row of its type (note N1 of the REPAIR-EDGES-1 review), four at a time. A unit with 50 rentals and 50 jobs does that 100 times per page view. Measure it once with 50 linked records.
- N2. "Not shown to you" is also said when a figure failed to load or a linked record has more than 50 invoices. The own panel says "or it could not be read just now"; use the same words.
- N3. `collectCosts` (apply) does not itself refuse a line table; only the list of choices leaves it out. One check there would keep the "one invoice line, one record" argument safe.
- N4. No industry word in what runs; the new reader's header comment uses rentals and repairs as an example.

## Join notes
- Shards 204 and 208 are provisional; shard 204 also holds a three-in-one file (230 s).
- THREE-IN-ONE-1 is being revised: rows R4 and R5 follow this packet's next wording.
- BILL-TAKEN-1's keys (`$taken`, record in fourth place) are read already by the invoiced reader; the linked table uses the same one.

## Not verified
- Nothing was run: no test, control, typecheck, page or CI. Gate counts and times are the lane's.
- The byte-for-byte compile of older releases, and the hosted time of the two new files.
