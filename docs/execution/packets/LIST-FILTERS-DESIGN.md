# LIST-FILTERS-DESIGN · Saved list views filter by the viewer and by a status or choice

Status: DESIGNED
Design only, no product code, no migration · tier: none (docs) · Critical paths touched: none · stops: none.
Base `origin/main` `79fdcdac3`. Design note: `docs/design-notes/LIST-FILTERS.md`. Closes gaps S32/S33 and the
X6-W2-W5 owed item (`docs/execution/packets/X6-W2-W5.md:19`).

## Summary
`saveListView` is extended, not replaced: a filter entry is `{field, value}` (a choice or lifecycle-state pin) or
`{field, viewer:'linkedRecord'}` ("my" records, through a link to the workers). The reserved operand ID is written
by the apply step; no one authors it. Works on any tenant list and record type.

## Claims
- Today every filter is refused because a tenant list declares no filters (`apply/list-view.ts:294-312`).
- The viewer machinery exists end to end for a text field; a tenant job points at its worker through a link, which is not
  a selected field, so canonical, compile and runtime each need one widening (note section 1).
- The viewer resolves server-side in the read transaction; the request carries only the operand (note section 3).
- An unlinked viewer gets zero rows and the existing notice; a linked viewer with no rows gets the plain empty state.

## Gates and controls (build lane)
Eight expected-red controls C1-C8 for the silent-harm claims (wrong person's rows, unlinked sees all, client names the
person, non-worker link accepted, count differs from list, older releases changed, older reader accepts, foreign state).

## Slices
1 canonical + floor + runtime; 2 Customize patch, refusals, form, drafter; 3 PostgreSQL end to end and S32/S33 flipped.

## Test it yourself (after slice 2)
Build a job type with a worker link, save "My jobs"; sign in as a linked worker and as an unlinked person; save "On
rent" (status Out) on a rental order.

## Decisions (one line each)
- D1 patch shape with `viewer` choice, not an operand ID. D2 relax the declared-filter rule rather than auto-declare. D3
  `currentUser` not offered on tenant lists. D4 reader rung provisional 94. D5 "mine" is a narrowing, never a grant.

## Open
Confirm Party is a valid `addLink` target in slice 1 (note section 10); if not, STOP (d). Membership "My jobs" over Booking slots stays X17-S2.
