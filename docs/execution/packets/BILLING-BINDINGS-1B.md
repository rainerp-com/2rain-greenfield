# BILLING-BINDINGS-1B — Generate charges onto an invoice type from an earlier change (S22); possession billing stopped

Status: STOPPED — part 1 (S22) built and green; part 2 (1b, bill from booking possession) not started: no Customize member makes a tracked booking slot on main (`declareBookingSlot` is `fulfilment: z.literal('scheduled')`; tracked Start/Return is BOOKING-SLOT slice 2, on no branch, BOOKING-SLOT-UI-1 included). Design §9/§13 make that slot 1b's precondition and A5's gate.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47690956109

Branch `packet/BILLING-BINDINGS-1B` from origin/main 79fdcdac3. Tier Critical: `packages/postgres-provider/src/module-storage-materializer.ts` is a §4 Critical path (about 40 changed lines there). No migration, no reader rung, no new shard, no drafter row (no new member kind). Stop taken: STOP (b), the 1b precondition. The charter said BOOKING-SLOT-1 added tracked slots; on main it adds scheduled slots only.

## Claims

1. S22: `bindRatePlan` with `drafts` onto an invoice type created in an earlier change now compiles. The binding still relaxes Name and Line number (§1.1). The storage planner plans each relaxation as one `relaxNotNull` element (`DROP NOT NULL`), where before it refused with `COMPILER_STORAGE_RETYPE_UNSUPPORTED` (`rental-customize-discovery` S22 compiles; `billing-binding-customize` "binding onto an already-activated invoice type relaxes its Name and Line number in place" asserts exactly those two elements).
2. Only a pure relaxation is admitted (`isFieldRequirednessRelaxation`, `packages/compiler/src/storage.ts`). Two checks must both pass. First, the lowered columns are equal once the previous column is widened (`relaxesColumnRequiredness`). Second, the candidate's source field, set back to required, fingerprints to the stored fingerprint byte for byte. Refused, each with a test: a change in length, collation, search flag or default alongside the relaxation; an option relabel (visible only in the fingerprint); a business key; re-tightening (still `RETYPE_UNSUPPORTED`).
3. Stored values are kept. The materializer runs the field's `DROP NOT NULL` at prepare. The catalog becomes nullable, a stored name reads back unchanged, a blank name is accepted afterwards, and the catalog verifies with no drift once activated (PostgreSQL, `module-storage-transition`).
4. When two live roots hold the column as required and as relaxed, they merge to the optional column in both orders (pure test plus the PostgreSQL mixed-tenant run). The rule is the compiler's exported function, not a copy.

## Decisions

- S22 decided from the code: dropping the relaxation is impossible without changing Generate, because the compiler refuses a draft target with an unwritten required field. A relaxation that only drops NOT NULL is safe: it rewrites no row and can never reject a write. So the planner widens, and its other refusals are untouched. `relaxNotNull` already existed for relations (same compatibility cell and classification).
- Without the DDL, prepare fails loudly: its own catalog check refuses the column. Between prepare and activation, `verifyLiveCatalog` for a tenant still on the required root reports drift. This is the same leftover state ADR-0061 records for relation relaxation, asserted after activation, not before.
- 1a's design-note §1.1 line "a planner refusal is a re-baseline" is amended in place. The 1a pin of the refusal is flipped, not deleted.
- `enum-widen` control `widening-is-never-recognised` now points at the extended condition. Same mutation (refuse every transition), and it still fails as declared.
- postgres-40 estimate 68 → 88 s (shard total 459 of 480; the new PostgreSQL case ran in about 10 s locally).
- Part 2 is not built: building a tracked slot member is BOOKING-SLOT slice 2's job (another vertical, the same `booking-slot.ts`). A5 on a hand-written slot would not be the gate the design names.

## Controls

`test/evidence/BILLING-BINDINGS-1B.expected-red.json` (5, all TypeScript; the CLASSIFIED count is unchanged):
`bb1b-field-relaxation-never-planned` -> compiler "widens through one relaxNotNull element"; `bb1b-field-relaxation-skips-fingerprint` -> option-relabel case; `bb1b-field-relaxation-business-key` -> business-key case; `bb1b-field-relaxation-ddl-skipped` -> PostgreSQL prepare refuses the catalog; `bb1b-field-relaxation-merge-conflicts` -> merge in both orders. Plus the re-pointed `widening-is-never-recognised`.

