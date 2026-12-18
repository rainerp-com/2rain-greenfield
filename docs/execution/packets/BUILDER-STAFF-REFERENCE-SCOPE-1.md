# BUILDER-STAFF-REFERENCE-SCOPE-1 — Distinguish company grants from access to shared lists

Status: Merged in [PR #335](https://github.com/rainerp-com/2rain-greenfield/pull/335) at `95b9a5faa`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49993818165).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127

## Claims

An assigned employee read order totals in the company. Location, party and item list requests each failed in the same release.

## Decisions

The test identifies the refused queries. It does not prove which policy check rejected a request or cover every lookup control. No permission changed.

## Slices

[Implementation at `8ede216cf`](https://github.com/rainerp-com/2rain-greenfield/commit/8ede216cff3d6bf033925371e01f1e8262b276ae). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982189921).

## Controls

Each resource has exactly one read grant for the test company. Each refusal must match the query, code and pinned release. The successful quantity reads and later revocation still run.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49985668138) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49986535127) checks the integrated tree at `ab32ef6c0`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-REFERENCE-SCOPE-1","base":"b2d4ae83b5073423d5110ddc7141e3e24a8da1ba","head":"8ede216cff3d6bf033925371e01f1e8262b276ae","changedPaths":["test/postgres/staff-published-assignment.test.ts"],"symbols":[]}
```
