# BUILDER-FULFILLMENT-1 — Check physical issue and customer settlement against one outgoing request

Status: Merged in [PR #295](https://github.com/rainerp-com/2rain-greenfield/pull/295) at `2b60b4faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49188209305).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49179336561

## Claims

One configured demand request supplies both a stock slip and a customer invoice. The stock balance survives receipt allocation and retries.

## Decisions

Select the existing line stock and billing actions independently. Read the slip line’s original request line, then compare the stored movement and balance identities throughout settlement.

## Slices

The [PostgreSQL run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49171151877) confirmed six units from ten and settled CAD 33.06. Four units remained. Company receivables and both open amounts reached zero.

## Controls

Preparing the slip leaves the ten units untouched. Preparing a second issue after confirmation raises the specific refusal for exhausted lines. The first test exposed the thrown refusal. This version checks its code and text.

## Gates

Astra accepted `3a135e758`. TypeScript and the focused gateway test passed.

## Test it yourself

Run `node --import tsx --test test/postgres/builder-line-billing.test.ts`.

## Filed

The setup installs a configuration with accounts and permission grants. The issue is quantity only. There is no cost of sales, reservation, partial shipment or bank deposit in this test.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-FULFILLMENT-1","base":"dab2883179ff996c9c5595e7dc8ae2ac86befe3b","head":"3a135e75807e36b3c9479f49c650b69cd82cf118","changedPaths":["test/helpers/builder-fulfillment.ts","test/postgres/builder-line-billing.test.ts"],"symbols":[{"path":"test/helpers/builder-fulfillment.ts","name":"fulfillRequest"}]}
```
