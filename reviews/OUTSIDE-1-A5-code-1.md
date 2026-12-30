Verdict: REVISE
50a86e6b38f2b5ea9917dfcbe5da0bdc2de5e863

First read of OUTSIDE-1-A5, from f8fca1f721 to 50a86e6b38, with git only. Nothing was run. "Read" below means read in the code, not measured.

In short: the engine is sound. Records, lines, money, stock and rights hold in what I read. One thing is missing: the closed door in the database is not closed for a change that carries several parts at once. Nobody gets through today, because the program behind it refuses. The cure is one more function in the same migration and the same words in the program's list.

## Musts

**1. In the database's wall the new parts are open inside a set.**
- *How it happens.* `staff_member_closed_part` (0420) is asked only of a change that was opened by name. A set whose members are all of the kinds that ready forms write goes another way: `staff_change_admitted` (0289) asks `staff_form_set_member` (0348), which looks at the kind alone, and `staff_part_waits` (0416, one row more in 0419), which names the parts that no form writes. `declareDocumentGeneration` is such a kind. `staff_part_waits` names `perLinked`, `share`, `mark`, `moments`, `ready`, `takeBack`, `condition`, `moveLines` and `rules`, but not `moreLines`, `only`, `answers`, `kind = answers` or `addresses`. So a set of, say, one new field and one button with several lists is admitted by the database with nothing opened, at review, at signing and when applied.
- *The program has the same hole in its counterpart:* `onNoForm` in `packages/postgres-provider/src/staff-review-kinds.ts`, whose own text says "No name opens them inside a set". `partWaits` answers false.
- *What holds today.* The worker rebuilds the whole set from the ready forms (`matchesLinkedDocument`, `matchesBookedRecord`, `matchesPriceRule`, `savedRecordAdditions`, `matchesCustomerCreditRefund`). None of them writes the new parts, so it answers KIND_NOT_ADMITTED. I found no way for a person to get such a button live. One of two walls is missing, not both.
- *Why it is a must all the same.* The order asks for each part to be closed in SQL and in the program, also inside a change with an older kind's name. The record tells the owner that each part waits in the real sign-in under a word of its own; in the database that is true only of a change that stands alone. Earlier buttons (`mark`, `moments`, `condition`, `moveLines`, `rules`) were put into both lists.
- *Smallest cure.* In the same migration state `staff_part_waits` again from its last text (0416 **with the row that 0419 puts in**), and add to the `declareDocumentGeneration` clause: `exists(@.moreLines) || exists(@.only) || exists(@.answers) || exists(@.addresses) || @.kind == "answers"`. Add the same five to `onNoForm`. No ready form writes one of these words, so no older form closes. Test: the list of kinds in `staff-review-kinds.test.ts`, and one set for each part through `staff_change_admitted` in PostgreSQL, with everything opened. One control. In the record: two changed functions, not one, and "differs in one place only" becomes two.

## Shoulds

