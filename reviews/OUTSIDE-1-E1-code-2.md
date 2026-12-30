Verdict: ACCEPT
c105bfea2bdfd3b95c31d37b0b085c938f58c4da

Read by git only: the difference d12eb2fe3e..c105bfea2b, and beside it the whole migration, the record, the tests and the controls. Nothing was run: that the tests and controls went red and green is what the record says. `M` = `db/migrations/0413_erasing_rules.sql`.

**The six musts are cured. Nothing here erases, now or by a clock, and all of it is closed.** The two `DELETE` are still only on `erasing_list`, no new login came, and no login got a table. RULE ZERO holds: the new link and the new pages work on every type that a rule of the design names, and none is known by name.

## Musts
None.

## The six musts, one by one
| Must | Cure | Test and control |
|---|---|---|
| 1. Types without stages | `waits` is never NULL (M:792). A type that got or lost its stages stops its rule (M:782). A rule that did not change comes out letter for letter, so its seven days go on. A rule that cannot be read stops alone, is told, and the others run on (M:1242) | Three tests, three controls, each names the sentence of its own test. *Not tested:* a type that **lost** its stages; the same line decides it |
| 2. Later lines | `erasing_lines` (M:922) asks today's lines, those of every live rule, and of a type that is gone those it had last. Night, preview, `erasing_held` and files all use it; what goes stays what was signed | Test with a stock movement and a hire on a line made later, and on one that left; control. **One way is open,** condition 1 |
| 3. Cost object | `ledger_dimension_sets` holds, `custody_positions` too; every text of a table that holds is asked for an ID | Test for both, control for the first |
| 4. Where an address lies | `latitude`, `longitude` and `precision` go; `numeric` is no longer wordless | Test with a made-up table, control |
| 5. Other companies | A rule is told only to who may press **and** read its type in one of its companies; numbers and names of tables only to owners. At shared records each reads the reason of a company of theirs, else "held by another company" | Two tests, two controls. Asked the same way in the list, the list a company makes itself, `erasing_held` and the page of a record |
| 6. A hold on a type | Stands on the page of its rule with its reason, also when no rule holds; an owner takes it off | Click test, database test, page test, control |

## Shoulds of the first read
2 and 3 were ordered and are done. A hold on a line, or on a line's whole type, is refused and the page says where to press. The list turns pages; when the time for names runs out, the next page begins where it stopped, so no record is passed over; the page of a record leads to the press. 1, 4, 5, 6, 9 and 10 are done. Of 8 the names of the companies are there, and the record says that an approver who is no owner cannot open the page of the rule. Of 7 each is answered in the record.

## What the cure brings that is new
- **List:** no record found that must not be there. One may say "nothing rests on it" wrongly: condition 1.
- **Rights:** the same functions for the same logins as before; `erasing_listed` got two more arguments and is granted anew. No right is wider; `erasing_held` is narrower.
- **A night costs more:** 94 tables are asked by 772 questions instead of 611, since every text is asked, and each question reads its table. The record measured 9 to 11 seconds with 100,000 records and says that full books were not measured. No time limit of the worker's connection cuts a night off, as far as I found.
- **The copy outside:** one worker at a time, a cut last line is written again, and another folder is refused until the file was moved. A copy that is really shorter still stops every rule.

## Answers checked
- **All `numeric` columns** of the snapshot (not ten only): amounts, quantities, rates, factors, ranks and limits, but for the two of an address. All right. 402 tables on both sides, none missing, no column without an answer; the numbers in the record agree (110, 14, 165 and 1,126 without the eleven tables of this piece).
- **Tables that hold nothing but carry an ID,** twelve more: `booking_class_member_rows`, `connection_links`, `cost_plans`, `file_import_records`, `inventory_document_grants`, `line_fill_claims`, `linked_step_runs`, `record_codes`, `stock_part_switches`, `time_entry_revisions`, `work_log_records`: right, for nothing is booked by them and what was booked stands in a table that holds. `outside_accesses`: condition 3.

## Shoulds
1. A test for a type that lost its stages; the record says it is so.
2. When the rule left the design, a hold on its whole type can be seen and taken off only on the page of a record by a typed address, or once the type has a rule again. Nothing goes meanwhile, so it is no harm. One link for an owner on "What is due to go" would do.
3. The record says "those that were signed, and of a type that is gone of those it had last". Add the way of condition 1, and conditions 2 to 5 to the list of E2.

## Conditions for E2 (before anything is erased)
1. **A kind of line that came and went.** `erasing_lines` (M:922) takes the lines of the last design that has the type, and the signed ones. A company adds "Extra work" to jobs, hires on it, and removes it again, without a yes in between: that line stands in neither, so a hire or a booking that names only the line is not seen, and the job counts as free. The same for lines that were gone before the first note. *Cure:* the lines of all notes, and for the first note those of the earlier live designs, as `stored` does already. *Test:* the test of later lines without its second yes; control: the last note alone.
2. **Goods still out** make a record wait by the design (section 3). Today such a record only keeps its values, and a file ticked as no proof goes all the same. Nothing in the application writes there yet.
3. **A customer who can still sign in** (`outside_accesses`, not ended): the design lets a record wait while a customer's link is open. Say whether an open account is the same, and let it wait until that is said.
4. **Keys that keep something from coming twice** are now answered "goes": `import_source_key` of `booking_commitments`, `idempotency_key` and `external_id` of `connection_items`, `external_id` of `connection_links`. If E2 only empties them, the next import books a second time and the next sending makes a second copy. They are replaced by something that still refuses, or the record waits until nothing can come again.
5. **Time.** `erasing_held` reads every table that holds something, for one record. Measure it, and a night, with full books before E2 asks it for each record.
6. **An ID as the name of a value** inside a kept document, or as part of a longer text, is not found by `erasing_rests` (it asks values, and texts of just 36 signs). The search test of E2 has to plant IDs there too.
7. As the record says: a new login and a new yes; "a yes of E1 erases nothing" as a control; no night while the copy outside fails; `erasing_held` for a line.

## For the joiner
- E1 goes **last**, with a new number: main has 0413 to 0415, batch 291 goes to 0419, C1 has its own 0413. New numbers for the two readers.
- By `git merge-tree` today: 11 files conflict with main (412a72fd20), 17 with batch 291 (e857f684b2), 12 with C1 (5eaabe2f5c); lists, pins, snapshot and roles for the most part. Make snapshot, manifest and pins anew.
- **Answers for** `stock_holds`, `stock_hold_releases`, `workflow_owners`, `record_move_approvals` (a withdrawn one must not wait any more), `outside_sites`, `outside_plans.pages` and `.look`. New since this change: **every `numeric` column that came needs an answer too,** and a table that holds and names its company by another word than `legal_entity_id`, `company_id` or `from_`, `to_`, `buying_`, `selling_company_id` is told as "an owner can say why" or "held by another company".
- Batch 291 writes `staff_choice_grants` and `staff_part_waits` whole; E1 puts one line into the text that stands and stops if that text is another one.
- After the join, once: the four files `erasing-columns`, `-rule`, `-nights`, `-copy`, and the ten new controls whose lines the join moves.
