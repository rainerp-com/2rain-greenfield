Verdict: ACCEPT
5a9a29b991b0a95c7bc087bd3d3314060d27b63d

# Closing round
Read: only the changes since be94aed82, through git; no test was run. **Blocking: none.**

| Point | State | Where |
|---|---|---|
| 1. All roles together decide | done | `runtime/src/role-reads.ts`, `pricesShownToRoles`: the price is shown only when every mark-up field of its rule, now and of older rules, is hidden from this person in the company of the read. Tested with a second role that reads the mark-ups: no 32.00, and back when that role goes. The page says why (`surface-runtime.ts`, `withheldFieldsNote`) |
| 2. One own link does not lift for another | done | same file, `rolesShowPrice`: all roles must have the very same link. Tested with Technician and Planner; the control follows |
| 3. The two sentences to the approver | done | `customization/src/role-read-words.ts`: a price that ever started from the cost itself stays hidden; requests on the records of others do not reach this role, somebody else must decide them |
| 4. Workflow approvals | done | `serving-gateways.ts`, `readStep`, asks the same questions; `apps/web/src/workflow-approvals.ts` refuses the yes, and for somebody else's record also Decline. It asks at each reading, so a request from before the choice is covered. The summary goes too, as it may name the value |

## New, none blocking
1. **A price can stay hidden from everybody although the tick is on.** `markUpsOf` counts the mark-up tables of OLDER rules too, but the tick hides only the table of today's rule, and `fieldsHiddenFromRoles` answers only for fields that stand in some role's entry. Example: the price once used the table "Mark-ups 2025", now "Mark-ups 2026"; the company then ticks the price for Technician, who has no right to read the old table at all. The old fields count as "seen", so no technician gets the 32.00, and the page gives a reason that is not true ("somebody who also sees the mark-up"). Too little is shown, never too much. Cure: a mark-up field counts as unseen also when none of the person's roles reads its type; and let the approver read that the old table must be hidden too where the role does read it. Until then the company can hide the old table's two fields from that role by hand.
2. **The record contradicts the code.** Under Limits it still says that a second role with the mark-up table shows both, and that the workflow page prints the whole input. Both are cured. Status still says BUILDING.
3. The way from the page to `readStep` (`app-server.ts`) is tested on neither side: the unit test hands in its own question, the PostgreSQL test calls `readStep` directly. If that argument fell out, nothing would turn red. One test through the page.
4. A waiting workflow step that CREATES a record for somebody else is not asked whose it will be. Only possible for one that waited from before the choice.

## Looked for and not found
Another service that decides an approval: there are two, both ask now, and the workflow list has no upper limit past which a request would go unasked. A request nobody can decide: whoever sees the value and holds the right still can, and Decline stays for the others; the approver is told so. An older test or control made weaker: none; one control was moved to the new text, stricter than before. Somebody with the right to see costs loses nothing, the question is not asked for them.

Round 2 read: the changes since 65a5b607d, through git only; no test was run. One later commit on the branch (9c1869aba) changes only the lane's control file.

## Blocking (round 2, at be94aed82)
None. B1, B2 and B3 of round 1 are cured, each with a test on PostgreSQL and a control.

## To know first: part 3 IS in this commit
The order for this round and the lane's own record ("Not built") say that the selling price shown by a tick waits. It does not: c6e9d563a built it, and the branch has merged all of LOOKUP-KEEP-1 (up to 8e7d13aa1). So READ-SCOPE-1 can no longer be joined without LOOKUP-KEEP-1. Parts 1 and 2 are accepted on their own. I read the whole change of part 3 too; no blocking fault, points 2 to 4 below.

# Round 2

