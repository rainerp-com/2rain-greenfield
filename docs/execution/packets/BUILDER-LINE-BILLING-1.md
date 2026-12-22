# BUILDER-LINE-BILLING-1 — Settle a selected charge on a configured outgoing request

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

The existing billing engine uses the chosen money field on an owner-designed outgoing request. A posted receipt settles the resulting invoice once.

## Decisions

Choose the second of two distinct monetary fields. Use a declared invoice, receipt and application. Inspect the persisted results before and after replay.

## Slices

The [PostgreSQL test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49165778158/job/151244972048) issued CAD 33.06, voided a wrong-party receipt and applied the right receipt. Receivables and both open balances reached zero. Revenue and undeposited funds each totalled CAD 33.06 on opposite sides.

## Controls

Both billing choices map to their own field. The charge differs from both the discount and the rate product. Wrong-customer and excess applications fail. The test compares the original documents, active allocation, journal identities and exact legs before and after replay.

## Gates

Astra accepted `e3b216dec`. The revised receipt and invoice read-back checks passed. The file is on shard 85.

## Test it yourself

Run `node --import tsx --test test/postgres/builder-line-billing.test.ts`.

## Filed

The test starts from an installed configuration and supplies test permissions and ledger accounts. It does not include physical shipment, bank settlement or a signed-in invoice setup.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-LINE-BILLING-1","base":"fa1735348a936e4ffa0e5b756c1f8f9854132df5","head":"e3b216dec29734686f13534979e5f8a00711e341","changedPaths":["test/postgres/builder-line-billing.test.ts"],"symbols":[{"path":"test/postgres/builder-line-billing.test.ts","name":"application"}]}
```
