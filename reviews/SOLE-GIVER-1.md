Verdict: ACCEPT
b1ca8303df698897ba589e08ce812b2918441288

Read only: base 774fe8f18, `0353_sole_giver.sql`, every changed file under apps and packages, the tests and controls. No test was run by this review.

## Blocking points
None.

## What was traced
- **Any other right.** The role's grants, as they would be written, are compared with what the "Correct ... time" rights alone bring (`staff_self_grant_check`, 0353). A tick, shared names, managing staff or any other permission is one grant more and is refused. A right counts only if it is given by name, guards only the correction of time and no list; the compiler already refuses another action on it (`correctionHolds`, `time-clock.ts`). Holding the role by name does not make somebody an approver either: `move_approval_named` (0300) also wants the deciding right inside that same role.
- **A second giver.** Each other account is asked with 0118's own authority function for this company. Active, or getting a new passkey: counts. Closed, invited without a sign-in, or a robot: does not.
- **At the same moment.** Review, signature and apply each take the policy epoch and then lock every other account, and read again afterwards; apply demands READ COMMITTED. Giving a role needs the same epoch, so nobody becomes a giver in between. A person let in after the signature ends the decision with a receipt of refusal.
- **Another company.** Being alone is judged for the named company; the role is given there only, and the history of one company is not read in another.
- **Taking back.** Nobody takes a role from themself, as before. Another person who may give roles and holds this right can, or a change to the role.
- **The general refusal.** `staff_membership_authority` is 0118's text and `staff_read_decision_receipt` 0208's text, both compared; they differ only in the self case. The other kinds of decision about oneself are untouched. Where the design has no such right, the old refusal stands word for word.
- **A role edited later** is a new version and is not gained.
- **History.** Read from signed decisions and their receipts: who, when, role, company, still held or not. Only the identity service may ask, and it shows it to an owner and to whoever gives roles in that company.
- **A reason** is asked at each correction, as before; giving oneself the role asks for none, and the owner's sentence does not want one.
- **Real sign-in.** "Correct time" itself waits there, and without that right nothing can be self-given.

## Tests owed (none holds the join)
1. On the joined tree: a role with the right to correct time AND `makePapers`, and one with `ownResult`, are both refused for oneself. By the code they are, because both ticks are grants.
2. The same for a role with shared names.

## Join notes
1. Migration 0353 takes the next free number after 278 and 279; the six new controls and five older ones (`owner-self-assign-refusal`, `x42-s2-self-grant`, `x42-s2-manage-staff`, `x42-s2-stale-receipt`, `staff-assign-owner-eligibility`) name the file.
2. No branch of 278, 279 or 280 seen today restates `staff_membership_authority` or `staff_read_decision_receipt`. This packet restates none of `staff_choice_grants`, `staff_part_waits` and `staff_member_closed_part`.
3. A new mark on a role must stay a grant. One that opens something without a grant would pass this check unseen; ONE-SHOP-ROLE-1 and ROLE-PDF-1 both bring grants.
4. READ-LINK-90-1 changes `apps/api/src/staff-identity-http.ts` too, in another place.
5. `CLASSIFIED`, the schema picture and the shards are made anew on the joined text.

## Filed
- `staff_has_role` wants an active account, so a second OWNER who is getting a new passkey would not be counted, although claim 2 says so. Not reachable today: the installer seats one owner and nothing gives a second seat. If a second seat ever comes, this must change first.
- With an owner and one Admin, the page says "ask them to give you this role", but an Admin does not hold the right and is refused by the ceiling. The way out stands in the record's limits, not on the page.
- An owner can take the second giver's role away, give themself this one and give the other back. Each step stands in the decisions; the history line does not name the person removed, as SOLE-OWNER-APPROVAL-1 does.
- If the answer of a committed decision is lost and a second giver appears before it is asked for again, the repeat is refused although the role was given.
- An enrolment and this decision at one moment can end in a database deadlock, in which one of the two fails and nobody gains anything; SOLE-OWNER-APPROVAL-1 has the same shape.
- The pages name the company by its ID.
