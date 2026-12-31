Verdict: ACCEPT
cda66b839523e054c7e91e896375a6535c03cc1c

Read by git only, nothing run. Difference b20d36da9c..cda66b8395 on packet/GOODS-ODD-1, against row GOODS-ODD-1 of GAPS-1230.md. The handoff calls the second part "taking an old part back"; the row and the code hold no such thing. Its three parts are: more than the list says, another cost for one work, refused goods at arrival. Those were read.

## Musts
None.

## What was looked at
- **RULE ZERO.** One source, three entries of the step catalogue and one choice of an existing kind of change. Types come from the design (`lineStock.host`, `documentPosting`); no code names a type or a trade.
- **Below zero.** No movement and no entry is written for what the list lacks. What is there goes through the ordinary Take and its ordinary slip. Take subtracts open notes under the lock of the record.
- **Settling.** A note ends by the issue movement of its slip, never by the slip. A discarded slip settles nothing. The slip has no edit form and a Ready one is frozen, so the settled quantity is the moved one. A settling slip that is later put back leaves the note settled and the line asks again: an ordinary Take covers it, nothing counts twice.
- **Another cost.** It hangs on the movement, the newest row counts, what came back takes its part along, `was` is compared behind the lock in READ COMMITTED. Empty is the way back. Two currencies are refused.
- **Closed period.** Notes and other costs are in no books. A settling slip is an ordinary posting and meets the ordinary guard. No test of this piece tries a closed period.
- **Companies and rights.** Every table read names tenant, environment and company. The tick is asked again in each function that writes. Without the right to see costs: no amount, no currency, no word that there is another cost. No robot can stand behind a row (trigger of 0245).
- **Refused goods.** Rounded up at the scale of the cost, the line gives the cent that is paid. Bill, order and return go by the good ones.
- **The record's list for the owner** against 0447: 14 new functions, 3 tables, 2 rights, 4 changed functions. Complete. `staff_choice_grants`, `staff_member_closed_part`, `staff_part_waits` and `require_record_archivable` differ from the base by the new lines alone (schema pictures compared).

## Shoulds (none holds the join)
1. **A line with an open note can be moved to another record** ("Move chosen lines"), if nothing was taken from stock for it. `lines_move_facts` (0360) does not know `goods_beyond`. The estimate then stays on the old record, "came in after all" finds no line there, and Take on the new record leaves the goods out. Way out today: settle as "not used", then take as always; but the reason written down is then untrue. Cure: one more fact there, and a word for it in `STAYS` or `STOPS` of `lines-moved.ts`. Both parts are closed today; cure it before `usedBeyond` is opened.
2. **Arrivals whose lines a button fills.** A generation may not write into a field that is worked out (`serverWritten` in `document-generation.ts`). So a company whose button copies quantity or cost into the lines of an arrival should be refused when it turns refused goods on, with a sentence about copying. Read in the code, not tried. The record's limits do not say it. Cure: say it in Customize before the choice, and in the limits.
3. **"The very cent" holds at 18 places, not at 9.** The choice lets a cost field of 9 places through (`kept < 9`), and 9 is the most a hand-made field may have. My own small sum, not the program: 99,991 good and 87,320 borne at 0.000913 give 171.02 instead of 171.01. It took a price of six places and very many pieces; with prices of two to four places none of 8,000 odd figures each was off. Cure: ask for more places, or say the limit.
4. A changed item on a line with an open note: `goods_beyond_of_lines` goes by the line alone, so Take of the new item is lowered by what was noted of the old one. Cure: compare the item too.

## For the joiner
1. **The trap: 0447 states `staff_choice_grants` and `staff_member_closed_part` WHOLE, from the text of 296.** Joined after 299 to 301 it would run last and lose, with no conflict in git:
   - in `staff_choice_grants`: `readBank`, `seeCompany`, `closeMonth`;
   - in `staff_member_closed_part`: the closed parts `reportRow`, `row`, `company`, `papers` and `guess`. **Those would stand open in the real sign-in.**
   BATCH-302 and BATCH-303 change these texts too. Put the three new lines in place, from the text in the database, as 0447 already does for `staff_part_waits`; or state both anew from the last text. Then compare the schema pictures function by function.
2. `staff_part_waits`: both places it looks for stand exactly once in 301, 302 and 303. `require_record_archivable` is the base's text in all three, so it may stay whole; look again if the batch has moved.
3. New numbers: migration 0447 (301 goes to 0465, 303 to 0487), reader 324, suites 910 to 914 (301 has suites to 929), `CLASSIFIED`, `expectedTableCount`.
4. `git merge-tree` with 301 at a7c40bb549, conflicts by hand: `document-posting-engines.ts`, `role-choices.ts`, `change-kinds/declare-stock-costs.ts`, `line-host.test.ts`, `role-shared-tables.test.ts`, `reachability-producers.ts`, `company-rule-pins.json`, `tenant-completeness.manifest.json`, `unit-part-seconds.json`, `ci.yml`, `run-matrix.sh`, `package.json`, the schema picture, 25 lists of controls. With 303 at ee8c0b1f0f also `role-choice-words.ts`, `staff-review-kinds.ts` and `role-choices-role.test.ts`.
5. The controls that this piece pointed at 0447 have to point at the file whose text stands last.
6. BATCH-303 brings `erasing_tables` and `erasing_columns` (0486), an answer for every table: the three new tables need theirs. `reason` is free text of a person.
7. Worth an early check on GitHub: goods-beyond, goods-work-cost, refused-goods, role-choices-role, closed-parts-in-sets, and the unit files staff-review-kinds and closed-parts-kept.

## For the owner
- Two new rights, in no role: "May use more than the list of stock says there is" (it also settles) and "May say another cost of used goods, for one record only" (works only with the right to see costs).
- Closed until the owner's word: `usedBeyond`, `workCost`, refused goods, and the three buttons.
- Until settled, an estimate stands on the record alone. The cost plan, profit and loss and finishing a job do not count it, nor the other cost.
