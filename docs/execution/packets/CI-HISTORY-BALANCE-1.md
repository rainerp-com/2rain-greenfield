# CI-HISTORY-BALANCE-1 — Balance the two repository history checks

Status: Merged in [PR #334](https://github.com/rainerp-com/2rain-greenfield/pull/334) at `8e92ac211`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982481257).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095

## Claims

A supplemental check timed out. Moving the common boundary reduced the larger of the two measured history ranges from 1.74 to 1.20 GB of local diff data.

## Decisions

The linked incident is the earlier timeout. The combined matrix checks the new split. The first combined run took 839 and 888 seconds versus 382 and 649 seconds in the previous queue run. The gap shrank but both jobs took longer. No speedup is established.

## Slices

[Implementation at `79040ffec`](https://github.com/rainerp-com/2rain-greenfield/commit/79040ffecf593b23622b0e761476997f9b883dd2). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958252469).

## Controls

On a local snapshot both splits counted the same 10,749 commits exactly once. Unequal boundaries detected both dropped and duplicate commits.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49975511211) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095) checks the integrated tree at `b2d4ae83b`.

## Test it yourself

Run `node --import tsx --test test/integration/security-scan-contract.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-HISTORY-BALANCE-1","base":"0e963cb6a47154222439cc092af45d10b4554989","head":"79040ffecf593b23622b0e761476997f9b883dd2","changedPaths":[".github/scripts/run-security-scans.sh"],"symbols":[]}
```