1. **A retry can say something untrue.** When the answer to a press is lost and the source has since been given an answer without a partner, the retry stops at `becomes` (`docgen-capability-executor.ts`, in the header's copies) or at `copied.problem` with "... Nothing was made", although the record was made. No second record comes of it. Leave both checks out when `read.replay` is true, as is already done for the units and for `stood`.
2. **The count of lines left behind is worked out again on a retry,** from the lines of today, for a button that makes one record. The same press can then answer with another number. "One for each linked record" already leaves it out on a retry; do the same here, or say it is today's count.
3. **Reader rung 309 is not asked for a date with a time** copied by "one record per line", "one for each linked record" or a button with a line of its own (`declaresCreatedLists`). These could not hold such a date before. An older reader would not know what to do with it.
4. **The mark in the once-store names the first list only** (`raisedTable`). Harmless today: `besideProblem` refuses a second button that shares a list, and no form takes a list off a live button. It becomes wrong the day lists can be edited. Write it down at the function.
5. **Tests that are missing:**
   - a line added, and a line taken away, between the two readings (only a change of side is tested);
   - an older button refused by the new second reading, then pressed again with success;
   - a refusal in one of the linked records that leaves nothing of the others;
   - a run by an automation whose step fails and goes on (the savepoint);
   - taking back a press with several lists, then pressing again;
   - the hour that comes twice, and the one that is missing, when the clocks change;
   - a person who has the button's right and no right on the line types: the record argues this, no test shows it;
   - amounts, currency, units and stock lines in two lists at once.
6. **`storedTotalRead` in `line-totals.ts` looks only at the first list** (`target.lines`). No harm: the check above it (`directlyWrittenEntityIds`, through `generatedTarget`) refuses all line types of what a button makes. Put `createdLists` there, so the clause says what it means.
7. **The approver reads what is copied from, not into which field.** So it was before; with several lists and partners it matters more.

## What I checked

**1. Half of the lines.** Record, list after list, the rules over the totals, and the once-store stand in one transaction (`#executeOperation`). Nothing catches an error in between. The other records of "one for each linked record" are in the same one. An optional step of an automation goes back to its savepoint whole.

**2. A line in both lists, or lost.** Two lists from the same lines need the same choice and share no answer (`sharesList`). Two buttons between the same types that share a list are refused when the design is made (`besideProblem`). How the lines stand is read before the lists and compared under the source's lock (`linesAsTheyStand`): changed, added or gone, nothing is made. Lines in no list are counted and said.
- *Older buttons:* one can now be refused where it went through before, but only when a line really changed between the two readings; pressing again works. That is right. The cost is one small query twice for each press. A button that makes one record for each line is not touched, and a retry does not come there.

**3. Two presses.** The lock on the source, the once-store and the replay by receipt are unchanged. Taking back reads the lines of all line types of the record, so it covers several lists.

**4. Rights.** For a built-in target the create right of every line type of every list is asked. For a company's own types the button has its own right, as before. The company comes from the source. Stage, number and worked-out fields cannot be a target, so a copied choice does not go around an approval. The approver's text names all lists, the chosen answers, the partners, the addresses and dates, and that other lines stay behind.
- *The reason for not using `record-with-lines.ts` is true and good.* That writer asks the person's own right on every line type; people who have a button today would lose it. The button's own line step locks the records that total the line, works out values, asks rules and limits, inserts, and keeps costs and parts. I found no check of the other writer that is left out.

**5. Money and stock.** Units and currency are asked for each list. The rules over totals run once, after the last list. A stored value over a total of any list of what a button makes is refused in the design. Two lists into one table are not known as a source of goods and are refused. Number series are locked for all lists. `docgen-credit.ts` changes in shape only. For a button with one list, the wording, the offers and the plan come out the same by construction.

**6. The answers.** Partners are held by the answer's ID, so a new name changes nothing. There is no way to take an answer away. An added one is told to its approver and refused at the press until it has a partner. Dates go by the company's calendar on both ends, and one customer's companies share a calendar. An address is copied whole and has its own revision.

**7. Migration 0420.** Compared line by line with 0415: nothing lost, five rows and one comment more. No other function, table, login, right or grant. The program's list has the same five. For a change that stands alone every part is closed. For a set, see must 1.

**8. RULE ZERO.** No type, trade or page is known by name in the changed code. The tests stand on made-up types.

**9. Controls.** The five new ones each turn red for their own reason as I read them. The 22 older ones change only the file name; the text they replace stands word for word in 0420, and no control still names the 0415 file. The two that were pointed at today's text mean the same as before.

## For the owner: what is new
- New functions, logins, rights, tables, settings: none.
- Changed functions: one, the list of what a signed-in person may not send for review alone. After the cure, two: also the list of what waits inside a set.
- Closed: a button with several lists, chosen lines, copied choices, addresses, and dates with a time. After the cure this holds in the database for sets too.

## What I could not check
- Nothing was run: no test, control, browser or CI. The times of a press and the 27 green neighbours are the record's word.
- How an assistant words such a button with a live model.

## For the joiner
- BATCH-292 takes 0420 and BATCH-293 goes up to 0424, so this migration gets a new number. Build **both** functions again from their last text on that day, never from the text here: `staff_part_waits` is also changed in place by 0419, so its last text is in no single file.
- With the number go the 22 older controls, this packet's own control, and the test that reads the last text of `staff_member_closed_part`.
- Reader rung 309 is provisional. The shared lists are made again: `package.json`, `ci.yml`, `run-matrix.sh`, the reachability producers, the count of classified files, the pins of company rules, the assistant's guidance and schema, the schema picture.
- A6 and B5 build on `created-lists.ts`. If either lets a live button's lists be changed, should 4 becomes a must there.
- After the cure, a second read needs only the migration, `staff-review-kinds.ts` and their tests.
