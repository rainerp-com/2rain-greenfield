# BUILDER-PROGRESS-RATE-1 — Choose a separate unit rate on a partial delivery

Status: Merged in [PR #304](https://github.com/rainerp-com/2rain-greenfield/pull/304) at `89760afc6`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49289736652).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49247402493

## Claims

A signed-in owner can add a separate unit rate to a progress entry on either a supply or demand plan. The record has its own required currency. Leaving the rate blank in the designer keeps the previous shape.

## Decisions

Use an exact decimal with precision 38 and scale 18. Carry the label through save and submit. Rebuild the proposed change on approval. Keep the quantity and unit checks on the original line.

## Slices

In the [staff test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49238288201/job/151478468836), the order rate was CAD 3.25. The entry retained CAD 3.375000000000000001 for 2.000000001 units. Confirmation prevented changes. Reopening released the quantity and allowed the same update to CAD 3.50. The demand plan retained its previous unpriced fields.

## Controls

Band B. [Four controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49238757515) check currency, precision, reserved labels and signed decisions. The same staff update ran on both sides of the lifecycle change.

## Gates

Astra accepted `f82a629c0`. The focused staff and progress tests passed. The local type check exposed a recursive inference in a test. An explicit return type fixed it. Astra accepted the final tree and all 14 preflight steps passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

Captures the actual rate only. No order comparison, physical movement, bill or posting follows from confirming progress.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PROGRESS-RATE-1","base":"b25b0b39e870bc1c3a084a62d8b08a7bba028a1c","head":"f82a629c00ed9f5f9b82bd35e89e7d90c4baefad","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-PROGRESS-RATE-1.expected-red.json","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"packages/customization/src/linked-document-draft.ts","name":"matchesLinkedDocument"}]}
```
