# X39-UNITS-S1 · Save a measured quantity
Status · Owner-based entry verified. Fixed-code verification and saved decimal template members remain open. Executable tip `2ce283b31da80df73f0836b5cfd358646f38688c` on `packet/X39-UNITS-S1`. Operation reader 24 and migration 0093 after merging main at `51ce39750`.
Evidence · All five PostgreSQL files and all ten mutation controls passed on pre-merge tip `f548d6b7`. [Files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46308391550) · [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46308391487) · [Schema snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305754012).
Merge evidence · [Full CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46426359975) · [Both regenerated snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46422132737) · [Kg-to-each expected-red control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46422205570) · [Re-pointed controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46426968312).
A declared quantity group freezes the original entry, exact factor and base for a sawmill measuring lengths, a utility measuring water or a distributor counting cases.
Compiler-declared scenarios arrange related records through their registered creates and check persisted results through a query for a repair shop, packaging business or laboratory. Verification archives its catalogue fixtures.
A release swap protects saved measurements, including archived rows, for a clinic, fabrication shop or rental company. Critical review covers lookup locks, read grants, the pointer fence and independent verification.
A6 owner ruling amends ADR-0068. Precedence is direct owner, reverse owner, direct company, reverse company. Setup refuses a second live rule in either direction for the same scope and unit pair.
Slice 1 uses test declarations only. Fixed-code verification currently reserves the code across archive. Before first tenant, settle repeat verification, exercise the predecessor binary and complete worker, import and posting replay. First-party stock and pricing follow in later slices.
checklist: pass for admitted paths. Test it yourself with `node --import tsx --test test/unit/commercial-amounts.test.ts test/unit/line-totals.test.ts test/unit/line-fill.test.ts`.
1. Trusted tenant, environment, stored company and actual catalogue grants govern lookup. Hidden, foreign, archived and unknown inputs give the same refusal.
2. The declaration enables the feature. The reader registry supplies the floor.
4. Missing conversions refuse even for zero. Partial pairs refuse. An absent optional quantity stays absent.
6. Create, update, AI and both template insertions use the prepared row. Published templates accept a unit alone and refuse its application. A complete saved decimal member needs a contract decision. Workflow dispatch shares the interpreter.
7. The two measured PostgreSQL files and two touched unit files cover every test matching a changed refusal. The controls run both unit files.
8. Both lookup shapes and opposite-direction rule setup retain every bound SQL parameter.

Reviewed MERGE at `68dd2a44f` in `X39-S1-review.result.txt`. No first-party package may declare `quantityEntries` until F1 (repeat verification and reserved codes) and F2 (direct executor writes) close in FIRST-TENANT-OWED.
X29 line fill refuses measured mappings as `lineFill.measuredMapping` and measured scale operands as `lineFill.measuredScaleOperand`. The `x39-line-fill-measured-mapping` control admits a kg-to-each copy when the mapping refusal is removed.
owed: unit-aware line fill (convert or check source unit at preview/confirm)
Moved the measured-entry PostgreSQL file to shard 32 to fit the merged shard budget. The arithmetic and measured-declaration tests run in the existing commercial-amounts and line-totals suites.

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46556510861
PR: #178 https://github.com/rainerp-com/2rain-greenfield/pull/178
Combined from #170. The frozen quantity probe uses migration 0109. Measured entry requires operation reader 33.
```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "X39-UNITS-S1",
  "base": "51ce39750d3134ea66ca167d603dcddc7b773563",
  "head": "2ce283b31da80df73f0836b5cfd358646f38688c",
  "changedPaths": [
    "db/migrations/0093_frozen_quantity_probe.sql",
    "db/schema.snapshot.json",
    "packages/canonical-model/src/index.ts",
    "packages/canonical-model/src/line-fill.ts",
    "packages/canonical-model/src/normalize.ts",
    "packages/canonical-model/src/quantity-entry-schema.ts",
    "packages/canonical-model/src/quantity-entry.ts",
    "packages/canonical-model/src/reader-rungs.ts",
    "packages/canonical-model/src/schemas.ts",
    "packages/compiler/src/compiler.ts",
    "packages/compiler/src/coupled-record-witness.ts",
    "packages/compiler/src/projections.ts",
    "packages/compiler/src/quantity-storage.ts",
    "packages/compiler/src/verification.ts",
    "packages/postgres-provider/src/derived-value-admission.ts",
    "packages/postgres-provider/src/exact-unit-quantity.ts",
    "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/quantity-mutation.ts",
    "packages/postgres-provider/src/release-repository.ts",
    "packages/postgres-provider/src/release-verification-service.ts",
    "packages/postgres-provider/src/request-runtime-view-service.ts",
    "packages/runtime/src/semantic-operation-gateway.ts",
    "test/architecture/expected-red-live-target.test.ts",
    "test/evidence/X39-UNITS-S1.expected-red.json",
    "test/fixtures/g2/language-conformance/decisions/X39-UNITS-S1.json",
    "test/helpers/line-fill-fixture.ts",
    "test/helpers/line-totals-fixture.ts",
    "test/helpers/measured-entry-fixture.ts",
    "test/postgres/measured-entry.test.ts",
    "test/postgres/measured-template-lines.test.ts",
    "test/unit/commercial-amounts.test.ts",
    "test/unit/line-fill.test.ts",
    "test/unit/line-totals.test.ts"
  ],
  "symbols": [
    {
      "path": "packages/canonical-model/src/line-fill.ts",
      "name": "lineFillOperations"
    },
    {
      "path": "packages/postgres-provider/src/quantity-mutation.ts",
      "name": "prepareQuantities"
    }
  ]
}
```
