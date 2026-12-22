Verdict: ACCEPT
db197b75b28d7ac9dbeea12067f29bd86984eedd

Reviewed by reading only; nothing was run. The packet is `e63716c48..db197b75b` (8 commits). Its code was read as it stands at the tip of `packet/APPROVAL-FORM-2`,
a3be55b443540dce083810c802e2237e7b3b29d3, because that is what lands. APPROVAL-FORM-2's own additions (0223, the worker's replay, "Send for review") have their own review.
I found no silent defect of medium or higher severity. S1 is real and easier to reach than the APPROVAL-FORM-2 review says; it should be fixed before the form is given to an owner.

## The questions asked

1. **Offers, saves and shows what the server enforces: yes.**
   - The form, the preview, the save and the worker all build the change with one function (`composeMoveApproval`). The preview's sentence is computed from the compiled result, not from the form.
   - The settings shown are read back from the change, and the page refuses (409) if they differ from what was posted (`sameApproval`, `surface-runtime.ts` 2684).
   - Only generic moves are offered. Lines, and two moves that read the same, are left out. A role that may not approve or may not read the record is refused beside the field.
   - Exception: a built-in move that cannot compile is offered and refused at Save. Visible; already listed as a follow-up.
2. **Who can open, save or read it.**
   - Opening and previewing need a signed-in staff session, the live Customize author grant (`ACTIVE_STAFF_DEFINITION_SQL`) and the read of the paired record. Saving asks the grant again in the draft writer.
   - The owner seat is NOT needed to open, preview or save: any Customize author can. It is needed to send "off" or a named approver live (0223). That is APPROVAL-FORM-2's open question OWNER 1, not a leak.
   - A record type whose get query the person may not read is not offered, and a posted one is refused with "Choose a move from the list" before anything is composed.
   - The form names no person. It lists every staff role's label to any author. Nothing about who holds a role.
   - The saved draft filled in is the person's own (`authored_by`), on the live release only.
3. **Hostile values.** Every label, role, move, refusal and sentence passes `escapeHtml`. The post is refused (400) on an unknown need, another asker value, a bad entity ID, a missing role control, a second form's
   controls, or one control too many. An invented role gets the engine's refusal. The save token covers person, tenant, release, fence, record pair and the change itself, and is compared in constant time.
4. **Empty fields.** No move: refused. No role: "anyone who may approve it" on a new approval. On an approval that already names a role it is refused ("take it off first"), so an empty field never widens a live approval.
   "Needs no approval" drops the role and the asker box.
5. **Design changed meanwhile.** Page base, token and draft writer each compare release and fence: 409, nothing saved.

## Finding S1 of the APPROVAL-FORM-2 review, judged from the code

**Confirmed: yes, the owner can then approve their own request alone while another person is still in the named role.** The steps:
1. "Off" retires the Approve right (`apply/approval.ts` `retirePermission`). The role's own list keeps naming it.
2. At go-live, 0217 moves EVERY holder to a version of their role without that right: the named role, any other listed role and roles with all permissions.
3. The owner seat is add-only (0192 `staff_owner_seat_sync`), so the owner keeps the right.
4. "On" with the same role name compiles in ONE step, because the role still lists the right (`selectionHolds`). Nobody is given it back.
5. `move_approval_other_people` (0222) counts holders of the right, not of the role: zero. `move_approval_qualifies` returns `sole-owner` for the owner's own request.

**How likely: certain after every off and on, until the role is given again.** No race and no special data. Two things make it ordinary:
- The form itself sends people there: "To change anything else, take the approval off first." That covers the asker box and going back from a role to "anyone".
  Worst case: "Open" is decided by Quote desk, "the asker too"; Sam is in Quote desk, the owner is not. The owner cannot approve their own request. The owner tightens the rule by clearing the asker box, which means off, then on.
  Now the owner CAN approve their own request alone. The tightening did the opposite of what the page says.
- The same state comes from the form's own three steps when Sam was in Quote desk BEFORE the Approve right was added to it. This the other review does not mention.
  The role form does say "Nobody gains an added permission until an owner assigns this version", once, on another screen. Here the audit row's list of who lost the right is empty, because Sam never had it.

