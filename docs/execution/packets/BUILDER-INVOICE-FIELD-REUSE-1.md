# BUILDER-INVOICE-FIELD-REUSE-1 — Change the invoice amount field

Status: Merged in [PR #327](https://github.com/rainerp-com/2rain-greenfield/pull/327) at `850637258`. [Queue CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49779796683) passed.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929

## Claims

Publish either of two money fields and read CAD 33.06 on the invoice and in the journal while the other field holds CAD 1.23.

## Decisions

The two stock setups differ. The unit check changes only the binding. Timing covers automated work, including checks that reject changed submissions.

## Slices

[Implementation at `61ac4899f`](https://github.com/rainerp-com/2rain-greenfield/commit/61ac4899f37459d2025d011c4e338f44bb9f2510). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49744658087).

## Controls

[Mutation checks](../../../test/evidence/BUILDER-INVOICE-FIELD-REUSE-1.expected-red.json) identify the assertion expected to fail for each changed condition.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49773233576) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929) checks the integrated tree at `441a95a2a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-INVOICE-FIELD-REUSE-1","base":"fe3adbaf574ee57fb82a1f690b971705602d4332","head":"61ac4899f37459d2025d011c4e338f44bb9f2510","changedPaths":["test/evidence/BUILDER-INVOICE-FIELD-REUSE-1.expected-red.json","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-issued-invoice.ts","test/postgres/staff-stock-cycle.test.ts","test/postgres/staff-stock-planning.test.ts","test/unit/customization.test.ts"],"symbols":[]}
```
