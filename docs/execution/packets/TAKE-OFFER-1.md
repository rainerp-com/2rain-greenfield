# TAKE-OFFER-1 — Take and Put back are offered only at the record steps where they work

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/TAKE-OFFER-1` from `origin/packet/OWNER-REPAIR-1` `af1d70005`. Design: NEXT-GAPS-1 row 7. No migration, permission, grant or workflow dispatch.

## Before / slice
Today: the page asks only booking limits before offering an action (`firstStepGuardHolds`); Take reads back its slip, so its declared steps (`lineStock.host.takeIn`) were never asked, and both refusals named no step.
Slice: the page asks the declared steps for Take and Put back; both refusals name them. Generic: any record type whose lines take stock. Nothing for the AI or Customize to draft differently.

## Built
1. Take is not offered when the record's stored step is known and is not a declared one (`surface-composition.ts`).
2. Put back, pressed on the slip's page, follows the slip's own link and reads the record with its own get, under the viewer's policy. Anything unreadable keeps the offer.
3. Refusals: "Parts can be taken only while the Job is Open." / "… can be put back only while …" (new `line-stock-step-words.ts`; `line-stock-draft.ts` changes only at the two refusals, for TAKE-QUANTITY-1). Without every label no step is named.
4. The server check is unchanged and stays the authority. A stale page's press is refused and writes nothing; the pages do not show the sentence above: an old page says "Task unavailable", and a change between Review and Confirm gives a general message (follow-up: name the step there).

## Changed test expectations (the sentence and the offer changed, nothing was relaxed)
- `approval-composes` and its expected-red manifest assert the new sentences, now naming the steps.
- `owner-clicks-repair`: the draft job now offers no Take (before: the owner pressed it and was refused). The direct refusal is covered by `line-stock-offer` and `approval-composes`.

## Proof and gates
- New `test/postgres/line-stock-offer.test.ts` (real record and slip pages; shard 196, provisional).
- Controls (`test/evidence/TAKE-OFFER-1.expected-red.json`): `take-offer-page-ignores-steps`, `take-offer-put-back-ignores-steps`, `take-offer-server-take-unchecked`, `take-offer-server-put-back-unchecked`.
- Green: typecheck; eslint and prettier on touched files; `regen-shared --check`; unit `booking-slot-ui-states` 15/15, `line-stock-customize` + `reservation-line-read` 31/31.
- PostgreSQL (sandbox, Node 22.22.2): `line-stock-offer` 4/4, `approval-composes` 11/11, `owner-clicks-repair` 1/1.
- All four controls run red and restored (`expected-red: OK`).
- Not run here: APPROVAL-COMPOSES-1's and OWNER-REPAIR-1's own controls. Review round 1 found that the edited expected text of `approval-composes-unapproved-take` and `approval-composes-put-back-waits` could never match (a missing escaped backslash); corrected, both run on GitHub at this commit. `dependency-boundaries` did not finish within 400 s. `repository-hygiene` 25/26: the matrix-lock case needs `docker ps`, and fails the same on the base.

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

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "TAKE-OFFER-1", "base": "af1d70005fe9646b27eca3a1fcc28b9626a1a8e7", "head": "22d4d75cfe0787d877b32132515929794f9aa570", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/surface-composition.ts", "package.json", "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-step-words.ts", "scripts/run-matrix.sh", "test/evidence/APPROVAL-COMPOSES-1.expected-red.json", "test/evidence/TAKE-OFFER-1.expected-red.json", "test/postgres/approval-composes.test.ts", "test/postgres/line-stock-offer.test.ts", "test/postgres/owner-clicks-repair.test.ts"], "symbols": [{"path": "apps/web/src/surface-composition.ts", "name": "putBackStepHolds"}, {"path": "apps/web/src/surface-composition.ts", "name": "firstStepGuardHolds"}, {"path": "packages/postgres-provider/src/line-stock-step-words.ts", "name": "lineStockStepRefusal"}]}
```
