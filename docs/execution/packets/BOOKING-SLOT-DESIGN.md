# BOOKING-SLOT-DESIGN — named-unit booking slots authored in Customize

Status: AMENDED

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47645220649

- Design: [`docs/design-notes/BOOKING-SLOT.md`](../../design-notes/BOOKING-SLOT.md). No product code. Base `origin/main` `ec5e1a62`; round 1 citations re-checked on `034651109`.
- Closes on paper audit rows S12b, S13, S14, S31 and build items 3, 4, 6a of `RENTAL-CUSTOMIZE-GAPS.md` (branch `audit/rental-customize`).
- Members: `declareBookableResource` (records choices only; writes nothing), `declareBookingSlot` (owner + resource + role → Hold/Confirm/Cancel; the first slot on a resource mints its availability read and query; slice 2 adds tracked Start/Return with a minted steward, and ChangeInterval), `declareBookingSet` (X17-4b), `addCalendarResourceRowsRevision` (X17-4a). `declareResourceBlock` needs no schema change; a new slot does not copy a block; retiring an anchoring slot is refused.
- Oracle: today's hand-written operations are frozen as golden files before any rewrite; member output must equal them under a stated ID map (`label` the only added key; pool operation excluded from A2).
- No new reader rung, migration or Critical path in slices 1-5; floors cited by constant name, numbers provisional.
- Grants: publishing grants nothing; minted permissions only, always under a `custom_` stem. Owner must be `entityOwned`.
- Retire: a retired slot is replayed in full (hold/confirm/changeInterval/start retired, cancel/return active, contract checks run).
- Design read: [`../reviews/BOOKING-SLOT-design-read.md`](../reviews/BOOKING-SLOT-design-read.md) (PROCEED WITH AMENDMENTS); rulings Q1-Q7 accepted.

## Amendment round 1

| Item | Closed in (design note section) |
| --- | --- |
| F1 resource without a slot cannot compile | §3.1 (records choices, writes nothing, plain sentence), §3.2 first-slot mint, §6 floor claim dropped, C15 |
| F2 oracle not byte-equal / circular | §9 slice 1 and 3 first commits freeze goldens; §10 ID maps, added key `label`, A2 excludes pool; §9 fixture users |
| F3 copied block cannot be retired | §3.2 (slot never writes `resourceBlocks`), §3.3 item 1, C4 kept, C14 added |
| F4 retirement contradicts itself | §5 one retirement rule; view-source retire refusal §3.5, §4, C18; C6 control |
| F5 first-party IDs not tenant IDs | §3 ID stem; §3.6 party path, plain "cannot limit to Workers"; C16 in slice 2 |
| F6 wrong refusal code | §5 rollback, C1, C7 now `booking.noLongerAvailable` |
| F7 refusals and preview not plain | §4 one sentence per cause + ID, three registrations; §7.1 preview sentences + named test; E3 |
| F8 silent on the assistant | §8 assistant rule and person-published change; E1, E2 |
| F9 one-way doors | §11 items 1-5 |
| F10 slicing and numbering | §10 C17 (slice 3 red control), C3 slice-1 control; §9 test D merges first; §6 constant names |
| Q1-Q7 | §12; Q2 caveat (multi-day quote keeps its unit by Confirm) in §11.3; Q6 in §8 |

Citation check (on `origin/main` `034651109`), where the read is off:
- `0090_booking_resource_blocks.sql:492` is superseded; `booking_apply` is now defined in `0126_booking_exact_sets.sql:242`, same `noLongerAvailable` mapping. F6 stands.
- `dispatch-definition.ts` pool slot is `:26` and the pool operation `:245-256` (read: `:25`, `:251-261`).
- `dispatch-exact-set-serving.test.ts:93` `holdId` is a local set-hold ID, not the fixture export; it is a slice-3 dispatch user. Missing from the read: `build-eval-booking-rules.test.ts` (RE01/RE02 embed `holdId`) and the literal `custom_reserve_equipment` at `booking-rule-eval.ts:60`.
- F3 detail: a block is written on one anchor (`booking-rules.ts:349-361`), so not copying is sufficient.
- All other cited lines verified as stated.

## Decisions
- F1: chose "first slot mints" over "apply refuses a resource without a slot", so a 20-slot set can publish its resources first.
- Test D (`audit/rental-customize`) merges before slice 1; each slice flips its own D row.
- Still unverified, left to slice 1/2: the grant path for a minted tenant permission; that party is offered (C16 has a fallback).
