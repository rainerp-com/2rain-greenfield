# BUILDER-STAFF-PUBLISHED-GRANT-1 — Verify access to a newly published stock action

Status: Merged in [PR #329](https://github.com/rainerp-com/2rain-greenfield/pull/329) at `3222d12b1`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49844344377).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836876197

## Claims

After the initial refusal, a test operator provisions eligibility. The owner signs a grant and a revocation with a passkey. The test observes the assignment and the invited member’s eligibility after verification.

## Decisions

This test keeps the initial refusal. It gives the owner eligibility through a test fixture and changes no production permissions. Provisioning the first real grantor remains open.

## Slices

[Implementation at `996ee91ef`](https://github.com/rainerp-com/2rain-greenfield/commit/996ee91ef878f3d07350e6f61da0cccd3f07a786). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49818974277/job/153496002360).

## Controls

[Grant controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49818986115) exercise both owner eligibility and verified revocation.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49835694593) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836876197) checks the integrated tree at `640d8d98e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-PUBLISHED-GRANT-1","base":"8c59b9e547ddb80af704e54ef3417dc643d86bd5","head":"996ee91ef878f3d07350e6f61da0cccd3f07a786","changedPaths":["test/architecture/expected-red-live-target.test.ts","test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json","test/postgres/staff-published-assignment.test.ts"],"symbols":[]}
```
