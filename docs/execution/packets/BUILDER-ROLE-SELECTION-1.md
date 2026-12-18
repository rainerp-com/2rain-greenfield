# BUILDER-ROLE-SELECTION-1 — Propose a staff role from explicit active permissions

Status: Merged in [PR #341](https://github.com/rainerp-com/2rain-greenfield/pull/341) at `32f0ef154`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50208771039).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254

## Claims

Build a validated immutable proposal without changing membership. There is no authoring screen for this selection yet.

## Decisions

Keep role selection separate from access grants. Require existing authorization and approval for a payment application.

## Slices

[Implementation at `05ca85295`](https://github.com/rainerp-com/2rain-greenfield/commit/05ca85295e97502fc20701bac9f41e5ae0bae925). The following focused jobs passed for [test/unit/staff-role-selection.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157952718/job/154672972062).

## Controls

Compare the grants for two different selections on a published definition. Reject wildcard, inactive or reserved permissions. The guide grant calculation does not establish that a user can publish or assign a proposed role.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50164265355) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254) passed at `4ef08b558`.

## Test it yourself

Run `node --import tsx --test test/unit/staff-role-selection.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-ROLE-SELECTION-1","base":"9e57e223d17a08a7933434f49cf1ca279296b921","head":"05ca85295e97502fc20701bac9f41e5ae0bae925","changedPaths":["package.json","packages/customization/src/staff-role-selection.ts","test/architecture/repository-hygiene.test.ts","test/helpers/reachability-producers.ts","test/unit/staff-role-selection.test.ts"],"symbols":[]}
```
