Verdict: REVISE
65a5b607d0dd80b0c82f44e758f9a2d38b93d75a

READ-SCOPE-1, first full review of the code. Base 28e63b0b0, 67 files. This commit is still the tip of the branch. Read through git only; no test was run. The middle of the work is good: hidden fields leave queries, search, sums and reports, and the "own records" condition stands in the SQL before counting and paging. Three doors were missed.

## Blocking

### B1. A type with a booking calendar is judged by the wrong right (high: shows a hidden value)
`packages/runtime/src/role-reads.ts:42-60` (`readOf`) takes the FIRST active `get` of the type that has no read model. A type with a booking calendar has two: `<type>_booking_detail` (the bookings right, first in the compiled catalog) and `<type>_get` (the record's own right). `everyRoleKept` (68-91) then asks which roles hold the BOOKINGS right.
- **Shown.** "Purchase price" of Vans is hidden from Technician. Ben is Technician (reads Vans, no bookings right) and Planner (bookings right, does not read Vans). Only Planner is found, and Planner is kept from nothing. Ben sees 731.25 on the record, in lists and in the assistant, and may write it. Ruling D1 says that only a second role that READS the type lifts the restriction.
- **The reverse.** Mia's Manager role reads Vans without the bookings right. No role is found, which counts as kept: she loses a price nobody hid from her, and her save that names it is refused.
- **Fix.** Use the one chooser there is, `pinnedRecordReadQuery` (`record-read-state.ts`), the cure of READ-RIGHT-1 for the same fault. Decide what "no such query" means: now it is "kept" for everybody, the owner too.
- **Test.** On PostgreSQL, a type with its booking calendar added, both role combinations; a control that puts the first `get` back. The shipped app cannot show it (190 queries, one plain `get` for each type), so it needs a calendar the company added.

### B2. Approval cards and the record's approval history show the hidden value (high)
An approval of changes names no field. The closed list looks for names, so it accepts one beside a hidden field.
- **Shown.** `move-approval-service.ts:334-622` (the list, and the history) hides the proposed values only when the whole RECORD cannot be read. `apps/web/src/surface-composition.ts:8945-8979` (`recordApprovalFacts`) then prints every entry of the proposal. Example: "Unit cost" is hidden from Foreman, who approves changes of lines. Ana proposes 120.00. The Foreman's card, and the record's page, say "Unit cost 120.00".
- **Written.** `submit` (`serving-gateways.ts:469-600`) leads to `proposeChange` (`move-approval-service.ts:828`). Neither asks which fields are hidden. The refusal in `semantic-operation-gateway.ts` (about 4826) is not on this way. Someone the field is hidden from can send a proposal that names it, and an approver who sees the field applies it.
- **Fix.** Take hidden fields out of what the list and the history RETURN, not only out of the page, and say "Unit cost: not shown for your role". Refuse a proposal that names a hidden field, with the words of a normal save. Approving runs the save as the approver through `#invoke`, which refuses a hidden field, so the Foreman's Approve cannot work: do not offer it and say why; Decline may stay, as in APPROVE-BY-AMOUNT-1.
- **Test.** The Foreman's list, the history and the page, each without 120.00; a crafted proposal refused; a control for each side.

### B3. "Approvals are refused beside own records" is not true, and the approval door never asks (high)
The record says approvals are refused beside own records. `packages/canonical-model/src/role-reads.ts:92` holds `transitions[].approval`, but the search only finds an ID that stands in the part. A normal approval of a move names a right and stages, never the type or a field, so the line never works. `operations[].changeApproval` is on no list. The lane's own `test/helpers/part-pairs.json` lists `role.own` as working together with `approval.job`, `approval.edits` and `approval.lines`.
- **An action on somebody else's record.** `request` (`move-approval-service.ts:696-760`) checks the right on the type and then the revision and the stage. Ben sees only his own jobs. With the ID of Ana's job he can ask for its "Close". The request stands on her job. The answers differ too: "not found", "revision does not match", "cannot run from the record's current state". Each tells him that the job exists, and in which stage it is.
- **Shown.** If Ben may also decide, his list has Ana's request with the record's ID, type, action and who asked. Only the values are hidden. The page then says "this record could not be read just now", which is untrue. Decline works on it.
- **Fix.** Either make the claim true: refuse every approval on the type or its lines, in both orders, and correct the pair list. Or ask the own-records question before submit, list, history and decide, with the one "not found" of `#invoke`. The first is smaller. The second is what a repair shop will want.
- **Test.** For the first: both orders refused, for a move and for changes, for the type and its lines. For the second: another's job and an ID that does not exist give the same answer on all four doors.

## To do in the same round, not blocking
1. **Speed.** `module-runtime-interpreter.ts:18805` and `18811` end the condition with `IS TRUE`. An index on the link exists (`compiler/src/storage.ts`, about 1585), but as far as I know PostgreSQL does not use it for `(column = value) IS TRUE`. A technician with 5 of 100,000 jobs would then have the company's whole table read for each list and count. In a WHERE the words change nothing; only `isOwnRecord` (18691) needs them. Take them out there and put a plan and a time for 100,000 rows in the record. The record says nothing on speed today. To be measured: I ran nothing.
2. A workflow that may read a type holding a total worked out from the hidden field is not refused. Only the hidden field's own type is looked at (`hidingProblem`).
3. Taking off a role, or giving it all rights, while an entry names it is refused with "Choose a role made of selected permissions". It should say: give the field back first.
4. `previewOwnRecordsOnly` (`surface-composition.ts`) is asked without a company, so a deleted record can read "not visible to you" for somebody who is Technician only in another company.
5. The class comment "Sole application mutation ingress" now stands above `actedOn` (`semantic-operation-gateway.ts:2107`).
6. Giving a SAVED record to somebody else (sight lost by the change of the link) is proven on create only.

## Why the closed list did not catch B2 and B3
It refuses an unknown part only if that part NAMES the field, the type or one of its reads or actions. A part that is attached by its place (an approval inside a stage or an action) names nothing and passes. The rule "a new part nobody has ruled on is refused" is therefore true for one kind of part only. Add one test: every key an action or a stage change can carry has a written answer for "hide" and for "own", and a new key fails until somebody writes one.

## Checked and right
- Hidden: queries, search, sort, filter, view counts, sums, reports, calculated fields, totals on parents (also for a role that reads only the parent), read-back after a save, retried answers, record labels, the map's groups.
- Own: the SQL condition stands before count and page, and lines follow their record. Links give neither name nor ID. Totals, reports, diary, plan, progress and the map's group names are withheld. `#invoke`, previews and linked steps refuse another's record and an unknown ID with the same words.
- Several roles are added up for each company by itself. A role taken away or a missing answer counts as kept. An AI employee, scheduled work and a workflow are held to both sides.
- Customer links, customer mail, papers, workflows and due rules that name the field or type are refused. Import is not offered on own types.
- An app without the choice carries no key. Company B's pins moved only by the new offer and its words.
- Older controls (COST-HIDDEN-1, TOTALS-SHOWN-1) point at new text with the same meaning; none became weaker.

## Controls
The 12 new ones were read; each removes real text and fails for the reason it names. None covers approvals, a type with a calendar, or speed. That each `original` occurs once in its file was not counted.

## For the join (BATCH-270, after BATCH-269)
- **Reader number.** 219 is taken by BATCH-269. Give this packet a new one after 222: `ROLE_READS_QUERY_READER`, `reader-rungs.ts`, the maximum in `line-host.test.ts`. No migration here. Pack the shards again; run the pins and the pair list again.
- **staff_part_waits, staff_member_closed_part, onNoForm: none of them is changed.** `staff_part_waits` appears only in the lane's record. The kind stands in `STAFF_KINDS_AFTER_OWN_REVIEW`, so it is closed in the real sign-in. Keep 0295's text as it is. This row and those of the other pieces must all stay in `staff-review-kinds.ts` and `staff-kind-fields.json`.
- **HISTORY-1.** `changeHistories` names a type, so the closed list decides on it: write that decision down for hide and for own. Its record read goes through the gateway, so another's record gives no history. But the changes come straight from the table and are cut by `readableOf` (`record-changes-read.ts:771`), which counts links as always readable. (a) A hidden field, and what is worked out from it, must give neither old nor new value; test with a value changed BEFORE it was hidden. (b) A link to another's record must give no name or ID, old or new. (c) A job that was Ana's and is Ben's now: decide whether Ben reads the older changes.
- **ROLE-CHOICES-1.** `current-policy.ts` there makes `granted`, the rows without the mark. `rolesIn(result.rows)` must become `rolesIn(granted)`. Otherwise a role that has only a tick counts as a role that reads the type, and lifts the restriction. "Opens files" and "Report figures" must stand below this packet's rule: a file on another's job is not opened by its ID, and a hidden field gets no report right. Both join in `semantic-query-gateway.ts`: test one person with both.
- **APPROVE-BY-AMOUNT-1.** Its `approval.amount` names a field, so hide refuses it by name: test it. An amount that is an order's total, or a total of lines with a hidden price, needs its own test. "Whoever may not read the amount" must also ask the hidden fields. Each step is a request of its own, so B2 and B3 hold for every step.
- **CREDIT-LIMIT-2.** Its text gives three figures over ALL records of a customer to whoever may read the types. For a role that sees its own only, or from which the amount is hidden, it must say only that the limit is reached. Its test "may read the type" is not enough.
- **LOOKUP-KEEP-1.** A starting value copies a field of a linked record. Hiding the source must take the copy along or refuse it, and nothing may be copied from another's record. Its save asks what is not shown: pass the companies into `emptiedUnseen`, and keep both sets (agreed prices, hidden fields).
- **NUMBER-OWN-1.** "Give numbers" goes over all records of a type: refuse it for a role that sees its own only, or let it count only those. A hidden number field must not be told by the page or by `record-labels.ts`.
- **BUY-FROM-LIST-1.** `ordersInto` stands in a list and names fields: refused by the closed list, keep it so. `buying-orders.ts` reads tables beside the gateway: its "on order" must show no own type's records to somebody who sees only their own.
- **SALES-TAX-T2.** Built-in records only, no company type or role entry: nothing to add.
- **BATCH-269.** Links that last a number of days: a customer link is refused beside both choices already; test that the new key changes nothing. Prepaid costs: the months stand on open items, refused beside own; a new key that names a field must be refused beside hide.
- `semantic-operation-gateway.ts`, `module-runtime-interpreter.ts` and `serving-gateways.ts` are changed by four or more pieces: read the joined text of `#requireOwn` and of the hidden-field refusal, not only the conflicts.

## Not verified
No test, control, compile or query plan was run. The join notes come from the other branches' records and file lists and from short looks at HISTORY-1 and ROLE-CHOICES-1, not from a review of them. Part 3 (a price made of a cost, by a tick) is declared not built and was not judged.
