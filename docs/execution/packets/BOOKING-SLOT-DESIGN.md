# BOOKING-SLOT-DESIGN — named-unit booking slots authored in Customize

Status: DESIGNED

CI tier: pending quick

- Design: [`docs/design-notes/BOOKING-SLOT.md`](../../design-notes/BOOKING-SLOT.md). No product code. Base `origin/main` `ec5e1a62`.
- Closes on paper audit rows S12b, S13, S14, S31 and build items 3, 4, 6a of `RENTAL-CUSTOMIZE-GAPS.md` (branch `audit/rental-customize`).
- Members: `declareBookableResource` (mints the availability read and query), `declareBookingSlot` (owner + resource + role → Hold/Confirm/Cancel; slice 2 adds tracked Start/Return with a minted steward, and ChangeInterval), `declareBookingSet` (X17-4b), `addCalendarResourceRowsRevision` (X17-4a). `declareResourceBlock` needs no schema change: offers appear once a slot exists; slots inherit an active block and retiring an anchoring slot is refused.
- Oracle: member output must equal `booking-rule-fixture.ts` and `dispatch-definition.ts` bytes (revision IDs mapped); slice 1 rewrites `bookingRuleBase` to call the members.
- No new reader rung, migration or Critical path in slices 1-5; floors must equal the fixtures' (5/6/8, 22/11, 44, 80/17).
- Grants: publishing grants nothing; minted permissions only (availability read, owner steward transition, set verbs). Owner must be `entityOwned`.
- Retire keeps Cancel/Return active; rollback leaves bookings occupying under their stored binding.
- First slice: scheduled named-unit slot, Hold/Confirm/Cancel, drafter entry, oracle test. Then tracked + block (S12b), five-business dispatch through members, exact set, resource rows.
- Owner rulings flagged (recommended answers given): company-owned owners only; default hold 900 s.