## The points of round 1
| Point | State | Where |
|---|---|---|
| B1, the calendar's right | done | `runtime/src/role-reads.ts:127` asks `pinnedRecordReadQuery`. A type without such a read is refused in Customize, so nobody is hidden from by accident. Both role combinations are tested |
| B2, cards and history | done | `serving-gateways.ts:492-515`: the value leaves the ANSWER, in list and history, judged in the record's company; if the question fails, every guarded value goes. The card says "not shown for your role" |
| B2, a proposal that names a hidden field | done | `move-approval-service.ts:357` (`#requireSeen`), called at 786 and 911, with the words of a normal save, right or wrong |
| B2, the yes | done | no Approve on the card; a sent one answers `valueHidden` (`serving-gateways.ts:601`); Decline works; the sentence says who can |
| B3, approvals and own records | done, by the second way | approvals stay possible. Request, proposal, list, history and decision ask whose record it is. Another's job and an ID that does not exist answer alike on every door (tested, five doors and both decisions) |
| New parts attached by their place | done | `canonical-model/src/role-reads.ts:138` rules on every key of an action and of a stage change; a test takes the keys from the language itself, and an unknown one is refused for both choices |
| 1. Speed | done | `IS TRUE` is gone from the condition and kept in `isOwnRecord`. A test with 100,000 jobs allows fewer than 1,000 rows read, his lines too; a control puts `IS TRUE` back. The time is only printed; put it in the record |
| 2. Workflow that reads a total of the hidden field | done | `role-reads.ts:778`, every type that holds a value worked out from it |
| 3. Taking off a role with an entry | done | the words say: give that back first |
| 4. Company for "not visible to you" | done | `surface-composition.ts:816` passes the company |
| 5. Class comment | done | |
| 6. Giving a saved record away | done | tested: the answer is empty, and the record is gone for him and there for her |

## New points, none blocking
1. **The record is out of date, and it is the record of a rights packet.** It still says: part 3 not built; approvals refused beside own records; query reader 219 (the code says 221); reports and other limits as before round 2. Correct it before "BUILT", with the time of the 100,000 test.
2. **Part 3: two roles together tell the cost.** The mark-up is hidden from the role with the tick only. Ben is Technician (sees the price 32.00) and has a second role that reads the mark-ups (60 %) without the right to see costs. He sees both, and 32.00 / 1.6 = 20.00, a cost neither role shows. The approver reads both halves of this (rights add up; "somebody who hears the mark-up can work the cost out"), so it is not silent. Small cure in `pricesShownToRoles` (`runtime/src/role-reads.ts:266`): do not show the price to a person who sees one of its mark-up fields and may not see the cost.
3. **Part 3: two "own records" roles with different links.** `rolesShowPrice` (`role-reads.ts:260`) asks only that every role sees its own records, not that they use the same link. A role shown the price on jobs where Ben is Technician also shows it on jobs where he is Planner. `fieldsHiddenFromRoles` in the same file compares the link; do the same here.
4. **Part 3: a price that once was a plain copy of the cost** stays hidden although the tick is on. That is right, but the approver reads "sees the price" and no word says otherwise. One sentence when such an older rule exists.
5. Somebody who approves and sees only their own records no longer gets requests on others' records. That follows from the choice, but the approver's text says only "nothing can be done with another one". Add: requests for approval on others' records do not reach this role either; somebody else must be able to decide them.
6. The list of approvals asks for each record one after the other whose it is. Only in apps with the choice; with hundreds of waiting requests it will be felt.

## Looked for and not found
- No other door found that shows a hidden field or another's record: the only service that lists approvals is composed once, with the question. Linked steps, buttons, papers, mail and customer links stay refused beside own records. A field worked out from a value that started from a hidden one follows it, also after the rule was taken off (tested).
- Sorting by, filtering on or searching for the cost, the mark-up or the note of where a price came from is refused alike in both directions, or finds nothing.
- A hidden field is not emptied: not by a save, nor by a proposal, now judged in the record's own company.
- No way from one company to another: what is remembered between reads hangs on the release and on the prices shown, never on a person or company.
- Company B: no key, same release.
- Older tests and controls: four older controls point at the new text with the same meaning. Nobody made a test weaker. One rule became stricter: who does not see ANY value of a request cannot approve it (before: only when it was emptied). Its sentence and tests follow, as ordered.
- The 15 new controls each remove the protection they name. That each text occurs once was not counted.

