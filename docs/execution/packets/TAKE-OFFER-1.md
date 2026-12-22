# TAKE-OFFER-1 — Take and Put back are offered only at the record steps where they work

Status: PARTIAL (built and pushed; the last sandbox gates and controls are still running)
CI tier: pending
Branch `packet/TAKE-OFFER-1` from `origin/packet/OWNER-REPAIR-1` `af1d70005`. Design: NEXT-GAPS-1 row 7. No migration, permission, grant or workflow dispatch.

## Before / slice
Today: the page asks only booking limits before offering an action (`firstStepGuardHolds`); Take reads back its slip, so its declared steps (`lineStock.host.takeIn`) were never asked, and both refusals named no step.
Slice: the page asks the declared steps for Take and Put back; both refusals name them. Generic: any record type whose lines take stock. Nothing for the AI or Customize to draft differently.

## Built
1. Take is not offered when the record's stored step is known and is not a declared one (`surface-composition.ts`).
2. Put back, pressed on the slip's page, follows the slip's own link and reads the record with its own get, under the viewer's policy. Anything unreadable keeps the offer.
3. Refusals: "Parts can be taken only while the Job is Open." / "… can be put back only while …" (new `line-stock-step-words.ts`; `line-stock-draft.ts` changes only at the two refusals, for TAKE-QUANTITY-1). Without every label no step is named.
4. The server check is unchanged and stays the authority. A stale page's press is refused with the sentence above.

## Changed test expectations (the sentence and the offer changed, nothing was relaxed)
- `approval-composes` and its expected-red manifest assert the new sentences, now naming the steps.
- `owner-clicks-repair`: the draft job now offers no Take (before: the owner pressed it and was refused). The direct refusal is covered by `line-stock-offer` and `approval-composes`.

## Proof and gates
- New `test/postgres/line-stock-offer.test.ts` (real record and slip pages; shard 196, provisional).
- Controls (`test/evidence/TAKE-OFFER-1.expected-red.json`): `take-offer-page-ignores-steps`, `take-offer-put-back-ignores-steps`, `take-offer-server-take-unchecked`, `take-offer-server-put-back-unchecked`.
- Green so far: typecheck; eslint and prettier on touched files; `regen-shared --check`; `line-stock-offer` 4/4; unit `booking-slot-ui-states` 15/15, `line-stock-customize` + `reservation-line-read` 31/31.
- Running: `approval-composes`, `owner-clicks-repair`, the four controls.

## Test it yourself
1. Build the repair journey: a job type whose opening needs an approval, parts lines that take stock.
2. A draft job shows no "Take work lines from stock".
3. Approve and Open it: Take appears. Take, then confirm the slip.
4. Move the job past its take step: Take is gone, and the slip's page offers no "Prepare return". (The repair journey has no Finish move; the test above uses a "done" step.)

## Owner may change
- None (no rulings were given).

## Not done / found
- A slip's page also lists the raw command "Take parts from stock" (the generic command bar: the operation reads back the slip). It can only be refused there. It predates this packet and lives in `surface-runtime.ts`/`component-registry.ts`, which other lanes own.
- The Put back case where the viewer may not read the record (offer kept) has no test.
- Other join: BOOKING-TIMES-1 and TIME-NOTES-1 also edit `surface-composition.ts`.

## Decisions
- The page reads the slip once more, and its record once, only for a Put back action that is otherwise eligible.
- The record type's word comes from its record page's title without " detail".
