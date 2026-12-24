Verdict: ACCEPT
45797cb048f64f71db4b6f85195667f2c2428079
# CREDIT-LIMIT-2: independent review, round 2 (read only, nothing was run)
Read: 6dc9755a4..45797cb04 (branch tip at publishing). The three blocking points are closed at their cause. One small repair (N1) and the open controls (N2) belong before the join. Round 1 stands below, unchanged except its title.

## Round 2: the points of round 1
| Point | State | Where, and my calculation |
|---|---|---|
| B1 line edit against Confirm | done | credit-limit-kept.ts, lineChange calls holdRecord (FOR SHARE) before the stage is read. Limit 5,000.00, line 100.00 to 10,000.00 while Ben confirms: Anna waits, reads Agreed, 10,000.00 is 5,000.00 over, refused. The test's own figures are right too: 1.00 + 10,000.00 - 1,000.00 = 9,001.00. |
| B2 a deliberate 0.00 emptied again | done | 0294, credit_limit_begin returns early when the limit has its row. X at 0.00, rollback, live again: X stays 0.00 and 0.01 is refused. Counts: 2 when drafted, 3 at approval, 4 emptied. |
| B3 invoice of another legal company | done | credit-limit-fact.ts, the companies of `abroad` decide mayRead. INV-000042, USD 12,500.00 of company B: Anna's 100.00 passes and nothing is said; when over she reads only that the limit is reached. |
| Trace, revision, after the switch | done | The table keeps the ids, revision + 1, called after the pointer update; a stale or lost switch returns earlier. The history line is prepared but on no page yet, and the record says so. |
| 1 draft brought back | done | `begins` needs a stage that counts. 400 + 400 - 500 = 300.00 over for agreed work, as tested. |
| 2 amount from an agreed rate | done | CREDIT_AMOUNTS is given only when no counted field is withheld; action, review and edit are tested. |
| 3 reopened built-in order | done in words | In the rule's sentence and under Limits, as ruled. |
| 4 reason by clicking | done | credit-limit-clicks.test.ts. |
| 5 merge | done in words | Under Limits, with what a person can do. |
| Four claims without a test | done | Later action, let-through as a step and the built-in page run for real. The change of customer calls the check itself, not a pressed action; acceptable, since no action of the fixture can do it. |
| Board, assistant, automation | not done | Still one test for all three. Right by reading. |

## The repairs, read for new faults
- **Lock order: no new deadlock found.** A line write holds its line, then the record FOR SHARE, then only tries the customer's lock. Every line write already took the same FOR SHARE a moment later (requireExistingParentGuards), so the wait is earlier, not new. Two people on two lines hold it together and Confirm waits for both. Records with a stored total are locked more strongly before this step, so nothing here is raised from SHARE. Confirm takes lines it must work out again with NOWAIT. The built-in Confirm waits for the customer's lock first and holds no own record.
- **credit_limit_starts:** no update, delete or truncate; one row per tenant, environment and limit. A second limit gets its own row and empties only its own column. A rule already in force writes a row and empties nothing. It works for the whole tenant, so customers of every legal company, archived ones too, are counted and emptied alike. Nobody has a right on the table.
- **What is told:** without the right to a company or to the price lists there is no figure, number or currency from the sum. Lines worked out again by a header edit always give the short sentence.
- **Built-in Confirm without the rule:** same reads, figures and words; the new company argument is used only with a rule.
- **Older tests and controls:** none weaker. The company test now moves a real order to another company instead of passing a made-up one. merge-points-at only names the new table. The CI list is the same set in another order. All 48 controls name a text that occurs once.

## Repair before the join (not blocking)
- **N1. The shared migration lock was lost in the move.** Round 1 called holdSharedMigrationLock before emptying; beginCreditLimits does not. WRITE-FENCE-1 (ruling A5, fix F3) asks for it before a switch touches a module table. Example: another tenant's storage change has the customer table locked. Company A's going live then waits up to 5 seconds while it holds the release pointer, so everybody in A who saves waits too; then it fails and is tried again. With two limits it can also end as a deadlock, which is tried again. No figure becomes wrong. Fix: take the lock in beginCreditLimits when a limit has no row yet, with a test that holds the lock.
- **N2. 39 of the 63 expected reds are the placeholder "x".** They were measured at 72f0a730b and set back when the entries changed. Until they are filled from a run, no cure has a measured control. The gate lines of the record are open too.

