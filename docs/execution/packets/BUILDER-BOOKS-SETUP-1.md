# BUILDER-BOOKS-SETUP-1 — Determine required stock accounts

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Compare each published action with the existing company mapping and report missing accounts.

## Decisions

These reads neither select accounts nor change the books. Owner confirmation remains open.

## Slices

[Implementation at `6cd51b0ae`](https://github.com/rainerp-com/2rain-greenfield/commit/6cd51b0aef5ba3dc21323a06c6373f638ba37f72). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[13 mutation checks](../../../test/evidence/BUILDER-BOOKS-SETUP-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/published-posting-requirements.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BOOKS-SETUP-1","base":"06f175412b5b4fcf9eb04525a0b60f17d6903689","head":"6cd51b0aef5ba3dc21323a06c6373f638ba37f72","changedPaths":["package.json","packages/customization/src/published-posting-requirements.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-BOOKS-SETUP-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/published-posting-requirements.test.ts"],"symbols":[{"path":"packages/customization/src/published-posting-requirements.ts","name":"planPostingSetup"},{"path":"packages/customization/src/published-posting-requirements.ts","name":"publishedPostingRoles"}]}
```
