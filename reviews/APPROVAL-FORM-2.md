Verdict: ACCEPT
a3be55b443540dce083810c802e2237e7b3b29d3

Reviewed by reading only; nothing was run. The packet's own commits after the two joins (`ab53e5d41`..tip; the last commit is one record line), the hand-made part of both
joins, the design APPROVAL-ADMIT-1, and migrations 0119, 0207, 0209, 0217 and 0222 where this packet leans on them. OWNER-REPAIR-1 has its own review; I read APPROVAL-FORM-1 only
where this packet uses it (it has no review of its own that I could find).
I found no silent defect of medium or higher severity. Two things should be fixed (S1, S2). The joins are the real danger (J1, J2).

## The questions asked

1. **Who may name or change the approver: only an owner's design, approved like any other.**
   - A lone `requireApproval` passes the worker's rebuild (`matchesMoveApproval`: same function as the form, same bytes, a move the form offers) and then the SQL clause in
     `staff_release_terms`. "Off", or any `approver` key, needs the author's `staff-owner` seat now, asked at review, at signing and when the decision is stored (0209, 0207 trigger).
   - A change set cannot carry one past this: on this base only the refund and new-record rebuilds are admitted. The latter's one approval member is a fixed "Open" with no approver.
   - A role change cannot move the approver: the release is refused if the named role loses the Approve or read right, role keys are fixed, and two roles cannot have one label.
2. **The asker deciding their own request.** Page, worker and replay all end in 0222 `move_approval_qualifies`, unchanged here. Refused while another person holds the Approve right,
   unless the design says the asker may decide. One route around it opens through this form: S1. For the DESIGN, 0209 still refuses the author beside a second approver.
3. **Requests already waiting.** Approve and use compare release AND fence, so any go-live or rollback makes a waiting or approved request unusable; it can only be declined or asked again.
   - Approver changed: the new one may decline it. Role emptied: the owner is shown it with the reason, or may decide if nobody else holds the right. Role renamed: nothing changes (key, not label).
   - Roles cannot be archived in this product. Rollback: the older release's rule applies, the fence still rises.
   - Approval taken off: the request vanishes from the page without a word (the record says so). Loud enough, but see N1.
4. **What the approver sees.** The design's reviewer gets the sentence computed from the two releases, not from the request, and every key the shape allows is in a sentence. A record's approver:
   0222 and OWNER-REPAIR-1, untouched; values are hidden from somebody who may not read the record.
5. **The worker.** Rebuilds from the live design, compares canonical bytes, then still runs `#admitChange`, the digest and the reproduce checks. Tampered, other spelling, entered values, edits,
   a line's own move, two moves that read alike: refused. SQL asks the shape again.
6. **Every move the form offers is enforced.** The form offers generic moves only. The state writer refuses an approved edge without an approval used in the same transaction (0119), whoever presses.
   Built-in moves that cannot compile are refused at Save, as the record says.

## Migration 0223, line by line
- `staff_release_terms` compared by diff with 0217: two edits only (list instead of the kind name; the new clause). The 23 hours, no plan, no generation, withdrawn, lapsed, role and by-name rules are kept.
- The helper is IMMUTABLE, not SECURITY DEFINER, has a search_path, is revoked from PUBLIC and granted to nobody. NULL, a non-object and an unknown kind give false. `CREATE OR REPLACE` keeps 0055's REVOKE.
- The clause fails closed: `approver: null` counts as naming one, a missing `x.terms` gives no row. No table, permission, grant, limit or lock changed.

## Should fix (not blocking)

**S1. Taking an approval off takes the Approve right away from the people who had it; putting the same approval back does not return it, and nobody is told.**
`0217:18-81` narrows role holders at go-live; `composeMoveApproval`/`approvalSentences` (`render.ts:2716`) and the form (`component-registry.ts` `approvalForm`) say nothing. The design found it
(section 1, finding C); the record does not mention it.
Scenario: "Open" is approved by Quote desk, Sam is in Quote desk, the owner asks: refused their own request. The owner takes the approval off (live), then puts it on naming Quote desk (live). The settings
and the Staff page look as before, Sam is still in Quote desk. But Sam's sealed role no longer holds "Approve Open", so `move_approval_other_people` counts nobody and the owner may approve
their own request as sole owner. A request from anybody else waits, with 0222's "earlier" reason.
Why not blocking: only an owner's approved design starts it, the owner could also simply remove Sam, and the decision is stored as `sole-owner` naming Sam for 30 days.
Fix: in the "off" sentence (or beside it, as `roleHolders` does for a role) say that the people who may approve now lose that right and must be given the role again if it is put back; one line
on the form after "To name a staff role, do it in three steps": then give the role again to the people who hold it.
Test: on, name, give the role, off, on with the same name: assert what the owner's own request offers, and that the text said so. The journey stops at the saved draft and does not reach this.

