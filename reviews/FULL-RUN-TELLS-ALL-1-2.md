Verdict: ACCEPT
0e0a1c26c02c68f58986b8f85af6a3cc80a22a06

Read: the difference eae5f39c56..0e0a1c26c0. Git only, no suite was run; `shardsWithOwnSteps` was tried by itself on the text of `ci.yml` and on changed copies of it.

## The must is cured
- `shardsWithOwnSteps` reads the steps of each job. On the real `ci.yml` it finds shard 1, "Check schema drift", again. The old words are still understood.
- So a full run that is red at the drift or the locale probe of shard 1 is refused by the small run ("cannot be repeated alone"), and everything runs.
- Other words on `matrix.` (another step to wait for, a second condition) throw. `decideNarrow` catches that and answers with the full run, never with a green.
- The build of its own in shard 189 is still no reason to refuse.
- The new test asks the real `ci.yml`, so it is red with the old reading, for the reason it names.

## The test in ci-tiers
It is turned round: every step after the first suite needs the words. I went through the steps it lets off: only keeping evidence, summing up times and the look for cleanliness. `success()`, a second `steps.`, a step that is not there and a suite as the thing waited for are refused, and a new `run: |` step without words is found.

## Musts
None.

## Should, no round needed
Neither stands in `ci.yml` today; both would let `shardsWithOwnSteps` pass over a step in silence:
- A condition in a folded block (`if: >-`) or written `matrix['shard']` gives no shard and no throw (tried). The comment above the function promises that it runs everything. Cure: throw on `if: >` or `if: |`, and look for `matrix` without the dot.
- A new check in all shards, without a condition on the shard, is not seen either; that was so before this work. Cure: in the shard jobs, any step that is not making ready, the build, the shard's own suite or keeping evidence counts as a step of its own.

## Not checked
A real red run on GitHub, as the record says itself.

## For the owner
Nothing: no right, table, login or function; only checks.
