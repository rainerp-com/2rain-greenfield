Verdict: ACCEPT
80cc687ae81c21288baacf6a003670cac8b2f9b2

Round 2. Reviewed by reading only; nothing was run. Read: the seven commits after the two joins (`903aa8d0c`..`80cc687ae`), the renumbering commit `03147f4ae`, what the join
with BATCH-253 (`69dc90fed`) resolved by hand, and migrations 0119, 0217, 0222, 0231 and 0232 in full where they touch this. The join with older-controls-254 (`7aca858d8`) changed nothing by hand.
No silent defect of medium or higher severity. S1 and S2 are closed as ruled. Six small notes below; N1 and N2 are wrong sentences and worth one short commit.

## S1: closed at the cause
- 0232 puts the new condition in `move_approval_qualifies`. Deciding, applying a proposed change, using an approval, the review text and both lists all ask that one function.
  So the page, the assistant, a direct request and an older ERP process get the same answer. The runtime roles can still not call it, or the new helper, directly.
- The helper finds the role by its key, not its version (`staff-business:<key>:<version>`), so a person moved to a narrower version by "off" (0217) still counts. People are counted as 0222 counts them:
  active, or re-enrolling; never an AI employee or an automation. Company scope is the same as in `move_approval_named`.
- Both ruled routes are tested: off and on, and a role given before it could approve. The page names the person and both ways out, and the test walks both ways out to an approval that is used.
- An owner's own approval already given but not used stops counting when somebody stands in the role; the move is refused.
- One neighbouring route stays open by the ruling's own words: see N3.

## S2: closed at the cause
- `recordedApprovals` runs in `#draft`, the one place every channel's change is recorded, for a single change and for each member of a set. It drops only `required: true` and `requesterMayDecide: false`.
  Both mean the same as leaving them out (`apply/approval.ts` 124 and 220). `argumentFields`, `whileIn`, `approver`, `requesterMayDecide: true` and `required: false` are kept.
