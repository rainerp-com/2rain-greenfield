# BUILDER-VALUED-DEMAND-1 — Choose moving average cost on outgoing plans

Status: Merged in [PR #297](https://github.com/rainerp-com/2rain-greenfield/pull/297) at `748a65b89`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49206429309).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49202511923

## Claims

A signed-in author can add an explicit moving average cost option to outgoing demand. The separate confirmation freezes known costs on the original issue and a full return restores them. The previous quantity-only option stays available.

## Decisions

Reuse line stock, item flow and the existing moving average engine. The saved choice binds the method. Require both planning and cost inputs. Keep unpriced units explicit. Disclose that the stock action does not create a cost of sales journal.

## Slices

The [staff case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49192858206/job/151332060758) submitted the combined plan, approved it separately and kept the unpriced units visible through issue and return. The [installed case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49195886178/job/151341703143) posted a priced receipt for 10 units at CAD 2.50. Issuing 6 left 4 on hand and froze CAD 15.00. The customer settled CAD 33.06. Returning the six restored the original cost and quantity without changing settlement.

## Controls

[Eight controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49193152962) cover eligibility, accounting disclosure, cost selection and reconstruction, quantity-only behavior, direction, stock confirmation and commitment. Changing valuation between preview, save and submission must fail. The receipt test checks stored cost components, original issue and return identity separately from the customer journals.

## Gates

Astra accepted `7c45a90f6`. The gateway scenarios use isolated PostgreSQL companies. The initial priced test used a noncanonical decimal and then checked an accounting table for an unenrolled receipt. The corrected test reads the posted movement and verifies both the receipt and its line. The focused tests, lint, TypeScript and preflight passed.

## Test it yourself

Run `node --import tsx --test --test-concurrency=1 test/postgres/builder-line-billing.test.ts test/postgres/staff-stock-planning.test.ts`.

## Filed

The receipt uses the supplied purchase order. This company has no inventory journal enrollment. A cost component is separate from a posting to inventory and cost of sales. No supplier bill, customer credit or complete cycle from blank is claimed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-VALUED-DEMAND-1","base":"8fd33ce2389d802758d24f26618412efb586eeaa","head":"7c45a90f6d3d603d8fe59847c2a15683277921f4","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/canonical-model/src/record-members.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-ITEM-PLANS-1.expected-red.json","test/evidence/BUILDER-VALUED-DEMAND-1.expected-red.json","test/helpers/builder-fulfillment.ts","test/helpers/builder-priced-receipt.ts","test/postgres/builder-line-billing.test.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftLinkedDocument"},{"path":"packages/canonical-model/src/record-members.ts","name":"isStaffStockPlan"},{"path":"test/helpers/builder-priced-receipt.ts","name":"receivePricedStock"}]}
```