**What the owner is told.** Before: nothing. Their own request shows an ordinary Approve button; the sentence that would name Sam ("holds “Quote desk” from before it could approve this") appears only when nobody can decide.
After: "Approved by the person who asked; nobody else checked it", with Sam's name for 30 days in the off and on case only. I found no page that shows which version of a role a person holds.

**Why I do not block on it.** The rule itself is as decided (ADR-0006, amendment 2026-12-21, counts the right, not the role). Only an owner's approved design starts it, the owner has other plain ways to the same end, and every such
decision is stored and shown as made by the asker alone. It is a check that weakens by accident, not a grant to somebody new.

**Smallest fix, and the one I recommend.**
- (a) Words, no migration, needed at least: in `render.ts` `approvalSentences`, the "no longer needs an approval" sentence should add that everyone but the owner loses the right to approve it when this goes live. `waits` should add
  that people given the role before it could approve, or before the approval was last taken off, must be given it again, and that until then the owner alone may approve, their own requests too. Both reach the form, the draft and the reviewer.
  On the form, add a fourth step after "then name the role here": give the role again to the people who hold it.
- (b) The rule, which closes it: in 0222's `move_approval_qualifies`, `sole-owner` also requires that no other active person is a member of the named role in that company, whatever version of it they hold. The existing "earlier"
  sentence then appears by itself, names Sam and says what to do, and it covers both routes. It only tightens. It is one function in a new migration plus a sentence in ADR-0006, so it needs a ruling.
  The "someone else can approve now" reason in the worklist needs the same condition, or an unused approval would read "may no longer approve it".
- (a) alone tells people; only (b) prevents it. Do not fix it by keeping the right alive after "off": that changes X30's rule and misses the second route.
- Test: name Quote desk, give it to Sam, off, on with the same name; the owner asks. Today the page offers Approve. With (b) it must not, and must name Sam. Repeat with Sam given the role before the right was added.
  Control: remove the new condition.

## Notes, not blocking
- N1. "Choose another role to change only who approves" is untrue where the asker may decide too, unless the asker box is ticked again: it is refused with "take it off first" and shown beside the move, not the box.
  The form does not fill in the live settings. This pushes people into S1. Fill them in when a move is picked, or name the box in the refusal.
- N2. "Only people given that role in the record's company can approve" (`waits`) is not true of Sam above. Fix (a) corrects it.
- N3. Putting an approval on with nobody named says nothing about who holds the new right: at that moment only the owner. The owner's own requests then wait for nobody. Visible, but one sentence would help.
- N4. The box "The person who asks may also decide" does not say "if they hold the named role"; the preview does.
- N5. The saved draft is read without comparing its stored digest, as the role form does. It only fills the form in, and is composed again.
- N6. APPROVAL-FORM-1's record still says STOP and "the page says that the draft cannot be sent yet". Both are out of date once this lands inside APPROVAL-FORM-2; add one line pointing there.
- N7. Agreed with that review's N4 (the role also needs "legal_entity read").

## Controls
- `form-role-picked-is-role-stored`, `form-save-keeps-the-role-shown`: each `original` occurs once in `component-registry.ts` at the landing tip, each removes what it names, and the test compares the change itself. Genuine by reading.
- Missing: nothing tests `staff-approval-draft.ts` for a person who is not the owner. The only runs are the owner's journeys. If the line `if (await readable(ids)) types.push(type)` lost its condition, an author would read the move
  names and approver of a record type they may not open, and no test would fail. Add one service test (an author without that read: the type is absent, and posting it is refused) and its control. Same for the author grant.
- No test, control or limit was weakened. `requireApproval` left the "no form" list because it now has one, with five parity rows. The button counts only grew.
- No industry word in runtime code. No tax, variance or currency ruling taken.

## Join notes
- Nothing beyond the APPROVAL-FORM-2 review's J1 to J5. If fix (b) is taken, `move_approval_qualifies` gets a new last definition: re-point the 0222 controls that name it. `test/unit/named-approver.test.ts` 287 pins the start of the
  `waits` sentence, so append to it rather than reword it.

## Not verified
Nothing was run: no test, control, compile or page. S1 is read from code, not reproduced. That "on" with the same name compiles in one step rests on the compiler rule and on the journey, which took the approval off while the role
still listed the right but put it back without a name. I did not check every staff page for a list of role holders, and I did not judge finding S2.
