# CI-EVIDENCE-DOWNLOADS-1 — Collect executed-file evidence in smaller batches

Status: Merged in [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) at `f4fc85482`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467

## Claims

After 136 successful jobs the previous [pull request run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49857807768/job/153657662721) failed during artifact download. The log recorded 323 ListArtifacts timeout messages. The six patterns select all 131 execution artifacts once, in groups of 23, 22, 22, 21, 21 and 22 on that run.

## Decisions

The action starts the matched downloads before it waits for completion. Six steps add five list calls. The architecture test checks the declared groups. Only a live matrix can demonstrate transfer behavior. Run and attempt checks, producer dependencies and file comparison remain in force.

## Slices

[Implementation at `19c1ec09d`](https://github.com/rainerp-com/2rain-greenfield/commit/19c1ec09dc1cbb95960a4538d9b384a2a1515616). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49865984220).

## Controls

Independent changes removed a group, overlapped groups and joined two groups beyond the batch limit while retaining complete coverage. All three controls failed as expected and passed on restoration.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49876780458) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467) checks the integrated tree at `e5fa0443e`.

## Test it yourself

Run `node --import tsx --test test/architecture/test-reachability.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CI-EVIDENCE-DOWNLOADS-1","base":"2c23ddaeb85548d83c57f33c7b644b726319c0d5","head":"19c1ec09dc1cbb95960a4538d9b384a2a1515616","changedPaths":[".github/workflows/ci.yml","test/architecture/test-reachability.test.ts","test/evidence/CI-EVIDENCE-DOWNLOADS-1.expected-red.json"],"symbols":[]}
```
