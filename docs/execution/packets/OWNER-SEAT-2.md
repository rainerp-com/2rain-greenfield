# OWNER-SEAT-2 — The owner names a second full approver, who approves a platform upgrade without an operator

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357
GitHub Actions unavailable (billing lock): sandbox PostgreSQL 16 is the only evidence. Branch `packet/OWNER-SEAT-2` from `claude/batch-245` at `ff09e226c`. Migration `0200_staff_second_approver` (provisional number). Tier: Critical (identity, release approval). No new permission or grant; stops taken: none.

## Start (what exists, what is missing, the slice)

- Exists: the passkey decision registry (0092) with OWNER-SEAT-1's `reviewer` kind (0192: authority, terms reader, consume) writing release approver eligibility; `staff_design_review_only` marks a `reviewer` proof as design review only; the maker check (0092 `staff_release_target`, fed by 0163/0195 `staff_release_terms`) refuses every author of a patch an upgrade replays; the activation worker already picks up staff-approved upgrades (OWNER-ACTIVATION-3).
- Missing: (1) the owner authors the designs, so the owner is refused the next upgrade, and a design reviewer is barred from upgrades: nobody the owner can appoint approves it; (2) no path stages a drafted upgrade for a staff decision (the operator's `approve` prepares and approves in one step).
- Slice: a second decision kind `approver` on the same three functions (no new screen code: the decisions screen lists the registry and shows the terms, "unlocks" included) and `prepareUpgradeReview` (the upgrade branch of `approve`, stopped before the approval).
- Follow-ups: call `prepareUpgradeReview` from the booting platform release or the staff worker (today a test calls it); a Customize-screen entry for naming approvers (today: the identity decisions screen); per-legal-entity approvers if releases ever become per company.

## Claims

1. The owner names a second full approver by passkey (kind `approver`, outcomes `appoint`/`remove`, label "Name second approver"): an active person of the owner's tenant and environment, never themself, an automation or an AI employee; only a staff owner may decide it (`staff_reviewer_authority`).
2. The consume writes a release approver eligibility event whose id is the proof (`changed_by` = owner); proof plus event are the audit rows of appoint and remove. It is not design-review-only, so it passes platform releases, upgrades, designs and workflow retry/cancel; `remove` ends it.
3. The maker check is untouched: the owner is refused an upgrade replaying their patch ("decision requires a separate approver", terms reader and screen); an appointed approver who authored a patch of the chain is refused the same way; a design reviewer is refused upgrades ("decision authority refused").
4. A real upgrade goes live without an operator: the new platform release boots and drafts the replay, `prepareUpgradeReview` stages it, the named approver approves it on the decisions screen (terms, passkey, verifier) and the staff worker of the new release swaps and verifies it.
   **Correction (OWNER-SEAT-3, 2026-12-20): not reached in production.** Only the test called `prepareUpgradeReview` (a service call standing in for a missing caller), and the "raise a design reviewer" path below never took effect (the approver policy trigger refused the unchanged event; the owner saw "Confirmed"). OWNER-SEAT-3 makes the staff worker stage the upgrade and the raise take effect.
5. One tenant's appointment reaches no other tenant: another tenant's owner cannot name this tenant's person; the approver holds no eligibility and no authority there.

## Decisions

- New decision kind rather than a third `reviewer` outcome: same functions, its own label and terms on the screen; consume reads the terms key by kind (`reviewer` / `approver`).
- "Company" = the tenant install: release approval and eligibility are per tenant (OWNER-SEAT-1 recorded the same); legal entities of one tenant share one release lineage.
- A design reviewer may be raised to a full approver by `approver appoint`; `reviewer appoint` never lowers a full approver (unchanged refusal while eligible). Corrected by OWNER-SEAT-3: the raise was refused at the verifier until migration 0208 (`0208_staff_approver_raise`, renumbered at integration; it was 0201 when written).
- `prepareUpgradeReview` shares `approve`'s body (`#approveOrStage`); minimal edit in a file another topic (release activation) may touch: the approve path is unchanged but for moving the approver context read after the swap-trigger check.
- Test ages the identity server's per-address request window (as `staff-browser-journey` and `staff-published-assignment` do): every browser in the test shares one address.
- From-blank debts: none retired; neither journey runs an upgrade, and the closed operator step ("an operator creates a second approver at the next platform release") was never listed. Corrected by OWNER-SEAT-3: the test's own `prepareUpgradeReview` call was an unlisted service step ("a service stages the upgrade"); OWNER-SEAT-3 closes it (the staff worker stages it).
- OWNER-SEAT-1 wording corrected: its record (Round 2 line, Test it yourself) and ADR-0081 said the owner approves upgrades; true only at the authority and insert layers. ADR-0081 amendment 2026-12-19 added.

## Controls

`OWNER-SEAT-2.expected-red.json` 5, each run red and restored here: `second-approver-replayed-patch-authored` (0195: replayed patches dropped from the terms -> terms lack the owner as author), `second-approver-authored-patch-refused` (0092: appointed approvers exempted from the maker check -> approver offered a chain holding their own patch), `second-approver-owner-only` (0200: authority returns true -> a non-owner full approver reviews naming an approver), `second-approver-company-boundary` (0200: tenant predicate dropped from the target -> another tenant's owner names this tenant's person), `second-approver-removal` (0200: consume writes eligible=true -> removed approver still eligible).

## Gates

Lane gates, sandbox PostgreSQL 16, Node 22.23.5 (the image's; the repo pins 22.22.2, so byte-for-byte digest tests were not run on the pin):
- typecheck (tsc, 5120 MB) exit 0; eslint clean and prettier clean on touched files; `regen-shared --check` current (regenerated the classified-controls list); `expected-red validate` OK (4165 entries, 371 manifests).
- PostgreSQL: staff-second-approver 1/1 (205 s; also green after every control restore), staff-decision-registry 11/11, staff-owner-seat-journey 1/1, staff-owner-seat-boundaries 2/2. `check:schema` PASS (200 applied, 200 verified) against a full local regeneration; the committed snapshot keeps CI's order of two pre-existing `attest_booking_approval` overloads (same lines, only order differs here), so the diff is this lane's three functions.
- Expected-red: OWNER-SEAT-2 5/5 red as declared and restored; OWNER-SEAT-1 `owner-self-reviewer-refusal` and `owner-reviewer-consume-subject` re-pointed to 0200 (live definition) and run red and restored. Architecture: expected-red-live-target 13/13, test-reachability shard tests 5/5 (new file in postgres-132: 480 s of 480).
- Not verified here: full CI (Actions unavailable), the rest of the PostgreSQL and architecture suites, a production caller of `prepareUpgradeReview`, Node 22.22.2.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-second-approver.test.ts` (about 3.5 min): the owner names a design reviewer and a second approver on the decisions screen ("Name second approver · appoint"; the terms say what it unlocks), drafts a design the second approver approves and the worker publishes; a new platform release boots and its upgrade is staged; the owner is refused it by name, the design reviewer is refused, the second approver approves it and it goes live; another company's owner cannot name this person; the owner removes the approver, who is refused from then on.
2. `… test/postgres/staff-owner-seat-journey.test.ts`: OWNER-SEAT-1's journey, unchanged and green.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-SEAT-2","base":"ff09e226c30e3255b8084fd99d8e61711ae2dd8c","head":"58bee9f7559eaf3eb1121a33003a5045ea5074f0","changedPaths":["db/migrations/0200_staff_second_approver.sql","db/schema.snapshot.json","docs/decisions/ADR-0081-staff-sign-in-and-decision-authority.md","docs/execution/packets/OWNER-SEAT-1.md","packages/postgres-provider/src/customization-service.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/OWNER-SEAT-1.expected-red.json","test/evidence/OWNER-SEAT-2.expected-red.json","test/postgres/staff-decision-registry.test.ts","test/postgres/staff-owner-seat-journey.test.ts","test/postgres/staff-second-approver.test.ts"],"symbols":[]}
```
