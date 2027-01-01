# PEOPLE-1 — warn before the last approver leaves

Status: BUILT for an isolated check. The real sign-in stays closed.
CI tier: pull request

An owner about to remove a role sees which work could be left waiting.
For example, nobody else in East can approve “Send”. A person at West
cannot cover it. The warning stays on Staff and Decisions until somebody
in East can approve. The owner may still continue with the passkey.

## What changes today

The warning appears only in the proof. No production login, installer
setting, database grant, table, migration, installer package or route
changes. The account decision, proof, digest and rights remain the same.
Opening needs a separately authorized reader and a separate change.
The ordinary role check leaves any sole-owner exception to the approval.

## Who may do what

- An owner reviews a role change on Decisions or a departure on Staff.
  The departure also requires the existing right to manage that account.
- Only the identity handler may attach these words to a reviewed action.
  The role, prior version, revision and rights come from the reviewed terms.
- Only an approved source can supply the full list of companies, their
  labels and visibility rules. Only the isolated test supplies it today.
  The read checks the owner, live release, fence and policy version.
- The same set-up checker runs separately for each company. The thread
  gets anonymous seats with their held rights. There are no person names,
  logins or account IDs in its input. No staff result goes into the cache.
- Only the readable findings come back to the owner. A stale, failed or
  late check gives no assurance and cannot stop a decision.

## Evidence

The test creates its own Quote and requires a second person for Approve.
It assigns and removes the role by the usual signed staff decisions. The
accounts, company label, transport, passkey and deactivation are fixtures.
The warning disappears when another person takes over. With two owners,
an old version of the named role cannot borrow the right to approve from
the owner's seat. A current version with that right clears the warning.

- Run the isolated PostgreSQL file `test/postgres/staff-people.proof.ts`.
- Exercise the worker in `test/unit/staff-people-check.test.ts`.
  That file, config-roads and general-blocks passed locally, 18 tests.
  The two-owner case failed for the old role before the repair.
- Five controls in `test/evidence/PEOPLE-1.expected-red.json` cover the
  owner seat, hidden work, company boundary, exact resource and named
  role. All five targets were found on 66ad24cbbb. Hosted results
  belong to the join.

## Integration

Keep the sealed grants beside CHECK-JOIN-2's role choices. A role's
published choices apply only where no exact held version was supplied.
Use the existing generation step to include the new unit test.
