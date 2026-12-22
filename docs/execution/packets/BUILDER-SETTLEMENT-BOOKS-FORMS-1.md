# BUILDER-SETTLEMENT-BOOKS-FORMS-1 — Use the company forms for payable and cash accounts

Status: Merged in [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) at `f4fc85482`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467

## Claims

The purchaser adds the payable account only after the expected missing account refusal. Cash is added for supplier payment. The test compares the receipt returned on a second submission with the first and checks the stored facts.

## Decisions

This proves same-instance recovery of the receipt. A server can serve the completed task from its own cache. The test does not require another invocation or show that a different server would recover the same task.

## Slices

[Implementation at `faba4c2b0`](https://github.com/rainerp-com/2rain-greenfield/commit/faba4c2b0dd95bd5601e2726c3123e9da2a0aea5). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49873874455/job/153691274033).

## Controls

The [form test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49873874455/job/153691273971) retained the denied and provisioned cases. The purchase test retained approval and retry checks and matched the posted accounts.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49876780458) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467) checks the integrated tree at `e5fa0443e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SETTLEMENT-BOOKS-FORMS-1","base":"eac7fee50b8759b3ecbe79ec5c875f9cce64197e","head":"faba4c2b0dd95bd5601e2726c3123e9da2a0aea5","changedPaths":["test/helpers/staff-books-form.ts","test/helpers/staff-books-start.ts","test/helpers/staff-receipt-payment.ts","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