## Smaller
- After a successful going live, activate() reads the count once more. If that read fails, the page shows an error though the change is live.
- credit_limit_begin does not check that the field text and the column name belong together. Only the two platform logins may call it.
- A customer type that belongs to one legal company is handled (readCustomerLimit, ownCredit) but has no test.

## For the join
- **0294 becomes 0306.** Copy staff_member_closed_part from the last text on main and add the one row `('guardMove','$.**.kind ? (@ == "creditLimit")')`. LOST-UNIT-1B rewrites the same function in its 0294: keep the rows of both.
- **staff_part_waits and onNoForm:** this packet touches neither, and needs no line there. A set admits guardMove only as `signed`; every other set goes through the closed list. BATCH-269 rewrites both (spreadCosts, link days): keep its last text. If a joined packet lets a ready form write another guardMove, add creditLimit to both, or it opens there.
- **Reader 221 is provisional.** 219 is used by several packets, 220 by BATCH-269, LOST-UNIT-1B and BUY-FROM-LIST-1. Give the next free number and change constant, pins and tests together.
- **HISTORY-1** must read limitsEmptiedOf, or the ruling's history line is never seen.
- Table count 344, shards 355 to 357, company-rule-pins.json, part-pairs.json, staff-kind-fields.json and the schema snapshot clash with other rows.

## Not verified in round 2
Nothing was run: the ten races, the controls, the journey, hosted CI.

# Round 1, on 6dc9755a43d7ea0929d945322c3fba1707b6dfca (Verdict: REVISE)
Base origin/main 28e63b0b0. The lane's gates and controls were still running; 6dc9755a4 was the branch tip when I read it.
The design holds: one module adds up, one lock per customer, edits are asked in the one place every write passes. Three real gaps remain, each small to close.

## Blocking
**B1. A line edit and a Confirm at the same moment pass the limit unasked** (credit-limit-kept.ts, lineChange and requireAgreedWithinLimit; breaks D1 and claim 6).
For a line write the order's stage is read with no lock on the order. The order is first locked later, in requireExistingParentGuards (FOR SHARE), and nothing asks again there. lockTotalledParents locks earlier only where the order has a total over its lines; the rule is offered for line amounts without one, and the packet's own projects fixture is such a type, with lines editable in Agreed.
Example, limit 5,000.00, order in Draft with one line of 100.00:
1. Ben presses Confirm. His UPDATE holds the order; he adds up 100.00 and passes.
2. Before his commit Anna saves the line as 10,000.00. She reads the stage as Draft, so she is not asked and takes no customer lock.
3. She then waits on the order's row, Ben commits, and her parent guard finds an agreed stage that allows line edits.
The order is agreed at 10,000.00 and nobody was asked. The window is the whole of Ben's transaction. Adding or restoring a line has the same gap.
Fix: in lineChange read the order FOR SHARE before the stage, customer and amounts. kept-records.ts does this at the same place ('FOR NO KEY UPDATE' : 'FOR SHARE'). A line write already locks its own row and then the order, so the order of locks stays.
Test: hold a Confirm open after its UPDATE, start the line edit, commit the Confirm: the edit must be refused with 5,000.00 over. Control: take the lock away.

**B2. After a rollback, going live again turns a deliberate 0.00 into "no limit"** (credit-limit-zero.ts, limitsThatBegin and emptyZeroLimits; breaks D2).
"Begins" compares only the live release with the next one. The same change can be approved and made live again after a rollback (booking-set-customize.test.ts does it).
Example: the rule is live and the owner sets customer X to 0.00, nothing on credit. The change is rolled back, then approved and made live again. X's 0.00 becomes empty, and an order of 50,000.00 for X passes with no message. The approver reads the old stored count ("10 when this was drafted") and that empty "goes on meaning no limit", which is untrue for X. X's history shows nothing.
Fix: never empty a 0 that was entered while the rule was live. If the two kinds cannot be told apart, refuse the second go-live while customers stand at 0, say how many, and let a person set or empty them. Count again at approval, not only at drafting.
Test: live, set 0.00, roll back, approve and activate again: an order of 0.01 is still refused. Control for it.

