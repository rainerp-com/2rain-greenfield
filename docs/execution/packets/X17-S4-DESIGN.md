# X17-S4-DESIGN · Customize members for dispatch: resource-row calendar and booking set

Status: AMENDED
CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/48142684312

- Design: [`docs/design-notes/X17-S4.md`](../../design-notes/X17-S4.md). Design only, no product code. Amended
  2026-12-08 on base `origin/main` `de0df95c2` (cloud design lane), branch `packet/X17-S4-DESIGN`, amendment commit
  `2d96dd166`. Every cited `file:line` re-verified there. No PR.
- Folds the Critical design read [`X17-S4-design-read.md`](../reviews/X17-S4-design-read.md) (BUILD WITH AMENDMENTS
  1-15) and the owner rulings of 2026-12-08 (design §9).

## Claims

1. **S4a `addCalendarResourceRowsRevision`** (booking-slot rows only): 1-20 unit roles; `custom_timeline_` IDs; a
   minimal booking-detail get behind `<own>_bookings`, excluded from role offers; window Q2s behind
   `<res>_availability`; minted rows by catalog presence. No writer, no permission.
2. **S4b `declareBookingSet`**: three exact-set roots and three `update` permissions; `predecessor`; append-only
   prefix order; scheduled roles only; roots carry no block or eligibility rule; Cancel stays active on retire.
3. **Order**: 4a before 4b; `noView` on the set, `inUseBySet` on the view for any set with any active root.
4. **4b.2**: a refusal catch in the resources Task using `bookingCode` and `BOOKING_REFUSALS`, a window re-read,
   review distinctness, and a Hold button gated on the usage read. No writer change.
5. No new reader rung, migration or Critical path.

## Amendments

| Amendment / ruling | Changed in the design note |
| --- | --- |
| 1 · `inUseBySet` counts any set with any active root; H11 retired-set case | §0.1, §1.4, §2.4, §5 H11 |
| 2 · detail get excluded from offers, one title selection, control | §1.3, §1.7, §5 H9, H15 |
| 3 · tracked roles refused; worked example Truck + Technician set; Equipment on its own tracked slot | §2.1, §2.3, §2.6, §6, §11 O2 |
| 4 · prior slots an exact prefix | §2.2, §2.3, §5 H5 |
| 5 · `predecessor: setRevision \| null`; drafter `addRoles` | §2.2, §2.6 |
| 6 · every grant the Task needs; Hold gated on the usage read | §2.5, §2.7, §2.8, §6, §9 Q4 |
| 7 · throw → 422 path; catch with `bookingCode`; reuse `BOOKING_REFUSALS`; `endpointUnavailable` wording | §2.5 |
| 8 · §6 race steps; H10 control on the server read; same resource twice refused at review | §2.5, §5 H10, H17, §6 |
| 9 · roots strip eligibility and blocks; roots not rule anchors; three block tests | §2.4, §5 H16 |
| 10 · `custom_timeline_` prefix | §1.2 |
| 11 · mint-or-verify by presence, fixed order, metric IDs in `minted` | §1.2, §1.3, §1.4, §3 |
| 12 · controls for `X17-DISPATCH.md:75`/`:76`, `noView`, amendment 2 | §5 H12-H15 |
| 13 · related-interval form dropped from 4a (Owed) | §1.1, §1.2, §8, §11 O3 |
| 14 · agreed hours vs possession time | §1.1, §1.7, §11 O3 |
| 15 · citations, 12 patches, fixture permission, H4 label map, §2.7/§2.8, unreachable causes, single-role Hold, guard owner | §0, §1.3, §1.4, §2.3, §2.6-§2.8, §3, §5 |
| Q1 yes with amendment 1; Owed O1 "Cancel and Confirm must not depend on a view" | §9.1, §11 O1 |
| Q2 one grant with amendment 2 · Q3 no dropping, amendments 4-5 · Q4 amendment 6 | §9.2-§9.4 |
| Q5 every unit role, refuse above 20, revise the existing calendar · Q6 out of scope, S32 closed | §1.5, §9.5-§9.6 |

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
  "head": "2d96dd16690293a9b4283d877ee976d1b58b7b68",
  "changedPaths": ["docs/design-notes/X17-S4.md"],
  "symbols": []
}
```
