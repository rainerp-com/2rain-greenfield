# X17-S4-DESIGN · Customize members for dispatch: resource-row calendar and booking set

Status: AMENDED 2
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48150700115

- Design: [`docs/design-notes/X17-S4.md`](../../design-notes/X17-S4.md). Design only, no product code. Amended
  2026-12-08 on base `origin/main` `de0df95c2` (cloud design lane), branch `packet/X17-S4-DESIGN`, amendment commit
  `2d96dd166`. Every cited `file:line` re-verified there. No PR.
- Folds the Critical design read [`X17-S4-design-read.md`](../reviews/X17-S4-design-read.md) (BUILD WITH AMENDMENTS
  1-15) and the owner rulings of 2026-12-08 (design §9).
- Amended again 2026-12-08 on base `de0df95c2` (now an ancestor of the head: `origin/main` merged in), folding the
  design confirm [`X17-S4-design-confirm.md`](../reviews/X17-S4-design-confirm.md) (AMEND AGAIN, items 1-10). No
  further design read (orchestrator ruling 2026-12-08; owner accepts recommendations).

## Claims

1. **S4a `addCalendarResourceRowsRevision`** (booking-slot rows only): 1-20 unit roles; `custom_timeline_` IDs; a
   minimal booking-detail get behind `<own>_bookings`, excluded from role offers; window Q2s behind
   `<res>_availability`; minted rows by catalog presence. No writer, no permission.
2. **S4b `declareBookingSet`**: three exact-set roots and three `update` permissions; `predecessor`; append-only
   prefix order; scheduled roles only; roots carry no block or eligibility rule; Cancel stays active on retire.
3. **Order**: 4a before 4b; `noView` on the set, `inUseBySet` on the view for any set with any active root.
4. **4b.2**: a refusal catch in the resources Task using `bookingCode` and `BOOKING_REFUSALS`, a window re-read,
   review distinctness. The Hold button gated on the usage read ships in 4b.1. No writer change.
5. No new reader rung, migration or Critical path.

## Amendments

Read amendments 1-15, Q1-Q6 and the owner rulings: mapped to sections in design §9-§10 (unchanged).

## Amendments 2

| Confirm item | Changed in the design note |
| --- | --- |
| 1 · mint-or-verify as `availabilityIntact` (no selections); mint rule under the identity check | §1.3 |
| 2 · lifecycle skips gets behind `<own>_bookings`; `lifecycle.ts` in 4a; H19; `detailTaken`/`detailChanged` | §1.3, §1.4, §5, §7 |
| 3 · base `de0df95c2`, ancestor of the head | header |
| 4 · Hold-button usage gate in 4b.1 | §2.5, §7 |
| 5 · §6 step 6 is 4b.2 behaviour | §6, §7 |
| 6 · superseded revisions are applied under identity, not skipped | §1.3 |
| 7 · `bookingRuleTargets` root exclusion is a 4b.1 change | §2.4 |
| 8 · revision of a retired set refused (`retired`) | §2.2, §2.3, §2.6 |
| 9 · O1 cost stated | §11 O1 |
| 10 · DS02 on an owner with exactly tracked Equipment + scheduled Delivery truck | §2.6, §6 |

Must land before: 2, 10, 11, 13, 14 before 4a; 1 decided before 4a; 3, 4, 5, 6, 9, 12 before 4b.1; 7, 8 before 4b.2
(design §7). All are folded in the note.

## Gates

- Docs-only commit. CI quick tier linked above. `scripts/check-records.sh` is covered by CI.

## Controls (silent harm, design §5)

- H1-H18, one named control each. Added by the amendments: H11 retired-set case, H12 replay rebind, H13 rollback with
  a confirmed group, H14 `noView`, H15 detail-get offer, H16 rules on roots, H17 same resource twice, H18 tracked role.

## Test it yourself

- Design §6: 4a publishes a delivery calendar and checks Busy without the bookings grant; 4b sees the tracked-role
  refusal, holds Truck + Technician on D-31, races T-14 across two tabs, then cancels.

## Decisions (one line each)

- No fixed migration numbers (next free at integration); rungs numbered at integration.
- Slot-retire guards ("slot is a set member", "slot is a row source") are owed by the BOOKING-SLOT packet that adds slot retirement.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X17-S4-DESIGN",
  "base": "de0df95c2cbcdc62006018e9432fd9c5702a4454",
  "head": "82fc353ce8da7063dbc25d7008903408c126c90a",
  "changedPaths": ["docs/design-notes/X17-S4.md"],
  "symbols": []
}
```
