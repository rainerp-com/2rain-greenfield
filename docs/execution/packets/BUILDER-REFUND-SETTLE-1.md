# BUILDER-REFUND-SETTLE-1 — Post and reverse a customer refund

Status: Merged in [PR #327](https://github.com/rainerp-com/2rain-greenfield/pull/327) at `850637258`. [Queue CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49779796683) passed.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929

## Claims

Apply CAD 30 once against CAD 50 of receipt credit, refuse an excessive application and restore the original credit and journal through reversal.

## Decisions

The test supplies the authenticated session, permissions and accounts. Refusing an application after issue does not prove a payout limit before issue. The range also registers the role assignment test.

## Slices

[Implementation at `7a7e41d20`](https://github.com/rainerp-com/2rain-greenfield/commit/7a7e41d20a97216d8b1a20eba769bca6c908009d). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745128988).

## Controls

[Mutation checks](../../../test/evidence/BUILDER-REFUND-SETTLE-1.expected-red.json) identify the assertion expected to fail for each changed condition.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49773233576) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929) checks the integrated tree at `441a95a2a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-settlement.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-SETTLE-1","base":"61ac4899f37459d2025d011c4e338f44bb9f2510","head":"7a7e41d20a97216d8b1a20eba769bca6c908009d","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-REFUND-SETTLE-1.expected-red.json","test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-refund-settlement.test.ts"],"symbols":[]}
```
