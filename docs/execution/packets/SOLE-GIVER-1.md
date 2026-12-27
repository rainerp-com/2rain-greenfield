# SOLE-GIVER-1 — the only person who can give rights may give themself "Correct … time"

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SOLE-GIVER-1` from `origin/packet/BATCH-277` `774fe8f18`. Critical: rights. Owner's yes of 26 December, exactly this right and this case. Open questions: none.

## Claims
1. A person who may give roles, and is the only one of the company who may, can give themself a role that holds rights to correct clocked time and nothing else. The database asks at the review, at the signature and when the decision is applied, each time under the epoch lock and with every other account locked.
2. Who counts as a second person is SOLE-OWNER-APPROVAL-1's rule: active, or getting a new passkey. Not a closed account, not an invited seat nobody signed in to, not a robot. "May give roles" is 0118's own authority function, asked for each.
3. Refused in words: a second person can give rights; the role holds anything else ("In Customize, make a role with only that right, make it live, and give yourself that one"); the role would take the place of another role the person has there. Taking a role from oneself stays refused.
4. Before the yes: "You are the only one who can give rights here. This is written in the history."
5. The history is read from the signed decisions and their receipts, which nobody can change: who, when, which role, which company, that it was self-given, and whether it is still held. It stands on the Staff and Decisions pages for whoever may give roles in that company, so a second person finds it. What was given stays.
6. A role edited later to hold more is a new version: the holder does not gain it, and it can no longer be self-given.
7. Correcting itself is unchanged: 2:00 becomes 1:30, a reason is asked, the issued invoice of 128.00 stays.

## What changed
- **Migration 0367**, no table, role or permission. New: `staff_time_rights`, `staff_role_givers`, `staff_self_grant_check` (granted to nobody) and `platform.staff_self_given` (EXECUTE for the identity service alone). Restated whole: `staff_membership_authority` (0118's text) and `staff_read_decision_receipt` (0208's text: the person still reads their own receipt after a second person exists).
- **Pages:** the button "Give myself a role to correct time" on Decisions, only for an owner whose live design has such a right; the sentences; the history. CLOCK-FIX-1's approver text tells the new rule. A company without the right sees and gets nothing new: the old refusal, word for word.
- **Closed in the real sign-in** by the row that is there: "Correct time" itself waits (`STAFF_KINDS_AFTER_OWN_REVIEW`), and without that right nothing can be self-given.
- **Neighbours.** ONE-SHOP-ROLE-1 and ROLE-PDF-1 add marks to a role. If a mark is a grant of the role, such a role holds more than this right and is refused here without a change; the join checks that it is one. All three may restate the role functions: this packet restates only the two above.

## Decisions
- A role with several "Correct … time" rights (jobs and visits) is allowed: one person has one role per company, so two roles would not work.
- A manager who is not an owner has a company role already, so claim 3 refuses them; in practice only an owner can use this.

## Controls
Six new, each red with the repository's runner on the committed tree and restored: `sole-giver-nobody-else`, `sole-giver-second-person-waited-for`, `sole-giver-only-this-right`, `sole-giver-right-opens-nothing-else`, `sole-giver-no-role-replaced`, `sole-giver-history-per-company`. Five older ones point at the live text in 0367 and were run red and restored too: `owner-self-assign-refusal`, `x42-s2-self-grant`, `x42-s2-manage-staff`, `x42-s2-stale-receipt`, `staff-assign-owner-eligibility`.

## Gates (PostgreSQL 16, Node 22.22.2, the machine's Chromium; passed/failed)
- **PostgreSQL:** `sole-giver` 9/0, `sole-giver-clicks` 1/0 (real browser and passkeys), `staff-company-memberships` 18/0, `staff-owner-seat-boundaries` 2/0, `staff-published-assignment-part-1` 1/0, `staff-sole-owner-approval` 2/0, `staff-owner-seat-journey` 1/0, `named-approver-lapse` 5/0, `clock-corrections` 16/0, `clock-fix-clicks` 1/0.
- **Unit:** the 76 files that name what changed, the migrations or the evidence: 1160/0. **Architecture** 451/6: not a change of this packet: four need a real Docker ("matrix pre-lock guard sweeps", "does not touch a concurrent lane", "matrix refuses to start", "matrix lock and legacy-process waits"), two a user who is not root ("cannot record its lease", "cannot record its own lease").
- typecheck, eslint and prettier on touched files, `check:schema` (353 applied), `regen-shared --check`, expected-red `validate` (8081 entries): green.

## Not verified
Full CI; the rest of the unit suites (two at once ran out of memory here), compiler and integration suites; every other PostgreSQL file; the join with the neighbours. The fresh-tenant replay snapshot was not made again: its generator broke off here (connection lost); it holds only the module schema, which 0367 does not touch.

## Limits
- An owner cannot take the self-given role from themself: a second person does, or a change to the role takes the right out at go-live.
- A second person who may give roles but does not hold the right cannot give it either (0118's ceiling), unless they are an owner. The page then says the way out: give the role to someone else, who corrects the time (sentence added at the join).
- Review: ACCEPT at b1ca8303d (724b58c25).
- Someone removed as a role giver shortly before is not named beside the history line, as SOLE-OWNER-APPROVAL-1 does for designs.
- The pages show the company by its ID; the identity service may not read its name.

## Test it yourself
1. Alone in a company with "Correct time" on Jobs: in Customize make a role with only "Correct Job time" and make it live.
2. Decisions, "Give myself a role to correct time", choose the company, choose the role, Review terms: read the sentence, confirm with the passkey. The line stands on Decisions and Staff.
3. Open a job with a forgotten clock-out and correct it, with a reason.
4. Try a role that also reads something: refused, and it says what to do.
5. Give a second person the role Admin. Try again for yourself: refused. The second person reads on Decisions what you gave yourself.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SOLE-GIVER-1", "base": "774fe8f18a90cbc396de35dffc98977f2940fbd1", "head": "c84c45aa29eee9cd44d42ce6861ec27deb751766", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/staff-identity-http.ts", "apps/api/src/staff-identity.ts", "apps/api/src/staff-names.ts", "db/migrations/0367_sole_giver.sql", "db/schema.snapshot.json", "docs/decisions/ADR-0081-staff-sign-in-and-decision-authority.md", "docs/execution/packets/SOLE-GIVER-1.md", "packages/customization/src/time-correction-words.ts", "test/architecture/expected-red-live-target.test.ts", "test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json", "test/evidence/OWNER-SEAT-1.expected-red.json", "test/evidence/SOLE-GIVER-1.expected-red.json", "test/evidence/X42-S2.expected-red.json", "test/helpers/sole-giver-fixture.ts", "test/helpers/staff-role-assignment.ts", "test/postgres/sole-giver-clicks.test.ts", "test/postgres/sole-giver.test.ts", "test/unit/staff-names.test.ts", "test/unit/time-corrections.test.ts"], "symbols": [{"path": "apps/api/src/staff-names.ts", "name": "selfGivenLine"}, {"path": "apps/api/src/staff-names.ts", "name": "roleSentence"}, {"path": "test/helpers/sole-giver-fixture.ts", "name": "soleGiverApplication"}]}
```
