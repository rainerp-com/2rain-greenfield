# BUILDER-STAFF-ASSIGN-1 — Verify the first company role assignment boundary

Status: Merged in [PR #327](https://github.com/rainerp-com/2rain-greenfield/pull/327) at `850637258`. [Queue CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49779796683) passed.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929

## Claims

Verify the published stock permission in Admin. Sign in with a passkey and observe refusal of role listing and grant review for an owner lacking eligibility.

## Decisions

The test observes no new permission or assignment. Approval of the earlier publication uses a fixture.

## Slices

[Integrated test and generated registry at `441a95a2a`](https://github.com/rainerp-com/2rain-greenfield/commit/441a95a2ab07578b9993129bfae3d92eeab7f174). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745128988).

The recorded range includes the payout and guided drafting work integrated between this test and the registry update. Regenerating the control index raised the classified count from 1,213 to 1,214.

## Controls

[Mutation checks](../../../test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json) identify the assertion expected to fail for each changed condition.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49773233576) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49774431929) checks the integrated tree at `441a95a2a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-ASSIGN-1","base":"61ac4899f37459d2025d011c4e338f44bb9f2510","head":"441a95a2ab07578b9993129bfae3d92eeab7f174","changedPaths":[".github/workflows/ci.yml","package.json","packages/customization/src/ai-draft.ts","packages/postgres-provider/src/customization-service.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-REFUND-CHOICE-LIVE-1.expected-red.json","test/evidence/BUILDER-REFUND-SETTLE-1.expected-red.json","test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-refund-draft.test.ts","test/postgres/staff-refund-settlement.test.ts"],"symbols":[]}
```