**S2. An approval the assistant drafted can become impossible to send, and the page says "permission denied".**
The form writes `requesterMayDecide` only when true and never `required: true` (`draftMoveApproval`). The assistant is told to repeat "requesterMayDecide false" (`ai-draft.ts:650`), so it will often store
`"requesterMayDecide": false`. The form reopens that draft, Preview and Save write other bytes for the same compiled release, so two saved changes name one candidate.
`staff_request_customize_review` (0207) then refuses BOTH with STAFF_REVIEW_UNAVAILABLE, which is not in `NOT_SENT_CODES`: a 403 page. It stays so until something else goes live. Nothing wrong goes live,
but it breaks "the assistant can draft what the form can", and the words are untrue.
Fix: store one spelling (drop `required: true` and `requesterMayDecide: false` for this kind before it is recorded, on every channel).
Test: assistant draft with `false`, then the form's Preview, Save, Send: requested, one row.

## Notes
- N1. `owner-clicks-approval-people` comment "its page says what became of the request" is not true and only printed by `t.diagnostic`. Correct the comment, or assert the silence the record admits.
- N2. The Decisions title "Approval of Open: now needed" leaves out the record type; two types with "Open" read alike in the list. The sentence below names it.
- N3. "Ask another person to review this change." is shown to a sole owner too, who will approve it alone. Same words as the role form.
- N4. The step list on the form does not say the role also needs "legal_entity read" (the record lists it).
- N5. An approval of a built-in move is offered and then refused at Save in technical words (listed in the record).
- N6. OWNER 1 and OWNER 2 are carried as open questions, not decided. No tax, variance or currency ruling, no industry word in runtime code, no new assistant exception.

## Controls
By script, the `original` text of all 194 controls on files this packet touches occurs exactly once. The nine new ones remove what they name; `journey-beside-browser` says itself that it protects the
test, not the product. The ten re-pointed ones keep the same mutation (three with new surrounding text). No test, limit or timeout was weakened.
Missing: a control for S1 and S2 once fixed.

## Join notes for the integrator (BATCH-253 `6c350416c`)
- **J1. MENU-VISIBILITY-1: a silent loss is possible.** Both packets create `staff_reviewable_without_storage` and both restate `staff_release_terms` from 0217. Run as they are, the second `CREATE FUNCTION` fails
  loudly. If somebody only changes it to `CREATE OR REPLACE`, the later file wins: with the menu's last, the owner-seat and exact-shape clause for approvals is gone and the approval kind is off the list.
  Write ONE final body: the helper with all three kinds, and `staff_release_terms` from THIS packet (it has the extra clause; the menu's has none). Point every control of both packets at the file that runs last,
  then run at least admit-off-needs-owner, admit-approver-needs-owner, admit-approval-shape-sql, menu-review-any-shape red. In `customization-service.ts` keep one list with all three kinds
  (`WITHOUT_STORAGE_REVIEWABLE` and `STAFF_REVIEWABLE_WITHOUT_STORAGE` are the same thing); both packets re-pointed `storage-change-prepared-without-storage` to different text. ADR-0081 clashes: keep both.
- **J2. STAFF-PUBLISH-SET-1: do not let an approval into a set.** The SQL clause looks at the top kind only; a `changeSet` holding `requireApproval` would skip the owner seat and the shape. Today
  `matchesStaffDesign` refuses it. That packet's review asks for one shared list (its J1): if `matchesMoveApproval` is moved into that shared matcher, "off" and "name the approver" enter sets
  and rule 5 is lost silently. Keep the approval branch only in the worker's single-change path and add a test: a set holding an approval that is off, or names a role, is refused.
  If approvals are ever wanted in sets, the SQL clause must read every member first.
- **J3. SIGNED-MOVE-1.** Also takes 0223. One move may carry both a signature rule and an approval; neither packet tests that. By reading it is safe (both must hold, a refusal rolls the used approval back), but the
  generated PDF counts as an attachment of the record, and attachments are part of what an approval covers (0119, X7). So approve first, then make the PDF: the approval no longer fits. Sign first, then ask.
  Add one test of both on one move and put the order in words.
- **J4. BATCH-253 itself.** 0223 to 0228 are taken: use the next free number, rename in the manifests, regenerate the snapshot. Shards 184, 189, 190 and 191 are all in use there
  (labour-cost, unit-stock-costs, starter-install, owner-clicks-unit-stock, owner-clicks-rental). APPROVAL-FORM-1 is not on that branch and comes in with this one.
  Code clashes: imports in `customization-service.ts`; `component-registry.ts` and `surface-runtime.ts` (keep `approval` beside `design`, `starter`, `proposed` in the `own` list, the "previews no field"
  condition and the `(!reads.preview || ...)` dispatch, else an approval's Save falls through to the field form). In `app-server.ts` `previewApprovalReview` must stay in `lineControlNames`. The button count in `learn-tour` is a sum. The worker's change-set branch there admits four more rebuilds; none holds an approver.
- J5. LINKED-STEP-MOVE-2 (in 253): a move that also does a linked step may not need an approval. The form still offers it and Save refuses; check the words. Its new `approvalSentences` must stay exported.

## Not verified
No test, control, compile or snapshot was run; the 253 joins were only tried in memory. S1 and S2 are read from code, not reproduced (S2 relies on both spellings compiling to one release root, as the service's own comment on "a second spelling" says). I did not check that the schema snapshot is exact, nor how a retired
Approve right reads on the role form.