## Checked in round 1 and still right
Hidden fields leave queries, search, sort, filter, counts, sums, reports, totals on parents and read-backs. The own condition stands in the SQL before count and page; lines follow. Links give neither name nor ID. Roles add up company by company; unknown counts as kept; an AI employee, scheduled work and a workflow are held to both sides. An app without the choice carries no key.

# For the join (BATCH-270, after BATCH-269)
- **Order.** Join LOOKUP-KEEP-1 and READ-SCOPE-1 as one: this branch holds both. If LOOKUP-KEEP-1 gets later commits, merge them here first.
- **One `asRead`.** It is one already (`serving-gateways.ts:492`): it withholds what either packet hides, with the request's company. Keep this version and not LOOKUP-KEEP-1's. Any new caller of `decide` or `applyChange` needs the same check.
- **Workflow approvals pass by it (cured since, see Closing round).** `apps/web/src/workflow-approvals.ts` is another service: it hides all when the record may not be read, and otherwise prints the whole input. Beside a hidden field or own records Customize refuses such a workflow, but a request that waits from BEFORE the choice, or one that sets a guarded price, would still show the value. Send it through `asRead` and the question of whose record it is, no yes to an unseen value, one test for each.
- **Part 3 needs no further piece after the join**, only points 2 to 4 above. It gets its first full CI there.
- **Reader number (done: 223).** 221 here is CREDIT-LIMIT-2's too, and 222 is BUY-FROM-LIST-1's: take 223 (`role-reads-schema.ts:70`, `reader-rungs.ts`, `line-host.test.ts`). No migration. Pack the shards again (up to 367 here), run pins and pair list again.
- **staff_part_waits, staff_member_closed_part, onNoForm** are not changed; keep 0295's text. Both kinds stand in `STAFF_KINDS_AFTER_OWN_REVIEW`: closed in the real sign-in.
- **HISTORY-1. Correction to round 1: the closed list does NOT catch it for hidden fields.** `changeHistories` names a type and no field, and the check for hiding looks for fields. So its own read must take hidden fields out: `readableOf` (`record-changes-read.ts:771`) must ask `fieldsWithheldFrom` with the company, for old and new values, also for a value changed before it was hidden. Links are always readable there: a link to another's record must give no name or ID. Decide whether Ben reads the changes from when his job was Ana's. For own records the list refuses it until somebody rules on it.
- The same for **any new part that names only a type** and then shows its fields: rule on it by hand, or let the hiding check look at types too.
- **ROLE-CHOICES-1.** `rolesIn(result.rows)` in `current-policy.ts` must become `rolesIn(granted)`, or a role with only a tick lifts a restriction. Test one person with a tick for files or report figures and a restriction.
- **APPROVE-BY-AMOUNT-1.** New keys inside an approval are not seen by the list of keys (it rules on `approval` as a whole): `amount.fieldId` is found by name, an order's total or a total of lines is not. "May not read the amount" must ask `fieldsWithheldFrom`. Every step must pass `asRead` and `#requireSeen`.
- **CREDIT-LIMIT-2.** Its three figures add up all records of a customer. To somebody who sees only their own, or not the amount, say only that the limit is reached. Any new key of an action or stage change needs its row in `ACTION_KEYS` or `STAGE_CHANGE_KEYS`; the test asks for it.
- **NUMBER-OWN-1.** "Give numbers" goes over all records of a type: refuse it to who sees only their own. A hidden number must not be told by the page or `record-labels.ts`.
- **BUY-FROM-LIST-1.** `ordersInto` stays refused beside a hidden field it names; `buying-orders.ts` reads beside the gateway, so its "on order" must tell nobody of others' records.
- **SALES-TAX-T2:** nothing to add. **BATCH-269:** customer links that last some days are refused as before; prepaid costs stand on open items, refused beside own records; a new key that names a field must be refused beside a hidden one.
- Read the joined text of `#requireOwn`, `#requireSeen`, `asRead` and `fieldsWithheldFrom`, not only the conflicts.

## Not verified
No test, control, compile or query plan was run. LOOKUP-KEEP-1 itself was not reviewed here, only the merges with it. The join notes rest mostly on the other branches' records and file lists.
