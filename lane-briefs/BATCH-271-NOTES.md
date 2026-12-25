# BATCH-271 and BATCH-272, notes for the two joining lanes (BINDING, grows; read again after every piece)
Order: accepted pieces first, crossings below, migrations in one queue from 0304 on (each lane wrote its own 0304), readers and shards at the end.
## Pieces
| Piece | Batch | State |
|---|---|---|
| HIRE-FAULTS-2 | 271 | ACCEPT and BUILT at 1d1de2bc0: take this tip (one small product change in linked-step-stock.ts, read and right; the rest is record and tests) |
| BUDGET-CHARTS-1 | 271 | ACCEPTED, small points read too: 067f2a9db or later |
| MONEY-ASKS-1 | 271 | in review, fourth round (one repair: a waived week after a later down day); keep it on the -try branch |
| BILLED-STANDS-1 | 271 | in review, fourth round (one small repair: agreed lines with nothing billed); keep it on the -try branch |
| SECTIONS-ONE-BILL-1 | 271 | ACCEPTED at 00d525434; controls and record follow: join the code now, take the newest commit by Claude again when its record says BUILT |
| BOOKS-MONTH-1 | 271 | ACCEPT at 8b6a359a4: JOIN NOW (its migration 0304 gets the next free number); a one-word repair (repeatOpened) and the record follow, merge the BUILT head later |
| SHOP-STOCK-1 | 271 | ACCEPT at a83fddc83 (its later change and B4 too): take this tip now over 82af8f99a; the record follows |
| WAITING-STOCK-1 | 271 | in review, second round |
| LOOSE-ENDS-271 | 271 | ACCEPTED at 2f7b333ac (code); one PostgreSQL case, controls and record follow: join the code now, take the newest commit by Claude again when its record says BUILT |
| MADE-PLAN-1 | 271 | in review, third round (one small repair: the unit); keep it on the -try branch |
| PAPERS-LINKED-1 | 271 | in review, third round (one small repair: the printed stage); keep it on the -try branch |
| TAKEN-LINE-1 | 271 | in review, second round (two small repairs in line-stock-hold.ts); keep it on the -try branch |
| MOVE-IN-1 | 271 | ACCEPT at e1a0fe7d3; its later product change 5a965b818 read and right: TAKE THIS TIP; record follows |
| SMALL-GAPS-271 | 271 | ACCEPT at 9174a3f66: JOIN NOW; migrations 0312 and 0313, readers 230 and 231; its record and one small tab repair follow |
| DROP-SHIP-1 | 271 | ACCEPT at 271178e58 (code cd58d9055): JOIN NOW; renumber its migration (0311 or later) and its reader (227 and 228 are taken); record follows |
| FIRST-PAGE-1 | 271 | in review, third round (two small repairs in shownPart); keep it on the -try branch |
| SALES-TAX-T4A | 272 | CODE ACCEPTED at d93cba36c (round 3); only controls, gates and the record are still missing: merge it on the -try branch now, onto packet/BATCH-272 once its record is filled in and the table says ACCEPTED |
| SALES-TAX-T7A | 272 | ACCEPTED at 4fbc67939; two one-line repairs, controls and record follow: join the code now, take the newest commit by Claude again when its record says BUILT |
| SALES-TAX-T8 | 272 | CODE ACCEPTED at ccbf54d42 except one sentence (tax-report.ts:76, its lane replaces it now): join it, take the newest commit by Claude again before the end |
| SALES-TAX-T5 | 272 | in review, second round (three small repairs); keep it on the -try branch; its control t5-credit-follows-its-invoice must point at T7A text |
| JOB-MARK-1 | 272 | ACCEPT at 3ecc7dd54: JOIN NOW (renumber its 0304, with its 60 controls and the kernel note) |
## Crossings, each with a joined test
- MONEY-ASKS-1 with BILLED-STANDS-1: a line kept as "not billed again" stands on a VOID invoice: it holds no cancel, no turning back, no close, and does not stop an earlier share from being voided. One shared question after the join.
- HIRE-FAULTS-2: migration 0304 shared with LOOSE-ENDS-271, MONEY-ASKS-1, SECTIONS-ONE-BILL-1; render.ts with SECTIONS-ONE-BILL-1; refusal-sentences.ts with MONEY-ASKS-1.
- TAKEN-LINE-1 with WAITING-STOCK-1: line-stock-hold.ts and the locks.
- SALES-TAX-T7A with T8: the report reads printed tax and hand lines in T7A's stored shape.
- SALES-TAX-T7A, T4A and T5 restate the same preview, assess and post functions: join by hand, last text first. T8 needs a joined test with a tax account that was changed (bill on 1300, account now 1310, credit).
- SECTIONS-ONE-BILL-1 with BILLED-STANDS-1: docgen-bill.ts and the interpreter; both must find what belongs to a record the SAME way (record-above.ts): one shared function after the join, tested with a section moved to another job.
- SECTIONS-ONE-BILL-1 with TAKEN-LINE-1 and WAITING-STOCK-1: ordered-for*.ts, component-registry.ts, the interpreter.
- SHOP-STOCK-1 with MOVE-IN-1 and WAITING-STOCK-1: inventory-posting-service.ts.
- T7A's restated posting functions keep calling open_item_post_facts (T4A), not the renamed inner one; rerun T4A's refusal tests on the joined tree; T4A and T7A both took reader 227.
- T8 with T7A: tax claimed back by hand gets its own column in the report (T8 reads what T7A stores); T7A's credit must land on the account the bill used, the report cannot see it otherwise. OWNER of this at the join: the joining lane, with a joined test.
- BUDGET-CHARTS-1: its 0304 restates staff_member_closed_part; renumbered, three older controls (BATCH-266 one, BATCH-268 two) and its own move with it. Every lane that closes a part restates the same function: one last text with all rows.
- WAITING-STOCK-1: what TAKEN-LINE-1 frees goes through passOn; crossings also with SHOP-STOCK-1, MOVE-IN-1; PROOF-2 rows MAKE 24 (its shop names the first step) and REPAIR S32.
- LOOSE-ENDS-271: docgen-time.ts with BILLED-STANDS-1, MONEY-ASKS-1; surface-composition.ts with BILLED-STANDS-1, SHOP-STOCK-1, SMALL-GAPS-271; line-host.test.ts with SMALL-GAPS-271; serving-gateways.ts with six lanes. After the join run every test that starts a clock.
- MADE-PLAN-1: readers 227 to 229 collide with T4A, T7A; storedInvoiceLinesSql is shared: test with SECTIONS-ONE-BILL-1 and BILLED-STANDS-1; line-stock.ts with TAKEN-LINE-1, WAITING-STOCK-1.
- PAPERS-LINKED-1: staff_member_closed_part, transition_guard_signature, contact_version_allowed from their last text; moves by MONEY-ASKS-1 or SECTIONS-ONE-BILL-1 on a linked section must not void a signed paper when nothing printed changed.
- SHOP-STOCK-1: ten controls name 0304: renumber them too; CLASSIFIED is regenerated at the end.
- LOOSE-ENDS-271: require_record_archivable has an eighth reason, timeUnapproved: another lane's own reason takes the next place in that list.
- SECTIONS-ONE-BILL-1: shards 498 and 499, record-state-move.ts; BILLED-STANDS-1's interpreter must not bring leavesCancelled back.
- MOVE-IN-1: the five stock functions start from ITS 0304, not from 0299: SHOP-STOCK-1 and MADE-PLAN-1, if they restate one of them, are laid on top.
- SALES-TAX-T5: crossings with T4A, T7A, T8 as a table in origin/claude/review-SALES-TAX-T5:reviews/SALES-TAX-T5.md; the call of tax_require_proofs in open_item_post is the line easiest to lose at the join: T5's new control must go red without it on the joined tree.
- DROP-SHIP-1 with WAITING-STOCK-1, a real clash: the unit that has just arrived for a direct delivery must never be held for another waiting job in the middle of the act, nor in its undo: leave direct goods out of passOn; joined test with two jobs waiting for the same item.
- DROP-SHIP-1 with TAKEN-LINE-1, SHOP-STOCK-1, MADE-PLAN-1: they call lineStockPosition without `direct`: DROP-SHIP-1 makes it required, so the compiler names every place; a direct line is never held on the shelf nor put on a pick list.
- FIRST-PAGE-1: readers 227/228 and shards 488/489 clash with SMALL-GAPS-271 and BUDGET-CHARTS-1; one joined test: a linked view of SMALL-GAPS-271 on a first page.
- staff_member_closed_part is restated by BUDGET-CHARTS-1, SMALL-GAPS-271 and MADE-PLAN-1: ONE last text with all rows, else the last one opens the others' closed parts in the real sign-in; a joined test names every closed part.
- TAKEN-LINE-1 at the join: with DROP-SHIP-1 `direct` is also needed in line-stock-out.ts and holdSavedLine, where git shows NO conflict, and "what arrives is free stock" is false for direct lines; with WAITING-STOCK-1 the order is settleArrivedHolds, holdSavedLine, passOn; with BILLED-STANDS-1 keep both warnings and both helpers; with MONEY-ASKS-1 Cancel shows both questions; with SHOP-STOCK-1 a pick list may meet a job that is only partly held: joined test.
- Batch 272 with SALES-TAX-T8: keep try2's column "Tax to claim back, entered by hand"; T7A itself must refuse a credit booked on another account than its bill's; T8's controls name the migration FILE (rename with the number); composition-root.ts: taxReport last in the demo block; recount CLASSIFIED and the learn-tour buttons; run the five tax-report* PostgreSQL files, tax-report-page, batch-272-joined, batch-272-rules-proofs and T8's 28 controls on the joined tree.
- Migrations: batch 271 holds 0304 to 0310 today; batch 272 lands second and starts after 271's last number.
- SHOP-STOCK-1 at a83fddc83: carry the lane's changes of its 0304 into 0306, leave no 0304_shop_stock.sql; eleven controls name the file, ss1-date-by-an-edit too; KEEP the batch's three triggers, b271-robot-behind-an-expired-yes and the budget's pairs (nothing is double); it clears the two architecture reds (markup in daily-stock.ts, the action name). Run shop-stock-ship, -expiry, -pick, standing-authority, learn-tour and the architecture suite after it.
- JOB-MARK-1: platform.open_item_post (its) and north_star_internal.open_item_post (the tax lanes') are two functions, keep both; joined test with T7A: printed tax on a bill with a line over months and a line at once, both for one job.
- Batch 272, one more protection (owner 2026-12-23: money parts one by one, each after its own review; found by the review of JOB-MARK-1): declareOpenItemPosting is never opened alone, but a member of a ready-form set by its KIND, and only spreadCosts is asked there. Income over months (`recognizeOverTime`) must wait the same way: one more row in staff_part_waits, from its LAST text, beside spreadCosts, the same in the TypeScript list and its walk-every-field test; a test that a set with recognizeOverTime is refused in the real sign-in and works in the builder's trial; one control. If a ready form for staff writes it today, say so and stop that point.
- DROP-SHIP-1: ledger_entry_planned has a NEWER text in 0310_monthly_books.sql (payment to a supplier): start from that and add only DROP-SHIP-1's arms, its controls point at the new file; joined test: pay a supplier in a payment run after a direct delivery. pick-list-read.ts:548 passes `direct: l.direct`. Joined test also for two direct deliveries side by side: 12.00 and 24.00 freight, one unit of the second brought back: shelf 342.00, jobs 80.00 and 92.00.
- PAPERS-LINKED-1: its seven restated functions only from their LAST text; any new door that hands out a kept file asks mayOpen first; regenerate (never hand-merge) the schema picture, the section-blocks golden and staff-kind-fields.json.
- SMALL-GAPS-271: staff_member_closed_part starts from the batch's 0305_report_chart_closed.sql and adds ONLY the row saveListView $.**.link (its own file would open charts in the real sign-in); four controls follow to 0313 (BATCH-266 one, BATCH-268 two, chart-closed-in-the-database). SECTIONS-ONE-BILL-1's one margin stays, renderOrderedCost before renderInvoiced, ordered cost enters neither "All cost" nor "Margin": joined test 144.00 billed, 135.00 posted, 120.00 ordered = margin 9.00. Keep both sides in projections.ts, role-reads.ts, line-host.test.ts. One joined test with a direct delivery.
- MADE-PLAN-1, when accepted: migrations 0314, 0315, 0316 and readers 232, 233, 234; staff_member_closed_part from the batch's LAST text plus only the addDerivedValue "made" row, controls point there; line-stock.ts keeps both costPlan and orderedOn.direct (joined test: a line delivered directly, 40.00 planned, 40.00 used, once); one rule for "cancelled" (SECTIONS-ONE-BILL-1's 0308 and its stagesOfType differ today: a request cancelled and made again must count once).
- FIRST-PAGE-1, when accepted: readers 232 and 233 (or the next free), shards after 499, no migration; a view narrowed through a linked record (SMALL-GAPS-271) must be known to its 'first view is narrowed' rule and to the trimming of hidden fields: one joined test; company B's three digests once, at the end.
