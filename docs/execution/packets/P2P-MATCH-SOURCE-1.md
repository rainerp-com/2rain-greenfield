# P2P-MATCH-SOURCE-1 — Trace a charge to the posted amount on a delivery line

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49409046054

## Claims

Given the configured path and line identities, a private read can find the posted delivery value for the shared matching calculation. A reopened allocation cannot double the quantity. A retired movement cannot supply a charge.

## Decisions

Use the existing live quantity allocation and the immutable movement. Check its confirmation, stored cost, actual journal credit and clearing entitlement in the same company. Only a single matching source qualifies. Leave the reader internal and give the runtime roles no execute grant.

## Slices

The [signed-in PostgreSQL proof](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49398427211) used the receipt built by the owner after a reopen, confirmation and retry. Five units at CAD 4 matched CAD 20. At CAD 5 the calculation flagged a CAD 5 difference. A sixth unit was refused.

## Controls

Band A. [The price check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49398451741) compares the reviewed decimal with the frozen rational by cross multiplication. [Independent controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49396304098) cover the company, environment, tenant, document and line IDs, allocation, permissions, frozen cost, clearing and retirement. The damage probes run in a rolled-back test transaction.

## Gates

Astra accepted `a7eb7a49d`. All 14 local preflight steps passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The owner published the plan and receipt. A test harness passed example charges and a fallback price into the shared calculation. It used the untouched tolerance and no prior settlements. This read supplies original figures only. It grants no permission, locks nothing and saves no decision. Issue must lock the source and account for existing claims.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"P2P-MATCH-SOURCE-1","base":"83ca6679e336120beb50b1df370d21e5bf56a536","head":"a7eb7a49d899a426b939b29d9b011dfc2be0d7e1","changedPaths":["db/migrations/0171_match_posted_source.sql","db/schema.snapshot.json","test/architecture/expected-red-live-target.test.ts","test/evidence/P2P-MATCH-SOURCE-1.expected-red.json","test/helpers/match-posted-source.ts","test/helpers/staff-fresh-inflow.ts"],"symbols":[{"path":"test/helpers/match-posted-source.ts","name":"checkPostedSource"}]}
```
