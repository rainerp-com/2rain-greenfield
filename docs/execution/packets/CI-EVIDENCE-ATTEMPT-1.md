# CI-EVIDENCE-ATTEMPT-1 — Keep CI evidence within one run attempt

Status: Merged in [PR #333](https://github.com/rainerp-com/2rain-greenfield/pull/333) at `ef26d9d5f`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49967800434).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127

## Claims

Reachability and language uploads and downloads now use the same attempt number.

## Decisions

A partial retry can still fail if required jobs did not run. Keep full verification. An attempted replay of existing artifact names cannot verify a live retry.

## Slices

[Implementation at `26bdf959b`](https://github.com/rainerp-com/2rain-greenfield/commit/26bdf959bf9be94adeef7ceab22658a8813e3f85). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49927876430).

## Controls

All five hosted controls passed. A replay with attempt labels selected 131 current reports and excluded 75 old ones from the failed retry of [this run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49917708992).

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958818338) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49959503127) checks the integrated tree at `0e963cb6a`.

## Test it yourself

Run `node --import tsx --test test/architecture/test-reachability.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-EVIDENCE-ATTEMPT-1","base":"2b6e8829636f070f3d68fd294be61f82331e3b64","head":"26bdf959bf9be94adeef7ceab22658a8813e3f85","changedPaths":[".github/workflows/ci.yml","test/architecture/test-reachability.test.ts","test/evidence/CI-EVIDENCE-ATTEMPT-1.expected-red.json","test/evidence/CI-EVIDENCE-DOWNLOADS-1.expected-red.json"],"symbols":[]}
```
