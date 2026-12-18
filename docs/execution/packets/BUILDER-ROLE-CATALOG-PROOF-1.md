# BUILDER-ROLE-CATALOG-PROOF-1 — Assign and revoke a role built from selected permissions

Status: Merged in [PR #341](https://github.com/rainerp-com/2rain-greenfield/pull/341) at `32f0ef154`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50208771039).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254

## Claims

A test release contains the proposed read and create permissions. The test supplies the first grantor. The signed-in owner can then assign and revoke the role by passkey. The selection still needs an editable publishing path.

## Decisions

Keep role selection separate from access grants. Require existing authorization and approval for a payment application.

## Slices

[Implementation at `36bec0f3c`](https://github.com/rainerp-com/2rain-greenfield/commit/36bec0f3cee7b0fd243fb996ad5685875725f361). The following focused jobs passed for [test/postgres/staff-published-assignment.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50161561298/job/154685763779).

## Controls

The member signs in separately. The test checks denial before assignment, a saved draft and read after assignment, no change after a refused update, and refusal to create another draft after revocation. Both tests in the file passed.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50164265355) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254) passed at `4ef08b558`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-published-assignment.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-ROLE-CATALOG-PROOF-1","base":"05ca85295e97502fc20701bac9f41e5ae0bae925","head":"36bec0f3cee7b0fd243fb996ad5685875725f361","changedPaths":["test/postgres/staff-published-assignment.test.ts"],"symbols":[]}
```
