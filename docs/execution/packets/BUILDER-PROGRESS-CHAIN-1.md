# BUILDER-PROGRESS-CHAIN-1 — Count returns and subsequent quantities against confirmed progress

Status: Merged in [PR #309](https://github.com/rainerp-com/2rain-greenfield/pull/309) at `af5cc71de`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49403384792).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49306342823

## Claims

A signed-in owner can add two records to a published progress type. The first records give-backs and the second caps further use at confirmed progress less those give-backs on each original line.

## Decisions

Reuse the existing progress engine and the same required origin, exact quantity and unit. Use a separate eight-member change after the first approval. Both header and both line reads are required. Offer the original progress only once. Reconstruct the approved change and compare all members.

## Slices

Both [database cases](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49294727150/job/151671136790) passed. The source was hidden without entry access. Switching between valid types failed on submission. Another person approved. Staff confirmed 10, gave back 2 and counted 5. The authorized read showed 3 available. Four was refused and 3 succeeded. A late return took the balance to negative one and blocked further use. Reopening that return restored zero. PostgreSQL held the expected three sums.

## Controls

Band A. [Ten controls and two updated anchors](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49296138569) cover eligibility, identity, subtraction, exact reconstruction and both signed actions. The previous rate and policy epoch controls follow the shared constructor and new choice.

## Gates

Astra accepted `6b6b37057`. All 14 local checks passed before the button inventory correction. The first full branch run found the new preview button missing from the inventory. The eight tour tests, format and lint then passed on the only changed test file.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-planning.test.ts`.

## Filed

This is a quantity limit. The follow-up records neither post a stock movement nor create an invoice. The test supplies staff grants and a separate approver.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-PROGRESS-CHAIN-1","base":"004005cd0b2ab8747460bca6741e027844c953cd","head":"6b6b37057cbf85aad9a801084d5cb752aea17d4e","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-DOCUMENT-HEADER-1.expected-red.json","test/evidence/BUILDER-PROGRESS-CHAIN-1.expected-red.json","test/evidence/BUILDER-PROGRESS-RATE-1.expected-red.json","test/helpers/staff-progress-chain.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftProgressChain"},{"path":"packages/customization/src/linked-document-draft.ts","name":"staffProgressTargets"},{"path":"test/helpers/staff-progress-chain.ts","name":"checkProgressChain"}]}
```
