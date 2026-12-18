# OWNER-SEAT-1 — The install step seats the owner; the owner names a reviewer by passkey

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Merge only after the owner approves the ruling: the ADR-0081 amendment (2026-12-18) is drafted as "proposed, owner approval pending".
Branch `packet/OWNER-SEAT-1` from `origin/claude/batch-239` at `357561176`. Migration 0184 is provisional (next free number; renumbered at merge). Tier: Critical (identity and grants: `db/migrations/0184_staff_owner_seat.sql`, RLS/grant SQL). Stops taken: none.

## Claims

1. `bootstrapStaff` seats the new owner inside the attended install transaction (`platform.staff_seat_owner`): release approver eligibility once, and every active permission of the verified published design plus the three runtime boundaries and the engine grants those permissions need.
2. A newer verified design re-syncs every staff-owner seat of its own tenant and environment only (trigger on `SWAPPED_VERIFIED` receipts). Add-only: a revoked seat row is never revived.
3. The owner names (or removes) a reviewer with a fresh passkey decision of the new kind `reviewer`; its consume step writes the subject's eligibility. The owner can never name themself, an automation principal or an AI employee.
4. Published roles carry their engine grants: `staff_role_catalog` adds them per selected permission; the role guide's TypeScript mirror does the same.
5. Unchanged and still refused: assigning a role to oneself (0118:70), approving one's own design (0092 maker check, 0055:142, release-approval-service maker-checker), a second bootstrap (also raced), an invited member holding or granting anything, any cross-tenant row.

## Decisions

- Engine grants in SQL: a seeded registry `platform.capability_engine_grants` keyed by capability (and read-model binding), with a data mirror `CAPABILITY_ENGINE_GRANTS` in canonical-model; one test pins table = mirror = executor factories.
- The seat lives on the existing `staff-owner` role's grants (no new role); fixtures and tests that need an owner WITHOUT a permission revoke that seat row (`unseatOwner`, disclosed at each use).
- Seat sync is add-only (never revokes): a retired permission is unreachable through the release that retired it; a revoked row stays revoked.
- Eligibility written by the install step records `changed_by` = the system execution principal (installation), not the owner.
- `reviewer` kind has no choices reader: naming a reviewer is not pending work for anyone.
- Ten existing absence checks assumed "publishing grants the owner nothing" (now false by this ruling). Each keeps its check by unseating that one permission first (`unseatOwner`): books-start, refund-settlement, charge-design, progress-chain, reservation-live-read, fresh-inflow (source reads, post), guided-refund-review, supplier-settlement, receipt-payable. staff-published-assignment's first test now proves the install licence and the self-assignment refusal instead of the old refusal. X42-S2's two catalog controls now point at 0184 (the live definition).
- `withStaffBrowser({ blank: true })` skips the installer's location-create role; the seated owner creates the location in the journey.
- Read correction: the Builder's `customize_author` grant (`grantPreview`, test/helpers/staff-builder-preview.ts:26-47) is a sixth owner fixture grant the design read did not list. It is not a permission of the published design, so this packet does not seat it (that would widen beyond the brief). The journey still uses it; it needs an owner ruling.
- The read's citations otherwise matched the code at the base.

## Slices

