# UNIT-THROUGHPUT-1 — Run the two long walkthroughs alongside the core unit suite

Status: Both hosted jobs passed their first timed run. Full integration checks pending.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49081819937

## Claims

All 171 unit test files stay required in both CI tiers and in the local unit command. Each job owns its executed-file evidence. Both jobs must pass before the final gate can succeed.

## Decisions

The combined job reached its 25-minute timeout during two full runs, [150949014920](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49072446037/job/150949014920) and [150963828896](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49077161182/job/150963828896). Move the two long Customize walkthroughs to their own runner. Keep the same job limits and the full original inventory. Keep local execution serial.

## Slices

The first hosted [169-file core job](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49080168948/job/150973257812) took 11 minutes 58 seconds. The parallel [two walkthroughs](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49080168948/job/150973258043) took 10 minutes 8 seconds. This measures the two job durations in one run. Other jobs and waits for runners still affect overall CI time.

## Controls

The CI tier and final result contracts require both producers. Reachability checks compare the combined commands and declared test files with repository discovery. The language coverage job consumes both suites under the same run token.

## Gates

Astra accepted b2fab1458. The focused architecture checks passed across runs. One repeat of the matrix lock control saw an active PostgreSQL suite. Repeating the isolated lock test after that suite ended passed. Regeneration, lint, formatting and the 171-file inventory comparison passed.

## Test it yourself

Run `pnpm test:unit` for the local aggregate. In hosted CI inspect Unit tests, Unit walkthroughs and the executed-file gate.

The original all-refs scan reported one historical synthetic UUID. The rerun includes the same exact fingerprint from c150bb57e that passed on the two related integration branches.

## Filed

Observe the next integrated run for bottlenecks before repartitioning further.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"UNIT-THROUGHPUT-1","base":"df33533f1c77f9231b61930893b6bb88a8d6dfce","head":"b2fab145860f91f269a49fe5ec34d0da3c4f3adc","changedPaths":[".github/scripts/check-ci-results.mjs",".github/workflows/ci.yml","package.json","test/architecture/ci-tiers.test.ts","test/architecture/main-push.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-reachability.test.ts","test/helpers/quick-ci.ts","test/helpers/reachability-producers.ts"],"symbols":[{"path":"test/helpers/reachability-producers.ts","name":"reachabilityProducers"}]}
```
