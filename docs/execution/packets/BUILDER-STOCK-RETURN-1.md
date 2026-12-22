# BUILDER-STOCK-RETURN-1 — Put back a whole stock slip

Status: Merged in [PR #294](https://github.com/rainerp-com/2rain-greenfield/pull/294) at `b41f38b5a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49178881319).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49161308057

## Claims

An author can offer a whole return on a stock issue. A worker prepares it from the original Taken slip. Confirmation reverses the original movements.

## Decisions

Use the original slip and its host in the authorized company. Require read committed isolation so the waiting check after the host lock sees a competing draft. Expose the return action and read-back on new opted-in designs only. Leave posting to the existing confirmation operation.

## Slices

The [staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49157570403) observed 20 units, 3 after issue and 20 after return under both costing choices. It verified the original movement link and the same draft on retry. The [two-line test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49161299685) found one pending draft after simultaneous requests, checked the restored quantities and issued again.

## Controls

[Seven controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49159286532) cover source state, duplicates, the return operation and navigation. [Isolation control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49161303771) removes the check under a stricter transaction default.

## Gates

Astra accepted `1996d0376`. TypeScript and focused checks passed. The gateway masks the internal isolation error. The test checks the public refusal, the database isolation read and the unchanged set of returns.

## Test it yourself

Run `node --import tsx --test test/postgres/line-stock.test.ts`.

## Filed

The test calls staff operations for confirmation. No browser click-through, partial return or credit memo is claimed. Astra also noted a pre-existing same-key replay edge when a direct caller supplies a different company address. The original company still requires authorization. Check the shared receipt handling separately.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-RETURN-1","base":"4eec1bd70770cf43fc89e6d21dadfb3c41ca4108","head":"1996d0376084250ad15cf4fb9f7723d223745f39","changedPaths":["apps/web/src/component-registry.ts","packages/customization/src/apply/line-stock.ts","packages/customization/src/line-stock.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/line-stock-draft.ts","packages/postgres-provider/src/line-stock-guard.ts","test/architecture/record-creation-writers.test.ts","test/evidence/BUILDER-STOCK-RETURN-1.expected-red.json","test/helpers/staff-document-stock.ts","test/postgres/line-stock.test.ts","test/postgres/staff-field-preview.test.ts","test/unit/customization.test.ts","test/unit/line-stock-customize.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/line-stock-draft.ts","name":"draftPutBack"},{"path":"packages/postgres-provider/src/line-stock-guard.ts","name":"requireLineStockIsolation"}]}
```
