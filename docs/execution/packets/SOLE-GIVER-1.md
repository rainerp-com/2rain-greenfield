# SOLE-GIVER-1 — the only person who can give rights may give themself "Correct … time"

Status: BUILDING
CI tier: pending full
Branch `packet/SOLE-GIVER-1` from `origin/packet/BATCH-277` `774fe8f18`. Critical: rights. Owner's yes of 26 December, exactly this right and this case. Open questions: none.

## Design
**Exists and is reused.** 0118 `staff_membership_authority` (who may give roles; it refuses oneself), the passkey decision with its signed terms and append-only receipt, sealed role versions, the policy epoch lock, SOLE-OWNER-APPROVAL-1's rule for who counts as a second person (active, or getting a new passkey; an invited seat that never enrolled, a closed account and a robot do not), CLOCK-FIX-1's right, still by name only.

**New: migration 0353, no table, no role, no permission.**
- `north_star_internal.staff_time_rights(definition)`: the rights of a design that guard corrections of clocked time and nothing else.
- `north_star_internal.staff_role_givers(t,e,p,company)`: the other people who may give roles in this company, asked of the authority function itself, with their account rows locked.
- `north_star_internal.staff_self_grant_check(...)`: refuses, with a sentence, unless nobody else is in that list, the role holds only those rights, and no other role of the person would be replaced (one person has one company role).
- `platform.staff_self_given(t,e,session)`: for the page. Whether to offer it, and what was given this way: who, when, which role, which company, still held or not. Rows only for a person who may give roles there. EXECUTE for the identity service alone.

**Changes.** `staff_membership_authority` (last text 0118): oneself is refused as before, but for a grant that passes the check. It is asked at the review, at the signature and again when the decision is applied, each time under the epoch lock. `staff_read_decision_receipt` (last text 0208): the person still reads the receipt of what they gave themself after a second person exists. The Decisions page (where the Staff page's roles are given): a button for oneself, the sentence before the yes, the refusals in words; the list on Staff and Decisions. CLOCK-FIX-1's approver text says it.

**Unchanged.** Taking a role away from oneself stays refused. Corrections: reason, old versions, issued invoices.

**Closed in the real sign-in** by the row that is there: "Correct time" itself is closed (`STAFF_KINDS_AFTER_OWN_REVIEW`, `staff_part_waits`), and without that right nothing can be self-given.

**Neighbours.** ONE-SHOP-ROLE-1 and ROLE-PDF-1 add marks to a role; a role with any of them holds more than this right and is refused here without a change.
