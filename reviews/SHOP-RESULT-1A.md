Verdict: ACCEPT
4305e55481fef81dffec98d4d225210cd5328657

Read only; nothing was run. Base c0bfd889f, 77 files, one migration (0325). No blocking point.

## One point that must be closed before the kind is opened in the real sign-in (slice 2 at the latest)
**A later cost, and finished goods, ask for the shop again.** They copy ALL marks of the bill line they take from (0261:393, 0288:265), and bills carry a shop since this slice. But `ledger_mark_copied` (0325:463) proves a copy only for a month and for goods sent back. A cost addition (`northstar.stock:costAddition`) is therefore treated as chosen (0325:693-697).
- Freight bill of 100.00 for North. Ben, who may not see shops, issues it: North 100.00, right. Ben then adds the 100.00 to the goods. It should give North 0.00 and goods 100.00; it is refused with `ledger.dimensionUnavailable`. Ann can do it.
- The same freight after North was merged into another shop (a merge archives it): refused for everybody, with no way out by hand.
- The same for a job finished into stock with a bill line of 60.00 on that job and North.

Why it does not block: no figure is wrong and nothing is lost, it is a refusal. The kind is on the never-opened list in SQL and TypeScript, so nobody in the real sign-in can declare it. The design gives "later costs, finished goods" to slice 2, and JOB-MARK-1 listed the same refusal for jobs. But three texts say otherwise today: H6 ("later cost, finish: not asked again"), the kernel note (line 29), and the record's table ("stock: none: later slices"; these two writers do carry a mark from now on).
Repair: one more branch in `ledger_mark_copied` for `kind = 'posting'` and that source, true only when the member stands on the lines the cost is taken from (the bill's issue entry, or the lines the finish gathers). Tests: Ben without the right, and an archived shop, for both writers; that also ends the job case. If the orchestrator wants the trial build to do this now, it is small and can go into this packet; otherwise write it into the brief of slice 2 and into this record's limits.

## Answers
1. **Doors.** Journal: chosen, on the line or for all lines. Invoice, bill, plain credit: derived, the line's own link first, then the paper's. Credit by invoice line: the set that line was booked with. Months: from the schedule. Void and undo: the stored sets, by line number. Unmarked, and said so in the record: goods bills, stock, assets, bank, posting rules, two companies, opening entries. A repeating journal does not carry the shop and tells the person so (`leftOut`), so it is not silent. A paper's mark passes balance lines by; a mark on a balance line itself is refused in words.
2. **Derived.** `ledger_mark_derived` reads the saved paper and the links its type declares; there is no flag from the application. It holds only for `openItem.issue`; a journal's mark is always asked. Marks of posted entries are not rewritten, and the links that gave them are frozen with the paper.
3. **Amounts by hand.** 5,000.00 machine and 80.00 oil for North: North 80.00, machine unmarked. 1,000.00 less 200.00: North 800.00. 1,200.00 over 12 months: 100.00 a month on North, the holding account unmarked. 300.00 by Ann or by Ben: North 300.00. Two bills of 50.00 while North is being saved: 100.00. Parts of a line must add up to the line or the issue is refused (`openItemPost.unbalanced`), so marks plus "not marked" equal the books.
4. **Rights.** The name is read with the reader's own right, else "a shop you may not see"; the figures do not depend on it. Company, tenant and environment are in `ledger_mark_known` and in the target statement.
5. **Archived shop.** Chosen refuses in words. Derived, months, credit and void do not. Exception: the point above.
6. **Two at once.** Derived and copied take no lock on the shop. Chosen takes KEY SHARE NOWAIT: an ordinary save passes, and a conflict fails at once instead of waiting, so no deadlock from here. The order "line, then header" is not touched.
7. **No kind named.** By reading: early returns and empty joins, the same legs in the same order, no new release bytes. `result-marks-same` compares old and new text; only offers, schemas and words of company B grew.
8. **Migration.** All 13 restated functions start from their last text on the base (0188, 0317, 0319; nothing later up to 0324). `staff_kind_never_opened` keeps every name and adds one; `staff_member_closed_part` is not touched. New internal functions are revoked. Old schedule rows are converted, and no reader of `cost_object` on the schedule is left. The snapshot agrees by eye.
9. **No guess.** Only declared links and the declared kind are read; no names or shapes.
10. **Nothing new** in roles, permissions, ledger roles, accounts, grants, tables or tax rules.

## For the join
- **Migration 0325** is also SEVERAL-UNITS-1's (`0325_several_units.sql`): one gets a new number, with it the file names in its controls, tests and record. The two restate no function in common: theirs are `billing_prepare_runs`, `staff_member_closed_part`, `staff_part_waits`, `booking_projection`, `booking_usage_owner`; here `ledger_*`, `open_item_*`, `staff_kind_never_opened`. `db/schema.snapshot.json`: make it again, do not merge it by hand.
- **Operation reader 235** is claimed here and by CUSTOMER-TERMS-1 (`DUE_TERMS_OPERATION_READER`). RECORD-FOLLOWS-1 claims 234, which `HELD_PRICE_OPERATION_READER` on the base already has. Three different numbers are needed, then `reader-rungs.ts`, `postingOperationReaderFloors` and `company-rule-pins.json` again. The surface readers of SEVERAL-UNITS-1 (227) and BATCH-274 (236) are another ladder.
- **SEVERAL-UNITS-1**, 18 files in common: `open-item-capability-executor.ts` (theirs orders the locks on billed sources, here the review's columns; different places, keep both), `staff-review-kinds.ts`, `render.ts`, `reader-rungs.ts`, `PREPAID-SPREAD-1.expected-red.json`, `expected-red-live-target.test.ts`, `line-host.test.ts`, pins and part lists. One question of substance: an invoice drafted for several units leaves the shop link empty, so its income is "not marked" until a person fills it. Right by the rule "no guess", but say it.
- **CUSTOMER-TERMS-1**, 28 files: `open-item-schema.ts` and `open-item.ts` (`dueTerms` beside `dimensionLinks` on the item and the issue binding), `posted-amounts.ts` (they add `daysFieldId`, `endOfNextMonthFieldId`, `name`; here `headerRelationId`, `otherwise`: no name in common), the executor (theirs changes the arguments of an issue and stores the due date before posting; the marks are read from the saved paper, so the order does not matter), `document-posting-engines.ts`, `patch.ts`, `render.ts`, `targets.ts`, `apply/shared.ts`, `change-member.ts`, `change-kinds/index.ts`, `build-eval-cases.ts`, `AI-COVERAGE.md`.
- **RECORD-FOLLOWS-1**, 26 files: the same customization lists, `schemas.ts`, `link-set-dependents.ts` (other keys). Check of rules: a follower may set a link on another record; a shop link of an ISSUED paper must stay refused there as well (class `never` here, frozen paper).
- **BATCH-274**, 11 files: lists only (`link-set-dependents.ts`, `reader-rungs.ts`, pins, part lists, `ci.yml`, `package.json`). No migration.
- **PostgreSQL shards** 554 and 555 are taken here and by SEVERAL-UNITS-1 (554 to 557); BATCH-274 takes 554. The two older branches (from BATCH-271) add 540 upward, used on this base. Renumber, then `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` in producer order.
- `STAFF_KINDS_NEVER_OPENED` must stay equal in TypeScript and SQL after every restatement.

## Filed (one line each, no round)
- Record: add the repeating journal (mark left out, and said) and the two stock writers above to the table of doors.
- Finish: `inventory-posting-service.ts` has words for `ledger.costObjectUnavailable`, none for `ledger.dimensionUnavailable`; the person gets a general storage refusal.
- Merge: an invoice with North 1,000.00 and West 600.00, North merged into West, then 200.00 of the North line credited: by reading it goes to West, while the record says it is refused in words. The total is right.
- Customize offers payment papers as a source, though they never book income or cost.
- The journal's review says "Unassigned", the papers say "Not marked".
- The posting rule form leaves the named kinds out, but a change written by the assistant could still name one; the owner sees it before approving.
- The snapshot also swaps two overloads of `attest_booking_approval`; noise.

## Not checked
No test, database or build was run: green runs, the byte comparison, the controls and the speed of a bill of 100 lines are the lane's word. The snapshot was not made again. The form was not clicked in a browser. The refusals above are from reading, not from a run.
