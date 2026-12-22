# P2P-MATCH-EVALUATION-1 — Retain a proposed charge and its company tolerance result

Status: Merged in [PR #316](https://github.com/rainerp-com/2rain-greenfield/pull/316) at `ce334a968`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49487672378).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49450946598

## Claims

An internal preview of a charge against posted stock retains the result, its line amounts, the source identities, the variance digest and the active company tolerance revision. It records no evaluation for a proposal beyond the posted quantity.

## Decisions

Hold the admitted pointer, release and fence, serialize with the existing company tolerance writer and read the posted facts for the selected deliveries together. Store one immutable explanation per successful preview. This history grants no permission and has no runtime table grants.

## Slices

The [database case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49442713191) used a published order and receipt. A CAD 20 example matched. A CAD 25 example was held at the default tolerance. At 25 percent it passed. All three results were read after commit. The old hold remained unchanged.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49442828685) cover release, membership, append-only storage, row security, tolerance serialization, price basis, recorded amounts, sources, revision and digest.

## Gates

Astra accepted `8a5510e36`. All 14 preflight checks passed.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-booked-inflow.test.ts`.

## Filed

The internal caller supplies authorized order rows and a proposed charge. The test uses a privileged connection and sets the tolerance by fixture. The posted read has gross quantities only. Before any issue, lock sources, deduct prior claims and evaluate the stored charge again. No issue or approval consumes these previews.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"P2P-MATCH-EVALUATION-1","base":"02677d8bae9504a5d7672eadf01fcfe2d5024a96","head":"8a5510e367820769cf1fd7bf64896c84284c5392","changedPaths":["db/migrations/0172_document_match_evaluations.sql","db/schema.snapshot.json","packages/postgres-provider/src/match-evaluation.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/P2P-MATCH-EVALUATION-1.expected-red.json","test/helpers/match-evaluation.ts","test/helpers/staff-fresh-inflow.ts","test/helpers/staff-planning-session.ts"],"symbols":[{"path":"packages/postgres-provider/src/match-evaluation.ts","name":"recordMatchPreview"}]}
```
