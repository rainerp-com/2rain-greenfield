# OWNER-REPAIR-1 — An owner alone builds a repair job by clicking and runs it with one invited technician

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/OWNER-REPAIR-1` from `origin/main` `817c849c7`. No migration, no permission, no grant, no limit or timeout changed, no workflow dispatched. No §4 Critical path edited; one change touches what a design may be approved as (`matchesLinkedDocument`), so read it.

## Start (what exists, what was missing, the slice)
- Exists: the clicked journeys and their honesty rules (`owner-clicks*`, BATCH-250B); in the engine, approval on a move (`requireApproval`), take steps after an approval (APPROVAL-COMPOSES-1), clocked time (TIME-CLOCK-1), stock cost on a record (COST-OBJECT-SOURCES-1), roles (ROLE-PUBLISH-SIGNED-1).
- Missing on the staff path, found by clicking: the signed-in Builder offered none of approval, clocked time or stock cost; a move that needs an approval could only be refused (`MODULE_MOVE_APPROVAL_REQUIRED`), nothing asked for one; the staff ERP did not wire the clock; one unreadable section refused every task on the page; the role screen listed the same words for different records ("Open" twice).
- Slice: three boxes and an optional payment on "New record with lines", each an existing change member; "Ask for approval" on a record page's move that needs one; the clock wired; the two page faults fixed. Any owner-built record with lines can use them.

## What was built
1. **New record with lines** gains: *People clock in and out on each record* (`addTimeEntries`, and the time rules once), *Opening a record needs an approval* (`requireApproval`; Take then works only while Open), *Record the cost of taken stock on each record* (`declareJournalCostObject` + `costObjectLink`), and a payment under *Customer invoice* (the members `draftSettlement` drafts, so invoice and payment are one review). The reviewer's replay rebuilds the whole change from the boxes and compares all of it.
2. **Ask for approval**: pressing such a move shows "<move> needs an approval" → *Ask for approval*; "is waiting for approval" while one waits; the ordinary confirmation once approved; "changed after it was approved" when the record moved on. It calls the existing `submit`; who decides is unchanged. Board moves and moves with a linked step still only refuse.
3. The staff ERP passes the existing clock gateway (`pilot-composition-root.ts`, one line).
4. A task that uses no section is no longer refused because a section is unread (`taskUsesSections`); a task that uses one still is. Task pages fill in the person's name instead of printing `{timeClock.myName}`.
5. The role screen names the record when two permissions share a label ("Open (Jobs)"). Role code edit, display only; IDs stored are unchanged. "Clock in on Jobs", not "Jobss".

## The journey's steps (`test/postgres/owner-clicks-repair.test.ts`)
| Step | |
|---|---|
| Customer, contacts, products, warehouse | clicked |
| Job type with lifecycle, approval, parts and labour lines, clocked time, invoice, payment | clicked, one design, approved by the sole owner |
| Supply plan and priced receipt; technician role with 19 named permissions | clicked, three designs |
| Stock accounts chosen by the owner (receive, take) | clicked, after the last design (gap 3) |
| Ten parts received at CAD 2.50 | clicked |
| Invite, link to a contact, give the role | clicked; the Staff ID, record ID and company ID are copied from the pages (gap 9) |
| Technician finds the job in a list | **not possible yet** (gap 1): the owner hands over the job's address |
| Take pressed before the approval | clicked, refused, nothing moved |
| Technician asks, owner approves, technician opens | clicked |
| Clock in, clock out with a short story (up to 200 characters) | clicked; the story is stored and shown once, **no page lists it** (gap 4) |
| Three parts taken, CAD 7.50 on the job and the ledger | clicked by the technician |
| Both lines billed (CAD 165.00), paid, applied | clicked; labour is a typed line amount |
| Two designs for the same job in one review (G02) | **not possible yet**: the signed-in Builder has no form for a set |

Read on pages first: the slip (3, CAD -7.50), the job's margin panel (parts 7.50), invoice and payment previews, 7 on hand, the trial balance. Then in storage: both movements, ledger by role, both documents settled, one closed entry by the technician with the note, four own approvals. Not clicks: home, the invitation link, the Staff and Decisions pages the owner opens to manage the technician, the job address.

Disclosed: the technician's browser connects from a second address through a plain TCP relay, and the listener passes addresses on as the documented ingress setting expects (`STAFF_TRUSTED_INGRESS_ADDRESSES`). From one address the journey needs 32 sign-in requests (counted from its steps); the limit is 30 per 15 minutes (gap 8).

Frozen gap list, checked by clicking: G03, G06, G07 and G09 hold as closed; G04 only for owner-built receipts (gap 10); G02 not on this path; G05 not checked. The list file is unchanged: its rows are observed by the demo tests.

## Gaps (exact step, what is seen, missing block)
1. A role is held in one company; items, contacts and locations belong to every company, so every list that shows them answers "Access denied", the job hides its lines, and home answers "Company access required". Needs a permission ruling.
2. Confirming a costed take needs seven reads (movements, receipts, orders, bills) or it answers "Access denied"; the page then shows "a record you cannot open" for the item.
3. Any design going live later switches stock accounting off until the owner confirms the same accounts again; the next receipt answers only "Access denied".
4. The Time list's read (`time_entries_for_record`, 0133) does not return the note: needs a migration.
5. Take is offered on a draft job; its refusal does not say the job is not open.
6. The job's margin leaves out its invoice ("Not in it: invoices…"): billed lines carry no link back to the job.
7. Only one record type can collect costs (a manual journal line names one type).
8. The 31st sign-in request within 15 minutes answers "Unable to verify this request", with no word about waiting.
9. Linking a person and giving a role take typed IDs; nothing offers people and companies by name.
10. The stock accounts task offers only owner-built actions, not the built-in goods receipt, so supply needs two designs.
11. The asker never approves their own request, so an owner with nobody else cannot open such a job. "Requested by" shows an ID (OWNER-APPROVER-1 shows the name).
12. The boxes are for a new record type; the signed-in Builder cannot add them to an existing one.
13. The role preview says "Another person must approve it" to a sole owner. The AI drafter still cannot draft a whole new record with lines from the signed-in Builder (counted gap; no new exception).

CONTROLS_AND_GATES
