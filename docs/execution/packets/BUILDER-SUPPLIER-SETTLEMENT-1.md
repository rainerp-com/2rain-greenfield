# BUILDER-SUPPLIER-SETTLEMENT-1 — Publish an expense bill, supplier payment and allocation

Status: Merged in [PR #303](https://github.com/rainerp-com/2rain-greenfield/pull/303) at `9987e74c5`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49271685042).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49239653842

## Claims

A signed-in owner chooses a supplier relationship, names the bill, payment and allocation records, and assigns different numbering prefixes. Staff can pay the supplier and apply the payment in parts.

## Decisions

Compose two opposite payable documents and a separate allocation. Review the expense posting on the bill and the cash posting on the payment. Require both postings to survive approval. Keep allocation separate so the operator can see what remains open.

## Slices

The [staff case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49235775330/job/151470268855) used an independent approver. Two expense lines summed to CAD 32.47. A separate cash payment left both records open. Applying CAD 12.34 left CAD 20.13. The next attempt for CAD 20.14 failed. Applying the exact balance cleared both records without another journal.

## Controls

Band A. [Mutation checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49228424658) cover account choices, payment direction, application target, posting approval and carrying the decision through the signed form.

## Gates

Astra accepted `b25b0b39e`. The three [PostgreSQL files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49235775330) passed. The new supplier case runs separately from stock planning. Moving the baseline accounting case preserved its coverage within the shard limit. All 14 local preflight steps passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-supplier-settlement.test.ts`.

## Filed

Manual expense only. Accounts and access grants came from the fixture. This does not receive stock, match an order or issue a bank transfer. Staff operations use the gateway.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SUPPLIER-SETTLEMENT-1","base":"372e1e2d6665fa8848b14358ea5a0fa2a70ecf11","head":"b25b0b39e870bc1c3a084a62d8b08a7bba028a1c","changedPaths":["apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","test/evidence/BUILDER-DOCUMENT-HEADER-1.expected-red.json","test/evidence/BUILDER-SUPPLIER-SETTLEMENT-1.expected-red.json","test/helpers/staff-planning-session.ts","test/helpers/staff-supplier-settlement.ts","test/postgres/acct-doc-baseline.test.ts","test/postgres/staff-stock-planning.test.ts","test/postgres/staff-supplier-settlement.test.ts","test/unit/customization.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"draftSupplierSettlement"},{"path":"test/helpers/staff-supplier-settlement.ts","name":"staffSupplierSettlement"}]}
```
