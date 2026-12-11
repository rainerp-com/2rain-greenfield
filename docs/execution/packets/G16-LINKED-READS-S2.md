# G16-LINKED-READS-S2 — a line's stored value reads a number of its own header and stays current when the header changes

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: pending full
Critical: `release-verification-service.ts` (one line: a header operand bounds no probe). No migration; rung 109;
no stops. Branch from `origin/packet/TRAIN-3` `5ea65f0fd`. Design `docs/design-notes/G16-LINKED-READS-S2-DESIGN.md` (as built);
read `docs/execution/reviews/G16-LINKED-READS-S2-design-read.md` (GO, am. 1-15, narrow version per ruling).

## Claims

1. A line's stored value may read a number of its own header through the parent relation (`path`, one hop); any other
   link, money, dates, totals and restricted fields refuse at compile and at save with one binder sentence (C4).
2. A header edit or move-with-patch re-derives every live line reading a changed field in the same transaction,
   after the header's own derived values (C1; am. 5).
3. All or nothing: one line refusing refuses the header write; nothing changes (C2, I2).
4. Line writes read the header FOR NO KEY UPDATE (no stale create, am. 1); header writes take lines NOWAIT and refuse
   `MODULE_HEADER_LINES_BUSY` rather than wait (am. 2).
5. Header read only in the line's company; another company's id refuses `MODULE_DERIVED_HEADER_NOT_FOUND` (am. 7).
6. Lines take the parent's lock and maximum (1,000): 1,000 lines re-derive in one write, 1.4 s locally (am. 8).
7. Archived lines untouched; restore re-reads; each re-derived line bumps its version and is audited (I3, am. 10).
8. I6 classification, declared-role read proof (am. 6) and server-written refusal (am. 3) at compile and save.
9. Release integrity refuses dropped `headerDependents`; rung 109. Drafter offers "Header numbers"; MFG C05 compiles.

## Decisions

- Built from this tip without FAB F1/F2 (am. 13 said wait for the train; the orchestrator relaunched here): writers use
  today's module-wide `directlyWrittenEntityIds` (stricter); F1's `capabilityInserts` narrows it when it lands.
- ADR-0094 obligation 9 kept (header writes take lines NOWAIT, never wait; am. 2). Money through the hop refused outright, so no cost figure is copyable; cost sentence handed to FAB F5 / INV D11 (am. 11).
- Re-derived lines skip parent guards and line permissions (the header write is the authorized act); a progress edit
  touching a read field refuses by name; no `addDerivedValue` screen form exists here, so the drafter alone offers it.

## Controls (test/evidence/G16-LINKED-READS-S2.expected-red.json; 16 entries, all reproduced red and restored)

PG: `header-write-rederives-lines` (C1) → 2; `header-write-whole-or-nothing` (C2) → 3; `line-reads-header-under-lock`
(am. 1) → 4; `header-write-never-waits-on-a-line` (am. 2) → 4; `header-derived-before-lines` (am. 5, replaces C3) → 2;
`header-read-in-line-company` (am. 7) → 5; `re-derived-line-audited` (am. 10) → 7; `restored-line-rereads-header`
(I3) → 7; `header-read-takes-line-maximum` (am. 1, 8; unit + PG) → 6. Unit: `apply-refuses-as-compile` (C4) → 1;
`parent-relation-only` (am. 6) → 1; `classification-not-laundered` (C5) → 8; `header-total-not-read` (am. 4) → 1;
`server-written-header-refused` (am. 3) → 8; `line-readers-read-the-header` (am. 6) → 8; `pinned-dependents-checked` → 9.

## Gates (local, this sandbox; full CI rides a train)

typecheck, eslint, prettier; `test:unit` 1553/1553 (rental-customize-discovery under its unchanged 90 s); PostgreSQL
file 11/11 (~43 s local; postgres-64, estimate 200 s, shard 470 ≤ 480); reachability 20/20; `regen-shared --check`;
`check:app-release` (first-party release unchanged, no lineage rebuild); no SQL, no schema snapshot. All green.

## Test it yourself (under ten minutes)

`corepack pnpm dev`, manager, **Customize**: add **Work order** (Quantity: decimal 2) with a line table **Materials**
(Quantity per, Quantity required: decimal 2). Ask the assistant: *"On Materials, compute Quantity required = Quantity
per × the work order's Quantity."* Approve, activate. Work order 10, lines 1, 2, 0.5: required 10, 20, 5; edit it
to 4: lines show 4, 8, 2 at once. Through any other link: refused at save, "Show … as a column instead; …".

Filed: BOM-PLANNING (not on this base) owes am. 12's line; roles granted outside `staffRoles` escape the am. 6 proof.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "G16-LINKED-READS-S2",
  "base": "06238105369e45f496a4ebe3c4d2ac05057064c8",
  "head": "ee58e4450a4dffbfbbd62eb48b21f45ec2f8e7b3",
  "changedPaths": [
    "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/header-reads.ts",
    "packages/canonical-model/src/index.ts", "packages/canonical-model/src/line-totals-schema.ts", "packages/canonical-model/src/line-totals.ts",
    "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft.ts",
    "packages/customization/src/apply/derived-value.ts", "packages/customization/src/derived-value.ts", "packages/customization/src/render.ts",
    "packages/customization/src/targets.ts", "packages/customization/src/validation-draft.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/release-verification-service.ts", "packages/runtime/src/semantic-operation-gateway.ts",
    "test/architecture/repository-hygiene.test.ts", "test/evidence/G16-LINKED-READS-S2.expected-red.json", "test/helpers/linked-reads-s2-fixture.ts",
    "test/helpers/reachability-producers.ts", "test/postgres/g16-linked-reads-s2.test.ts", "test/unit/g16-linked-reads-s2.test.ts"
  ],
  "symbols": [
    {"path": "packages/canonical-model/src/header-reads.ts", "name": "declaresHeaderReads"},
    {"path": "packages/canonical-model/src/line-totals.ts", "name": "parseCompiledHeaderDependents"},
    {"path": "packages/canonical-model/src/line-totals.ts", "name": "termHeaderReads"},
    {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "rederiveHeaderLines"},
    {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "readHeaderOperands"}
  ]
}
```
