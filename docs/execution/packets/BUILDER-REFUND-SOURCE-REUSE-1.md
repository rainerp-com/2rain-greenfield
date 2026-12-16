# BUILDER-REFUND-SOURCE-REUSE-1 — Refund either customer credit source

Status: Merged in [PR #328](https://github.com/rainerp-com/2rain-greenfield/pull/328) at `46b45ec01`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49814564041).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49798651903

## Claims

Apply and reverse CAD 30 against a deposit or a receipt using the same payout engine. For a deposit, leave a separate receipt untouched. Refuse a direct handoff of a guided draft ID to staff review.

## Decisions

Only tests and test registration changed. Two added suites run in the local and hosted matrices. Neither the signed-in identity nor the accounts were set up from blank.

## Slices

[Implementation at `fb4c021b1`](https://github.com/rainerp-com/2rain-greenfield/commit/fb4c021b1cbf25576cc33de2e098c2fccf3872fa). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49782376404).

## Controls

[Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49782428629) check direct submission and the source used for payout. Both configurations share the same settlement assertions.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49793784924) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49798651903) checks the integrated tree at `87d0ee04f`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-deposit-settlement.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-SOURCE-REUSE-1","base":"004a76ba9ce8713b78c593410f53db932739242c","head":"fb4c021b1cbf25576cc33de2e098c2fccf3872fa","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-AI-REVIEW-1.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/staff-refund-settlement.ts","test/postgres/staff-deposit-settlement.test.ts","test/postgres/staff-guided-refund-review.test.ts","test/postgres/staff-refund-settlement.test.ts"],"symbols":[]}
```
