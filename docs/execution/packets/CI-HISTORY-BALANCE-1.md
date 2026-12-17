# CI-HISTORY-BALANCE-1 — Balance the two repository history checks

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49972063472

## Claims

A supplemental check timed out. Moving the common boundary reduced the larger of the two measured history ranges from 1.74 to 1.20 GB of local diff data.

## Decisions

The linked incident is the earlier timeout. The combined matrix checks the new split. Local diff size does not establish hosted speed.

## Slices

[Implementation at `79040ffec`](https://github.com/rainerp-com/2rain-greenfield/commit/79040ffecf593b23622b0e761476997f9b883dd2). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49958252469).

## Controls

On a local snapshot both splits counted the same 10,749 commits exactly once. Unequal boundaries detected both dropped and duplicate commits.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49971293586) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49972063472) checks the integrated tree at `a6f856d14`.

## Test it yourself

Run `node --import tsx --test test/integration/security-scan-contract.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-HISTORY-BALANCE-1","base":"0e963cb6a47154222439cc092af45d10b4554989","head":"79040ffecf593b23622b0e761476997f9b883dd2","changedPaths":[".github/scripts/run-security-scans.sh"],"symbols":[]}
```
