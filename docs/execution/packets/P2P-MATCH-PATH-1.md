# P2P-MATCH-PATH-1 — Find the original allocation from a published delivery type

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49411533163

## Claims

A delivery line type on a released priced supply plan identifies the matching progress allocation and original order. Quantity-only receipts cannot supply a posted price.

## Decisions

Use the existing progress binder, stock settlement read and worklist together. The receipt link is the earlier link from the delivery to the order. Keep it distinct from a link that charges the delivery.

## Slices

The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49402930946) takes its source path from the active definition after publication and retry. It uses those IDs to find the five units worth CAD 20 and reject the wrong quantity and price. A focused unit test also checks the field roles on a compiled release.

## Controls

Band A. [The controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49403299510) check confirmation, pricing, supply plan, measure, link, delivery and order identities, cost, currency and item.

## Gates

Astra accepted `aa57cd794`. All 14 preflight checks passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The new helper requires a verified package. It grants no read or posting permission. The test uses a database owner for the internal read and supplies sample charges. It does not install or post a bill.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"P2P-MATCH-PATH-1","base":"a7eb7a49d899a426b939b29d9b011dfc2be0d7e1","head":"aa57cd794f0e968647f946b0221336def39fa4c2","changedPaths":["packages/canonical-model/src/index.ts","packages/canonical-model/src/posted-delivery.ts","test/evidence/P2P-MATCH-PATH-1.expected-red.json","test/helpers/match-posted-source.ts","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-planning-session.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/canonical-model/src/posted-delivery.ts","name":"postedDeliveryPath"}]}
```
