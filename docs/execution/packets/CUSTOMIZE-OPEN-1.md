# CUSTOMIZE-OPEN-1 — the Customize page opens fast, first time after a go-live included

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/CUSTOMIZE-OPEN-1` from `packet/BATCH-254` `27350d567`. No migration, permission, grant, limit or dependency changed; no Critical path; no AI exception.

## Start (what exists, what is missing, the slice)
- Exists: the parse of a release's definition is remembered per exact bytes, the last eight (`normalize.ts`).
- Cause 1: `pairedBuilderEntity` worked out what every kind of change could be pointed at (`customizationTargets`) to read one record type's label. Each form on the page asks it: 4 times per opening on main, 5 since batch 254 (the approval form). One call: 0.6 s with 1 owner-built type, 1.7 s with 5, 3.0 s with 10.
- Cause 2: the refund, price rule, settlement and "Add to" forms each normalized the whole definition again, on every opening and preview.
- Slice: read the record types alone; keep what is worked out from one exact definition for as long as its parse is kept.

## (a) Did batch 254 make the first opening slower? Yes, by about 29%
The definition work of one plain opening, fresh process, quiet machine, seconds (first / second); every column gives the same offers:
| owner-built types | main `b582b012b` | batch 254 `27350d567` | commit 1 (urgent fix) | commit 2 |
|---|---|---|---|---|
| 1 | 4.0 / 2.8 | 5.5 / 2.9 | 2.0 / 0.7 | @1 |
| 5 | 8.7 / 7.7 | 13.8 / 11.0 | 2.0 / 1.1 | 1.3 / 0.06 |
| 10 | 13.3 / 12.0 | 17.1 / 15.0 | 2.5 / 1.4 | 1.5 / 0.07 |
