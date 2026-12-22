# CI-WORKFLOW-REPLAY-BALANCE-1 — Run workflow replay alongside composed application verification

Status: Merged in [PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) at `807dcf69c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870228689).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627

## Claims

Workflow replay moved to PostgreSQL shard 103 and customer credit joined the second commercial suite. The two file tags changed. Test bodies, job count for this move, thresholds and timeouts stayed the same.

## Decisions

Replay took 759, 687 and 832 seconds on three #329 runs. The slowest affected job took 1290, 1153 and 1408 seconds. The next matrix measures this scheduling change alongside other work. The refund scenario adds its own separate shard.

## Slices

[Implementation at `13429f212`](https://github.com/rainerp-com/2rain-greenfield/commit/13429f212d0c64b6881475691fe85d0ca96eb02a). [Baseline timing](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49844344377/job/153586395878).

## Controls

The suite resolver assigns each of the nine affected files once. The full matrix checks executed files and their reachability.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49854428428) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627) checks the integrated tree at `605b48b89`.

## Test it yourself

Run `node --import tsx --test test/postgres/workflow-condition.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-WORKFLOW-REPLAY-BALANCE-1","base":"182bb398a2b858e5e14e720711d67e757cb77c64","head":"13429f212d0c64b6881475691fe85d0ca96eb02a","changedPaths":["test/postgres/customer-credit.test.ts","test/postgres/workflow-condition.test.ts"],"symbols":[]}
```
