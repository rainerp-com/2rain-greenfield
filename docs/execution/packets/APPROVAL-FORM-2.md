# APPROVAL-FORM-2 — an approval of a move goes live by clicking

Status: PARTIAL (slices 1 and 2 green in lane; slice 3, the three-person journey, and the controls are still running)
CI tier: pending full
Lane 2026-12-22, `packet/APPROVAL-FORM-2` from `packet/BATCH-251L`, joined with OWNER-REPAIR-1 and APPROVAL-FORM-1. Design: `designs/APPROVAL-ADMIT-1.md` (branch `claude/design-APPROVAL-ADMIT-1`), section 4, slices 1 to 3. Critical: migration 0223 (provisional number).

## Start (what exists, what is missing, the slice)
- Exists: the approval engine and named approver (0222); the form up to a saved draft (APPROVAL-FORM-1); asking on the record page (OWNER-REPAIR-1).
- Missing: staff review refused every change without storage except a staff role (`customization-service.ts`, 0217 `staff_release_terms`), so an approval could not be sent.
- Slice built: a named list with an exact shape per kind, "Send for review" on the form, and the journey with three people.
- Left: slice 4 (on, off, on again) and the follow-ups below.

## Built
1. **Gate.** Migration 0223: `staff_reviewable_without_storage` (a staff role; `requireApproval` of a move with only the settings the reviewer is told) and `staff_release_terms` restated from 0217 with two edits. No table, permission or grant.
2. **Replay.** The staff worker rebuilds the change with the form's own function from the live design and requires the same bytes (`matchesMoveApproval`). Entered values, edits, a line's own moves and a move the form does not offer are refused with `KIND_NOT_ADMITTED`.
3. **Owner seat (rule 5).** A change that takes an approval off, or names who approves, is shown, signed and applied only while its author holds the owner seat.
4. **Form.** Its own review token and "Send for review". A refused save shows the service's sentence. An approval that also collects values cannot be taken off here.

## Questions the owner may still change (neither blocks)
- **OWNER 1.** Who may take an approval off or change who approves? Built: (a) an owner writes the change and it is approved as any design. (b) Anybody who may write designs, with a second person. (c) An owner must be the one who approves it; a company with one owner and a second approver could then never take one off.
- **OWNER 2.** May "the asker may also decide" be offered on this form? Built: yes, kept. It makes an approval a note rather than a check; the design's reviewer reads the sentence.

## Found
- No fourth gate waits behind the three the design names: the service test runs request, worker, decision and go-live for on, role named and off.
- An approval of a **built-in** move compiles only where the platform already declares its Approve right ("Release order"). Elsewhere ("Mark ready") saving is refused by the compiler, though the form offers the move. APPROVAL-FORM-1's record says built-in moves work. Visible, not silent; follow-up.
- One address may send 30 sign-in and decision requests in 15 minutes. The journey needs 49, so the owner goes on at a second computer with a spare passkey (OWNER-REPAIR-1 gap 8).

## Follow-ups
Slice 4: the same approval put back is refused, "already recorded under a different parent". Approval of edits and of line moves. Entered values. Hide built-in moves that cannot compile. SHARED-LISTS-1: the approver gets the record's address from the owner. A role that lists a retired Approve right on the role form was not looked at.
