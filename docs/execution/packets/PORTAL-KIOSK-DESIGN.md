# PORTAL-KIOSK-DESIGN — a customer portal and a shop-floor kiosk as generic blocks (design only)

Status: AMENDED (round 2)

CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48599991900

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
2. Four Customize members plus the release-level `declarePortalContactParty` (round 2, item 4), add-only and compiled against released IDs: `exposeToCustomerPortal`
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
6. 77 silent-harm claims each name an expected-red control (S-C1..6, P-C1..43, K-C1..29 less K-C26, moved to S-C6).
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

## Amendment round 2

Confirm read `docs/execution/reviews/PORTAL-KIOSK-confirm.md` (FIX, 11 text items) and its orchestrator ruling, folded into the note (new §15). Text only. Where the review offered two options and the ruling named none, the first was taken (item 3: control moves to G0).

| Item | Closed in note section | Summary |
| --- | --- | --- |
| 1 [G0] | Header; §4.0; S-C1, S-C5 | Ceiling tested on effective privileges incl. PUBLIC; wrappers overwrite request settings and clear the principal |
| 2 [G0] | §4.0 table and identity entries; S-C1 | Identity role added to portal and kiosk rows; six unauthenticated identity functions listed; grants in allowlist |
| 3 [G0] | §4.3; §9; §10; S-C6 | Envelope change and its control both in G0; K-C26 moved to S-C6; wrong K-C27 cite fixed |
| 4 [P1] | §3.1; §3.5; §4.1; §5.1; §6.1; P-C37 | One release-level contact to party relation; no party, no portal; relation change revokes until re-confirmed |
| 5 [P1] | §4.1 `contact_ceremonies`; P-C38 | Portal CHECK keyed on `verified_at`, so supersede still works; session minted from a verified assertion |
| 6 [P1] | §4.1 access; §5.1 Turn-on; P-C17 | Kind `portalAccess`, gated by `issue` and `enroll`; enrolment facts from `contact_enrollments` for current generation |
| 7 [P3] | §5.1 Waiting-for-you; P-C39 | Issuer explicitly re-installed after each peek before the field check |
| 8 [P4] | §5.1 Create "Parity"; P-C40 | Refuses 0127's edge cases; writer reproduces only a written inventory; parity control vs staff create |
| 9 [P4] | §4.1 upload stages; P-C41 | Bytes in shared staging; 40 MB pool rule kept; per-account numbers; scanner rule for not-yet-existing record |
| 10 [P5] | §5.1 Pay; P-C42, P-C43 | `NOT paid.present` added; reveal installs the collection's confirming actor, then clears |
| 11 [K2] | §6.3; K-C29 | Submission refused by a live lock writes no `pin-fail`, extends nothing, logged once per window |
