# POSTING-RUNNER-1 — Keep inventory posting within the existing runner budget

Status: Merged in [PR #291](https://github.com/rainerp-com/2rain-greenfield/pull/291) at `80b48009e`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49148126680).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49137273311

## Claims

The fulfillment file runs with general PostgreSQL shard 81. Inventory posting still runs both posting and shipment reconciliation. The change affects placement alone.

## Decisions

Move one complete file. The fulfillment test took 124 seconds before the move. Its 150-second estimate brings shard 81 to 450 of the existing 480-second budget.

## Slices

The previous inventory runner exhausted its 30 minutes after 23 passes on both the PR and its merge queue run. The same routing in the shipment candidate ran [all nine checks on shard 81](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49135067151/job/151147006418) and [the remaining inventory checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49135067151/job/151147001960) under the original deadline.

## Controls

All 21 reachability checks passed locally. The full hosted gate verified actual file execution. No command, test body, timeout, workflow or required check changed.

## Gates

Astra accepted `990de7f03`. The full run includes signed-in document entry and the updated test placement.

## Test it yourself

Run `node --import tsx --test test/architecture/test-reachability.test.ts`.

## Filed

The full run demonstrates coverage. Runner duration varies with load.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"POSTING-RUNNER-1","base":"2f90cee39f0aa8b4f71742443eae4697dbf47a3c","head":"990de7f03bb080a83243661c30d4abdb611e7454","changedPaths":["test/postgres/fulfillment.test.ts"],"symbols":[]}
```
