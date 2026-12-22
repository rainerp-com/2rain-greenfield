# DISCOVERY-FLOW-2 - let a new block register without rewriting industry walkthroughs

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730

Today: the fab, logistics and rental walkthroughs required the drafter registry to match each
step exactly (`assert.equal(isDrafterKind(kind), step.registered ?? step.drafter)`), so merely
registering a kind failed them. `test/helpers/discovery-step.ts` existed only on PR #280.
Missing: coverage that fails on a loss and only reports a gain.
Slice: port that helper (coverage only) and use it in those three walkthroughs. Test only.
Follow-ups: the same exact assertion is still in `dist-discovery` and `handyman-discovery`
(both newer than the design, which names three); they can use the same helper.

## Claims

1. A step that needs its kind still fails if the kind leaves the drafter registry.
2. A newly registered kind on a step that did not need it is printed as a diagnostic.
3. Outcome, exact message and compile checks are unchanged.

## Decisions

- Not ported from #280: matching three billing refusals (B24, L62, S36b) by code only. Billing
  is built now and those messages state real rules, so that would have weakened the tests.
- A registry entry does not prove a variant drafts; update the step when it does.
- No migration, permission, runtime code or release change.

## Gates (Node 22.22.2, sandbox)

- `test/unit/*-discovery.test.ts`: 337/337, serial.
- `test/unit/discovery-step.test.ts`: 2/2. Typecheck, eslint, prettier, regen `--check`: clean.
- `repository-hygiene`: 12/13. Test 9 fails the same way on the untouched base `cacd284d7`
  (`docker ps failed`: no Docker here).
- No PostgreSQL file was added or touched, so none was run.

## Controls

- `discovery-lost-drafter-coverage`: 1 killed, restored, 2 passing afterwards.
- By hand, not committed: `addLink` removed from `isDrafterKind` in a throwaway worktree; the
  rental walkthrough failed at S04 with `lost drafter coverage of addLink` (54/56).

## Owner may change

Nothing.

## Test it yourself

Run `node --import tsx --test test/unit/discovery-step.test.ts` (seconds). It shows that a new
block is only reported and a lost one fails. For the three businesses, run
`node --import tsx --test --test-concurrency=1 test/unit/*-discovery.test.ts`.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DISCOVERY-FLOW-2","base":"cacd284d75e0714d6a2b90c84a9d6dff62f288b3","head":"88d482ac3e8c869bc9ef2c8b5f33c2f25cd9f975","changedPaths":["package.json","test/architecture/repository-hygiene.test.ts","test/evidence/DISCOVERY-FLOW-2.expected-red.json","test/helpers/discovery-step.ts","test/helpers/reachability-producers.ts","test/unit/discovery-step.test.ts","test/unit/fab-project-discovery.test.ts","test/unit/logistics-discovery.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"test/helpers/discovery-step.ts","name":"checkDiscoveryStep"}]}
```
