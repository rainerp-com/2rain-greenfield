# BILLING-BINDINGS-DESIGN — the G2 Customize member that wires a rate plan is designed

Status: DESIGNED · design only, no product code · tier: none (docs) · Critical paths touched: none · stops: none
Base `origin/main` `ec5e1a62`. Design note: `docs/design-notes/BILLING-BINDINGS.md`.

## Summary
One closed member, `bindRatePlan` (plan, billed type, customer/currency/start/end roles, source
`agreedInterval` | `bookingPossession{slotId, earlyReturn?}`, optional `timing`, optional `drafts{documentType,
lines[{componentId, roleId?, taxCode?}]}`), with every query/operation/permission ID derived and recorded once
(`ids`, the `declareOpenItemPosting` precedent). It writes exactly what `bindPlan`
(`test/helpers/role-binding-fixture.ts`) and the Generate block (`test/helpers/billing-drafts-fixture.ts`) write
by hand; byte equality with those fixtures is the oracle. The compiler binder is unchanged and stays the authority.
No new billing reader rung (the output carries the fixtures' keys); the running-charge list column (S34) takes one
surface rung and reads the quote query per visible row under the viewer's grant.

## Claims
1. S17, S18 and S22 are one member: the compiler refuses a quote or Generate without the full binding (§2.2).
2. A member-built plan compiles to the fixtures' bytes (§1; A1-A4).
3. Rebinding is a new version of the same plan id; coverage and pins carry; another plan id on a bound type is refused (§5.2).
4. Grants are dedicated and fail closed; company is the stored company; tenant-shared types are refused (§7).
5. The member adds no lock and no write path; races resolve in existing Generate/Issue fences (§8).

## Decisions
- One member, not four (§2.2). - IDs recorded at save, never authored (§2.3). - `timing` only beside its own
  plan version (§3.3). - Running charge is a `saveListView` column kind, not its own patch kind (§10).
- Drafter: named exception in slice 1, removed in slice 2 (§11). - Document required fields are refused, not relaxed (R12).

## Slices
1 bind + Generate (both sources; walkthrough bills possession) · 2 drafter + catalog · 3 running charge ·
4 line plans and meter readings · 5 unbind. Acceptance A1-A13 with expected-red controls: §14.

## Dependencies and gaps found
- Possession needs a TRACKED slot; `declareBookingClass` writes `scheduled` (`booking-class.ts:327`). Until
  BOOKING-SLOT emits tracked slots, slice 1 tests use the hand-written slot of `billing-terms-suite.ts`.
- `packet/RENTAL-INVOICE-JOURNEY-1` is not on the remote; its record was not read. Slice 1's journey test (A5)
  is the composition proof; a Generate defect there is STOP (c) (§9, Q10).

## Owner rulings requested (recommended answers in §15)
Q2 grants on publish (fail closed) · Q3 unbind with live drafts (refuse) · Q6 open draft across a rebind
(issue as displayed) · Q7 running charge before tax.

## Gates
Docs-only: `scripts/check-records.sh` (build mode; pre-existing X42-S2 reports are not this packet's).
CI tier: pending quick

## Test it yourself
Read §0 and §12 of the design note: the five businesses each bind with only §2's keys.