- Migration 0184 + bootstrap change — boundaries test.
- Fixtures stop granting the owner (staff-browser-fixture owner loop, `provisionStaffBookkeeper` in five journeys, the owner's eligibility in staff-published-assignment); `planGrant` becomes seat-aware (`ownerHolds`).
- Blank-company journey test.

## Controls

`test/evidence/OWNER-SEAT-1.expected-red.json`:
- `owner-self-assign-refusal` (0118:70 removed) -> boundaries test fails "the owner may assign a role to themself".
- `owner-seat-tenant-predicate` (sync without the tenant predicate) -> journey fails "the other tenant seat".
- `owner-seat-sync-at-install` (seat sync skipped) -> journey fails "the install step did not seat the owner".

## Gates

Lane gates at `e9664ece7`, local sandbox PostgreSQL 16 and Chromium (full CI rides the orchestrator batch):
- typecheck (tsc, 5120 MB) clean; eslint and prettier clean on every touched file; `regen-shared --check` current.
- New: journey 1/1 (120 s); boundaries 2/2. Expected-red: OWNER-SEAT-1 3/3 red and restored; X42-S2's two controls re-pointed to 0184 (2/2 red and restored).
- Touched or seat-affected PostgreSQL files, all green on the final helpers: books-start 2/2, published-assignment 2/2, refund-settlement 1, stock-planning 2/2, deposit-settlement 1, receipt-payable 1, return-refund 1, refund-publication 1, supplier-settlement 1, field-preview 5/5, stored-charge 2/2, reservation-live-read 1, guided-refund-review 2/2, refund-credit 1, refund-draft 2/2, booked-inflow 1, stock-cycle 1, fresh-inflow 3/3, refund-preview 1, decision-registry 11/11, staff-signin 10/10, learn-guide 1, staff-company-memberships 18/18, release-approval 19/19.
- Unit: learn-guide, learn-tour, staff-role-selection 25/25. Architecture: expected-red-live-target 13/13; dependency-boundaries tests 1-10 pass, 11-14 need a real Docker daemon (not in the sandbox); repository-hygiene 12/13, test 9 needs Docker.
- Schema snapshot regenerated in the sandbox; it differs from a local capture only by the pre-existing locale order of two `attest_booking_approval` overloads, kept in the committed (CI) order. The fresh-tenant replay snapshot is unchanged.
- Not verified here: the full CI matrix, the Docker-only architecture tests, the browser suites outside this list.

## Test it yourself

With PostgreSQL and Chromium installed (see the brief's sandbox steps):

1. `node --import tsx --test test/postgres/staff-owner-seat-journey.test.ts` (about 2 minutes). Read it as the story: the install step creates the owner already holding the design's permissions; the owner creates a location and starts the books with no added grant; invites a reviewer; tries to name themself reviewer (refused); names the reviewer with a passkey; the reviewer approves the owner's design; after activation the owner holds the new design's permissions; the owner assigns the Admin role to the reviewer (assigning it to themself is refused).
2. `node --import tsx --test test/postgres/staff-owner-seat-boundaries.test.ts` (seconds): two raced installs make one owner; no self-assignment, no self-review; an invited member holds nothing; tenant A's owner has nothing in tenant B.

## Filed

- Activation after approval is still the publishing service the tests call (gap c, another lane); `customize_author` for the Builder is still a fixture grant (above).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-SEAT-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"e9664ece762df799d3d39d2004b72949c1d6dd67","changedPaths":["apps/api/src/staff-identity.ts","db/migrations/0184_staff_owner_seat.sql","db/schema.snapshot.json","docs/decisions/ADR-0081-staff-sign-in-and-decision-authority.md","packages/canonical-model/src/capability-engine-grants.ts","packages/customization/src/learn-guide.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/OWNER-SEAT-1.expected-red.json","test/evidence/X42-S2.expected-red.json","test/helpers/staff-books-start.ts","test/helpers/staff-browser-fixture.ts","test/helpers/staff-charge-design.ts","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-passkey-review.ts","test/helpers/staff-planning-session.ts","test/helpers/staff-progress-chain.ts","test/helpers/staff-receipt-payment.ts","test/helpers/staff-refund-settlement.ts","test/helpers/staff-stock-choices.ts","test/helpers/staff-target-choice.ts","test/postgres/reservation-live-read.test.ts","test/postgres/staff-books-start.test.ts","test/postgres/staff-decision-registry.test.ts","test/postgres/staff-field-preview.test.ts","test/postgres/staff-guided-refund-review.test.ts","test/postgres/staff-owner-seat-boundaries.test.ts","test/postgres/staff-owner-seat-journey.test.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-receipt-payable.test.ts","test/postgres/staff-supplier-settlement.test.ts"],"symbols":[]}
```
