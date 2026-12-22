# BILL-VOID-ACCOUNT-EVIDENCE-1 — Verify supplier posting accounts and both reversal checks

Status: Merged in [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) at `f4fc85482`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467

## Claims

The original and replacement bills and payment used the payable account created through the signed-in command. Payment also used the cash account returned by setup.

## Decisions

The form shows a refusal. It cannot identify the private SQL cause. The origin mutation rejects a valid digest and does not exercise a different stored journal.

## Slices

[Implementation at `2c23ddaeb`](https://github.com/rainerp-com/2rain-greenfield/commit/2c23ddaeb85548d83c57f33c7b644b726319c0d5). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49863568309).

## Controls

[One mutation](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49863568309/job/153654994680) omits a release. [The other](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49863568309/job/153654994739) inverts the origin check. Each made the unchanged void form fail. Both restored runs passed.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49876780458) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467) checks the integrated tree at `e5fa0443e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-VOID-ACCOUNT-EVIDENCE-1","base":"58fa50f188d069ffd64ebd40c16fa4b8a1176362","head":"2c23ddaeb85548d83c57f33c7b644b726319c0d5","changedPaths":["test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-VOID-ACCOUNT-EVIDENCE-1.expected-red.json","test/helpers/staff-receipt-payment.ts","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
