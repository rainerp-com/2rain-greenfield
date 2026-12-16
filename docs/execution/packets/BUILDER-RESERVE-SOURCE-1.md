# BUILDER-RESERVE-SOURCE-1 — Resolve reservation sources from released demand and stock bindings

Status: Merged in [PR #324](https://github.com/rainerp-com/2rain-greenfield/pull/324) at `bf741045a`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49701016432).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49667042507

## Claims

The selector identifies published order lines that can supply a reservation. A caller supplying staff access must include both the order and its lines.

## Decisions

Use the active stock action on the order and require the demand calculation to count the same lines and confirmed issues. Reject changes to the released fields, including the unit. An omitted access list selects authoring mode. A staff caller must supply current permissions.

## Slices

The [six tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49664124221/job/152970620564) cover an owner-created order, altered choices, mismatched demand and withheld access to the order or its lines.

## Controls

The [ten controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49664136296) cover ownership, item, unit, scope, demand, identity and permissions. Each had to fail for the named reason and pass after restoration.

## Gates

Astra accepted `a989542fa`. All 14 preflight steps passed. The unit suite ran locally and on GitHub. The full branch checks passed.

## Test it yourself

Run `node --import tsx --test test/unit/reservation-source.test.ts`.

## Filed

The choice does not hold, release or consume inventory. Signed-in selection and storage binding remain separate work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESERVE-SOURCE-1","base":"a2969b6ab88023cd0c8c26df33869e1298221fc2","head":"a989542fa5310a708e8bf73eadfd463d4fe16ee3","changedPaths":["package.json","packages/customization/src/reservation-source.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-RESERVE-SOURCE-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/reservation-source.test.ts"],"symbols":[{"path":"packages/customization/src/reservation-source.ts","name":"reservationSources"},{"path":"packages/customization/src/reservation-source.ts","name":"resolveReservationSource"}]}
```