- An older draft with `requesterMayDecide: false` is found by a second digest on Save, sent, and rebuilt by the worker (`storedAs`). `true` never passes for `false`. Stored bytes are still checked against their digest.
- Stored changes are never rewritten, so live designs and upgrades replay as before. The only approvals written by code (`composition-root.ts` 220, the linked document's fixed "Open") are unaffected.

## The other questions
1. **Can anybody now approve their own request, or without the named role?** No new way. 0232 only removes a yes. With no role named, the asker is still refused unless the design says otherwise.
2. **Design changed or approver removed between asking and approving.** Decide and use compare release and fence, and ask the rule again at that moment. Unchanged.
3. **Two approvals at once.** The policy epoch and every staff account are held for share, then the request is locked for update; the second press reads the decided row and gets "already decided".
   The new helper reads only what those locks already hold (memberships and roles move the epoch by trigger, 0025). "Off" replaces a membership in one transaction, so there is no moment without one.
4. **Migrations, compared by script with the last definitions after batch 253.**
   - 0232 `move_approval_qualifies` against 0222: one added condition. `move_approval_worklist` against 0222: only the `another` clause. No other migration restates either.
   - 0231 `staff_release_terms` against 0217: the two edits already reviewed; the file is byte for byte the old 0223. Batch 253 does not restate it.
   - `CREATE OR REPLACE` with the same signatures keeps the REVOKE and the grant to the module role. The new helper is SECURITY DEFINER with a fixed search_path and revoked from PUBLIC. No table, grant, permission or new lock.
   - Waiting requests keep their rows. A tenant whose owner was relying on the old gap sees the request wait, with the person's name.
5. **Batch 253's `owner-clicks-repair.test.ts`** is identical to batch 253. The helpers only gained functions; `tick` also finds radio buttons. Every guard, form and button of both sides is still there in
   `component-registry.ts`, `surface-runtime.ts` and `customization-service.ts` (approval kept in the `own` list, the "previews no field" condition and its own dispatch).

## Notes, not blocking
- **N1. A false sentence, new here** (`record-approvals.ts`, `another`). The page says "someone else is in the role that approves now" whenever nobody can decide. When the role is empty that is untrue.
  Example: "Quote lead" is empty, the owner approves alone, then Ana gets "Admin", which also may approve. The page reads: "someone else is in the role that approves now ... Nobody can approve this now: no one in Acme holds
  “Quote lead”." Before this commit it said, correctly, that someone else holds the right. Fix: use the new words only when `nobody.because` is not `empty`. Test: that pair in `named-approver.test.ts`.
- **N2. The form sends people to the wrong page.** "Last, on Staff, give the role again": the Staff page (`/staff`) has no role control. Roles are given on Decisions, "Assign company staff role". Say Decisions.
- **N3. The same accident through another role.** "Quote lead" is named but empty; Ana may approve through "Admin", so the owner is refused (0222, any route). After off, on and naming "Quote lead" again, Ana's version of
  "Admin" has lost the right too, she is not in the named role, and the owner approves alone. This follows the ruling (it speaks of the named role), the "off" sentence says everyone but the owner loses the right,
  and the decision lists Ana for 30 days. I do not ask for a change; the owner should know.
- **N4.** The record says an old draft that spells `required: true` "must be composed again". Composing it again makes the second spelling, and `staff_request_customize_review` (0207:155) then refuses both until something
  else goes live. Loud, old drafts only. Correct the sentence, or let `olderApprovalSpelling` cover it.
- **N5.** When a colleague who stands in the role by an old version asks, the owner may no longer decide it, although the owner is a real second person. Tighter than needed, visible, the page gives a way out. As ruled.
- **N6. The schema snapshot** swaps the two `platform.attest_booking_approval` overloads (six places) for no reason but the sandbox's sort order. The drift check compares the text exactly, and batches 251, 253 and main have the other
  order, so expect it red on GitHub. Regenerate it with the project's own database image. It fails loudly.

## Controls
- By script: 259 controls sit on files this branch changes; every `original` occurs exactly once. No control was dropped and no name is used twice.
- The six new ones remove what they name, and the declared failure is the first assertion that breaks: `sole-owner-while-role-stands`, `approval-default-never-stored`, `older-approval-draft-found-again`,
  `form-only-readable-types`, `form-needs-author-grant`, `off-says-who-loses-the-right`.
- Re-pointed to 0232: same mutation, new file; `other-people-by-any-route` leaves the new condition in place, as it should.
- `own-request-while-another-could` lost one declared failure and changed the other. That is right: for a person in the role, two protections now refuse, and the any-route case still proves this one alone.
- Missing: nothing removes the new worklist clause. Without it the page would say "Olive Owner may no longer approve it" and `named-approver-standing` would fail, but no control says so.
- No test, limit or timeout was weakened. The changes to older tests (price lists, imports, script stripping) come from older-controls-254. `learn-tour` reads a narrower part of the file because the merge moved the marker.

## Join notes for the integrator
- **BATCH-254 (`246da694c`)** already holds 0231 (part returns) and shards 203 to 206. Renumber both migrations here in this order, and shards 203 to 205; re-point every control named in the record.
- **MENU-VISIBILITY-1 (`eb23f5e7e`)**: as J1 of round 1, still true. Both create `staff_reviewable_without_storage` and restate `staff_release_terms`. Two `CREATE FUNCTION` fail loudly; changing the second to `CREATE OR REPLACE`
  loses rules silently. One final body: three kinds in the helper, and `staff_release_terms` from THIS branch (it has the owner-seat clause). One TypeScript list with three kinds. Then run admit-off-needs-owner,
  admit-approver-needs-owner, admit-approval-shape-sql and the menu's shape control red.
- **STAFF-PUBLISH-SET-1 (`0fad12c42`)**: `matchesStaffDesign` refuses an approval inside a set today. Keep it so: the owner-seat clause reads only the top change, so a set holding "off" or a named role would pass it.
  Add a test that such a set is refused. In `#draft` keep both additions: `recordedApprovals` first, then the check that only the Builder makes sets.
- **SIGNED-MOVE-1 (`9a8c86da4`)**: a move may carry a signature rule and an approval. It refuses the pair only when the approval collects values, which this form never writes, so the form can create the pair. By reading both must hold.
  The signed PDF is an attachment and an approval covers attachments (0119), so print and sign first, then ask; the other order makes the approval stale. Needs one test of both on one move, and the order in words.
  `ai-draft.ts` and `render.ts` clash in text only.
- **DOC-GRANTS-1 (`cc2ab43ba`)**: restates `staff_owner_seat_sync`, still add-only, so the owner keeps the Approve right after "off", which S1's reasoning needs. No shared SQL. `render.ts` and the snapshot clash; keep both sets of sentences.
- None of these four, nor BATCH-254, restates a `move_approval_*` function. Whoever does so later must start from 0232, not 0222.

## Not verified
Nothing was run: no test, control, compile or snapshot. The ten controls re-pointed to 0231 were not run by the lane after the renumbering either (the record says so). Full CI has not run on this tip.
