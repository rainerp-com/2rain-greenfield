# PORTAL-KIOSK-DESIGN — a customer portal and a shop-floor kiosk as generic blocks (design only)

Status: AMENDED

CI tier: pending full

Tier: design only (docs); the designed work is tier Critical (identity and permissions). Branch
`packet/PORTAL-KIOSK-DESIGN` from `origin/main` `506750fd`. Critical paths touched: none. Stops
taken: none. Narrative-only packet: no executable change, no `record-claim` block owed. Owner ruling
2026-12-10: close the portal and kiosk gaps as generic blocks.

Output: [`docs/design-notes/PORTAL-KIOSK.md`](../../design-notes/PORTAL-KIOSK.md).

## Claims

1. The portal is the logged-in home for the existing customer-link capabilities, not a second
   permission model: a **new reader that applies the same issuer authority (incl. view on the type) and
   per-field `customer_disclose_*` permission IDs**, live, as one SQL function per entry; no
   portal-scope grant is created; opening a waiting task reuses the grant's redeem ceremony. (Corrected
   per design read A10: it is a new disclosure path, not "the X14 check re-run".)
2. Four Customize members, add-only and compiled against released IDs: `exposeToCustomerPortal`
   (per type, per field, `contact` or `party` audience with pinned party, `visibleStates` allow-list),
   `addCustomerPortalForm` (side-effect-free, trigger-free create through a purpose-built writer, own
   upload staging), `showPayOnCustomerPortal` (staff-confirmed X15 links, own reveal reader),
   `enableShopKiosk` (W5 "mine" shape, server projection, TIME-CLOCK blocks, 6- or 8-digit PIN).
3. A kiosk turn executes as the mechanic's own principal (method `kiosk-pin`, device in evidence),
   inside a fixed ceiling; device, roster and PIN grant nothing. Identity process writes them after proof.
4. The ceiling fails closed (A1): separate roles `north_star_portal` / `north_star_kiosk` with EXECUTE
   only on their wrappers (0116 role split), writes only through purpose-built writers (0127 pattern),
   grant and route inventories (S-C1, S-C3). The staff request context is unchanged.
5. PIN brute force is bounded by a **new failure-only, sliding-window store** (per person × device,
   per person, per device, per PIN generation). (Corrected per F1: `staff_spend_attempt` counts every
   call in one fixed 15-minute window and is not reused.)
6. 68 silent-harm claims each name an expected-red control (S-C1..4, P-C1..36, K-C1..28).
7. Every `file:line` in the note was read on `origin/main` `506750fd` with `git show`.

## Gates

- `scripts/check-records.sh` (docs-only commit). CI on push covers the rest.

## Test it yourself

Read `docs/design-notes/PORTAL-KIOSK.md` §1 (scenario, 2 minutes) and §12 (owner questions with
recommended answers, 3 minutes). Each build slice's own ten-minute check is in §9.

## Decisions

- Supersedes X14 :108 (general customer portals, payment links), X14 open questions 2 and 4 for the portal (doors D1, D3) and TIME-CLOCK door 10 both halves / Q8 (door D5), by the 2026-12-10 ruling.
- Portal sessions are a new table bound to the account, not to a grant; `contact_sessions` stays one-per-grant.
- Portal disclosure authority = the staff member who turned the portal on, rechecked live (door 2; Q3 recommends close-and-transfer).
- Customer-started card payment is not in v1 (Q4: it replaces a staff proof on money, a door of its own, slice P6).
- Kiosk-only accounts (no passkey) are allowed, first PIN set attended with a one-time code (Q2, slice K4).
- The plan's §5.11/§5.12 head/tail rule is read as the building-blocks rule; no separately named rule was found.
- Amended 2026-12-10: all 28 design-read amendments and F1-F9 folded; mapping in note §14; doors D1-D6 added as §11 doors 7-12; confirm design read owed before code.
- P5 is tier Critical (new reveal path, A19); `request-context.ts` is no longer touched (A1).
- Slices: G0 first; P1-P6 and K1-K4 then run in parallel (shared only by the migration number).
