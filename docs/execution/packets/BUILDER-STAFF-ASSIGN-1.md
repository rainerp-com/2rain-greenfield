# BUILDER-STAFF-ASSIGN-1 — Verify the first company role assignment boundary

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49766833407

## Claims

Verify the published stock permission in Admin. Sign in with a passkey and observe refusal of role listing and grant review for an owner lacking eligibility.

## Decisions

The test observes no new permission or assignment. Approval of the earlier publication uses a fixture.

## Slices

[Implementation at `2ffb52808`](https://github.com/rainerp-com/2rain-greenfield/commit/2ffb528082a2f2d60bce9e001c1d91699b8c51ec). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745128988).

## Controls

[Mutation checks](../../../test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json) identify the assertion expected to fail for each changed condition.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49765678205) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49766833407) checks the integrated tree at `c9234acfd`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ASSIGN-1","base":"61ac4899f37459d2025d011c4e338f44bb9f2510","head":"2ffb528082a2f2d60bce9e001c1d91699b8c51ec","changedPaths":[".github/workflows/ci.yml","package.json","test/evidence/BUILDER-REFUND-SETTLE-1.expected-red.json","test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-refund-settlement.test.ts"],"symbols":[]}
```