## Gates

- Full CI on ff57a6df1 (the code; only this record follows): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47690956109 green.
- Controls on CI, all six failed as declared and were restored: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47690958635. Files mode (module-storage-transition, g2-module-storage, rental-customize-discovery, billing-binding-customize): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47690960925 green.
- Local: tsc, eslint, prettier clean; `check-expected-red.sh` validates, and `--run` reproduced all six with Docker. Unit 1118/1118 after the flip. Compiler 232/234 and architecture 366/368. All four misses are the environment: the Node pin (22.23.5 here), a commit missing from the shallow clone, and two lease tests that fail as root. The new PostgreSQL cases also pass locally.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, then `corepack pnpm dev`.
2. Customize: add record types "Client" (Name) and "Invoice" (Name, a currency field), each "Each record belongs to one company". Make Invoice a receivable with lines ("Invoice lines": Amount), as in the 1a example `apps/api/scripts/examples/service-billing.json`. Approve and Activate. Create one Invoice by hand with a name.
3. In a **new** change, draft the example's "Service order", rate plan and `bindRatePlan` members only (without the invoice members). The preview says Name on Invoice and Line number on its lines become optional. Approve and Activate: it activates. Before this packet it was refused at compile.
4. Open the hand-made Invoice: its name is still there. Generate charges on a Service order (1a steps 5-6) drafts an invoice with no name.
5. Automated: `node --import tsx --test test/unit/rental-customize-discovery.test.ts test/unit/billing-binding-customize.test.ts`, and with Docker `--test-name-pattern="relaxed" test/postgres/module-storage-transition.test.ts`.

## Owed

- 1b in full (possession source, usage query, R6/R7, `earlyReturn`, use-cursor fence `billing.sourceChanged`, Issue `openItem.lineSourceChanged`, A4/A5) once BOOKING-SLOT slice 2 lands a tracked slot with Start/Return. Charter it after that; no drafter exception was added.
- A PostgreSQL journey of S22 itself (bind onto a live invoice, then Generate). The planner and materializer path is proven generically here.
- A Critical read: the materializer diff is under the 400-line trigger, so a read is owed only by the stage-gate triggers; recommended because it touches storage.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLING-BINDINGS-1B","base":"79fdcdac3efdd4f89d7be78bc655afeba60ac18e","head":"ff57a6df177b26ea3186d193486c4fc5d314f037","changedPaths":["docs/design-notes/BILLING-BINDINGS.md","docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md","packages/compiler/src/index.ts","packages/compiler/src/storage.ts","packages/postgres-provider/src/module-storage-materializer.ts","test/compiler/g2-module-storage.test.ts","test/evidence/BILLING-BINDINGS-1B.expected-red.json","test/evidence/enum-widen.expected-red.json","test/postgres/module-storage-transition.test.ts","test/unit/billing-binding-customize.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/compiler/src/storage.ts","name":"relaxesColumnRequiredness"},{"path":"packages/compiler/src/storage.ts","name":"isFieldRequirednessRelaxation"}]}
```

## Review (2026-12-06)

Critical review: MERGE (docs/execution/reviews/BILLING-BINDINGS-1B-review.md). Follow-ups owed, none blocking:
- Scope: the planner change is general. Any required non-key field of any released record type can now be relaxed to optional, not only the invoice Name and Line number (review item 3).
- Production-latent: the merge tolerance does not compose with the two older tolerances (module-storage-materializer.ts:5694-5717); the prepare-before-live-root window (composed-application-runtime.ts:937-944) (items 1, 2).
- Nits: stale text in storage.ts:3880-3883 and ADR-0061:109-110; controls weaker than claim 2 reads; billing-binding.ts relaxes the first field by order, so a unique first field still fails with the raw compiler code (items 4-6).
- Readers of a null Name were only partly verified by the review.