**B3. An invoice of another legal company is told, with number and amount** (credit-limit-fact.ts with settlementElsewhere in settlement-capability-executor.ts; breaks claim 4).
settlementElsewhere returns the built-in invoices in other currencies of every legal company, without their company. The check for other companies looks only at ownCredit's companies and settlementExposure's, and the latter reads the limit's currency alone.
Example: customer limit CAD 5,000.00. Company B has a built-in invoice INV-000042 of USD 12,500.00. Anna may read only company A and opens her order of CAD 100.00. The review tells her "Not counted, because it is in another currency: Invoice INV-000042, USD 12,500.00."
Fix: return the company with each invoice and add it to the companies that decide mayRead. Test with two companies and a control; the present test passes a made-up company for the reader and has no foreign-currency invoice.

## Every 0 becomes empty: is it acceptable?
- **Reach is right:** one column whose name is checked, the caller's own tenant and environment, only 0 to NULL. The search path is fixed, PUBLIC is revoked, and only the two logins of 0086 may execute it. No person gets a right.
- **The first go-live is acceptable in meaning:** no limit before and after, and the approver reads it.
- **Without any trace it is weak:** the approved text has a number from drafting time and no names, so nobody can say later which customers were changed.
- **What showing it costs:** the function returns the record ids instead of a count; a small append-only table keeps release, customer, field and time; the customer's history reads one more line from it. A full trust receipt per customer would cost more, because each needs its own invocation and policy evidence. I would take the small table together with B2: it also tells which 0 was already handled.
- **The revision is not raised:** a customer page opened before go-live can still be saved afterwards and may write its 0 back, now meaning nothing on credit. Add revision = revision + 1.
- **It runs before the pointer is switched:** a STALE_POINTER or a failed switch after it records its outcome and commits, so the zeros are emptied though nothing went live. Move it after the successful switch.

## Smaller points, not blocking
1. Restoring an archived record is always asked, whatever its stage (recordChange, entering). A Draft of 900.00 archived by mistake cannot come back when 4,800.00 of 5,000.00 is used, nor can one with no customer. Ask only if its stored stage counts.
2. Agreed prices (EXT-FIELDS-1): an amount worked out from a customer's own rate is withheld on the record from whoever may not read the price lists, but the sentence tells it ("Job 7 CAD 760.00"). mayRead asks for queries only, not for withheld fields. Such a reader must already read all invoices, so I rate it low; hide the figures when an amount field that counts is withheld.
3. A closed built-in order that is reopened counts as agreed again and is still not asked, as before this packet. The approver reads "the built-in sales orders keep to the same rule". Say it under Limits and in that sentence.
4. The journey writes the reason through the API, not by clicking.
5. Merging customers: a record that is still open blocks the merge, so agreed work does not move silently. Finished work in a counted stage stays with the archived duplicate and leaves the survivor's sum. Say so in the record.

## Claims without a test that proves them
- D1 "or changes its customer": no test, and the projects fixture cannot change it (the link is required). Only currency is tested.
- Claim 2 "and one added later": no test of an action into an agreed stage that does not carry the rule.
- A let-through reached as a step of another action: refused by reading, not tested.
- The built-in customer page showing no figures with the rule on: no test, no control.
- D3 for the board, the assistant and an automation: one test without the name stands for all three. By reading that is right, all pass the same writer.

## Checked by reading and found right
- **Ways past:** a new record and an import start in the first stage, which may not count. Actions, steps, automations and approvals end in the same state writer. Cancelled work brought back is asked. A customer's link into a counted stage is refused in either order. Types moved by an engine cannot carry the rule.
- **The sum:** exact at 800.00 and 800.01; drafts, voids, credits, shares, deposits and part billing counted once; all legal companies; nothing converted.
- **Locks:** the own types only try the customer's lock and never wait for it, so they cannot deadlock with the built-in Confirm, which takes it first.
- **The let-through:** a right of its own, a reason that must be filled in, the figures read again under the lock, person and action in the history.
- **Without the rule:** the built-in Confirm and the customer page take the same path, figures and words as before.
- **Migration:** the closed list is 0293's text with one row more; worker and SQL agree. Reader 221 keeps an older runtime out.
- **Controls:** each of the 32 entries names a text that occurs once and removes what it names, as far as reading shows.

## Join notes
Migration 0294 becomes 0306 and the closed list must be copied again from the last text on main. Reader 221, shards 355 to 357, company-rule-pins.json, part-pairs.json and staff-kind-fields.json will clash with other rows.

## Not verified
Nothing was run: gates, controls, journey, bytes of company B, the approval of a let-through that also needs one, lock waits under load.
