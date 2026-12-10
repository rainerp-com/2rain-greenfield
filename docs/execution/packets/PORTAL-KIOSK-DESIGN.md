# PORTAL-KIOSK-DESIGN — a customer portal and a shop-floor kiosk as generic blocks (design only)

Status: DESIGNED

CI tier: pending full

Tier: design only (docs); the designed work is tier Critical (identity and permissions). Branch
`packet/PORTAL-KIOSK-DESIGN` from `origin/main` `506750fd`. Critical paths touched: none. Stops
taken: none. Narrative-only packet: no executable change, no `record-claim` block owed. Owner ruling
2026-12-10: close the portal and kiosk gaps as generic blocks.

Output: [`docs/design-notes/PORTAL-KIOSK.md`](../../design-notes/PORTAL-KIOSK.md).

## Claims

1. The portal is the logged-in home for the existing customer-link capabilities, not a second
   permission model: every disclosure re-runs the X14 check (live issuer authority, per-field
   `customer_disclose_*`, active release, record company) inside one PostgreSQL function; no
   portal-scope grant is created; opening a waiting task reuses the grant's redeem ceremony.
2. Four Customize members, add-only and compiled against released IDs: `exposeToCustomerPortal`
   (per type, per field, `contact` or `party` stored to-one audience), `addCustomerPortalForm`
   (side-effect-free create, server-filled relations, staging + scanner for files),
   `showPayOnCustomerPortal` (staff-confirmed X15 links only), `enableShopKiosk` (W5 "mine" view,
   TIME-CLOCK blocks, ≤ 6 non-money fields, 6- or 8-digit PIN).
3. A kiosk turn executes as the mechanic's own principal (method `kiosk-pin`, device in evidence),
   intersected with a fixed ceiling; device, roster and PIN grant nothing. Devices, roster and PINs
   are identity facts written only by the identity process after owner proof.
4. A ceiling and audience in the trusted request context (slice G0) are the shared prerequisite;
   every non-staff audience is refused at every staff entry.
5. PIN brute force is bounded per person × device (5/15 min), per person (10/24 h, then disabled)
   and per device (20/15 min) through the existing `staff_attempts` spender.
6. 21 silent-harm claims each name an expected-red control (P-C1..10, K-C1..10, S-C1).
7. Every `file:line` in the note's §2 was read on `origin/main` `506750fd`.

## Gates

- `scripts/check-records.sh` (docs-only commit). CI on push covers the rest.

## Test it yourself

Read `docs/design-notes/PORTAL-KIOSK.md` §1 (scenario, 2 minutes) and §12 (owner questions with
recommended answers, 3 minutes). Each build slice's own ten-minute check is in §9.

## Decisions

- Supersedes X14's "general customer portals remain outside X14" and TIME-CLOCK door 10 / Q8 ("no shared-device mode"), by the 2026-12-10 ruling.
- Portal sessions are a new table bound to the account, not to a grant; `contact_sessions` stays one-per-grant.
- Portal disclosure authority = the staff member who turned the portal on, rechecked live (door 2; Q3 recommends close-and-transfer).
- Customer-started card payment is not in v1 (Q4: it replaces a staff proof on money, a door of its own, slice P6).
- Kiosk-only accounts (no passkey) are allowed, first PIN set attended with a one-time code (Q2, slice K4).
- The plan's §5.11/§5.12 head/tail rule is read as the building-blocks rule; no separately named rule was found.
- Slices: G0 first; P1-P6 and K1-K4 then run in parallel (shared only by the migration number).
