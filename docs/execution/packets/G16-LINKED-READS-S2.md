# G16-LINKED-READS-S2 — a line's stored value reads a number of its own header and stays current when the header changes

Status: AMENDED (fix round done; full CI rides a train)
CI tier: pending full
Critical: `release-verification-service.ts` (a header operand bounds no probe). No migration; rung 109; no stops. Base
`origin/packet/TRAIN-3` `5ea65f0fd`. Design note (as built); design read GO (am. 1-15). Review findings 1-7 closed ("fix N").

## Claims

1. A line's stored value may read a number of its own header through the parent relation (`path`, one hop); any other
   link, money, dates, totals and restricted fields refuse at compile and at save with one binder sentence (C4).
2. A header edit or a move with a patch re-derives every live line reading a changed field, same transaction, after the
   header's own values (C1; am. 5; fix 3). No approved change writes a header with lines (edit only in the first state).
3. All or nothing: one line refusing refuses the header write; nothing changes (C2, I2).
4. Line writes read the header FOR NO KEY UPDATE (no stale create, am. 1); header writes take lines NOWAIT and refuse
   `MODULE_HEADER_LINES_BUSY` rather than wait (am. 2).
5. Header read only in the line's company; another company's id refuses `MODULE_DERIVED_HEADER_NOT_FOUND` (am. 7).
6. Lines take the parent's lock and maximum (1,000): 1,000 lines re-derive in one write, 1.4 s locally (am. 8).
7. Archived lines untouched; restore re-reads; each re-derived line bumps its version and is audited (I3, am. 10).
8. I6, the role read proof (am. 6) and server-written refusal (am. 3) bind every value showing a header field, also via
   row copies (fix 1); a selecting or filtering line query is a read, a sum cannot exist (optional), a total of one only
   on its header over its lines (fix 2); at compile and save, also after any later member (fix 6).
9. Release integrity refuses dropped `headerDependents`; rung 109. Drafter offers "Header numbers"; MFG C05 compiles.

## Decisions

- Built without FAB F1/F2 (orchestrator relaunch): module-wide `directlyWrittenEntityIds` (stricter) until F1 lands.
- ADR-0094 obligation 9 kept (header writes take lines NOWAIT, never wait; am. 2). Money through the hop refused outright, so no cost figure is copyable; cost sentence handed to FAB F5 / INV D11 (am. 11).
- Re-derived lines skip parent guards and line permissions (the header write is the authorized act); a progress edit
  whose patch holds a read field refuses by name, any other passes (fix 4); the drafter alone offers the value.
- Fix 5: X12's operand loop is the one refusal of a header total (now before the header checks; duplicate removed).
- Fix 7 (traced): no role reads change documents (TS readers take keys/principal; the condition function keeps declared
  fields, worker only), so `line.<id>.<field>` is withheld from none; a line's revision advances without its own document.

## Controls (test/evidence/G16-LINKED-READS-S2.expected-red.json; 24 entries, all reproduced red and restored)

PG: `header-write-rederives-lines` (update branch), `move-with-patch-rederives-lines` (fix 3), whole-or-nothing,
under-lock, never-waits, derived-before-lines, in-line-company, audited, restored-rereads, takes-line-maximum (+unit).
Unit: apply-as-compile, parent-only, classification (+fix 1), `header-total-not-read` (fix 5: the hop operand in
`termFields`), server-written, line-readers (+fix 1, 2), pinned; fix round: `header-read-closure` (1),
`filter-readers-counted`, `no-sum-of-a-stored-value`, `exposed-total-on-header-only` (2), `progress-edit-narrowed`
(4), `rechecked-at-save` (6), `change-document-values-unread` (7).

## Gates (local, this sandbox; full CI rides a train)

Fix round: typecheck, eslint, prettier; `test:unit` 1563/1563; PostgreSQL file 12/12 (~39 s local; estimate and
shard unchanged); `regen-shared` (nothing to regenerate, `--check` current); no SQL, no schema snapshot. All green.
rental-customize-discovery passes, limit unchanged: 91.9 / 94.1 s alone here vs 90.5 s at the pre-fix tip (this sandbox).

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
  "head": "e71083afb7d1729e715b46ec3fb9f87fe35f5348",
  "changedPaths": [
    "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/header-reads.ts", "packages/canonical-model/src/index.ts",
    "packages/canonical-model/src/line-totals-schema.ts", "packages/canonical-model/src/line-totals.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/projections.ts",
    "packages/customization/src/ai-draft.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/derived-value.ts", "packages/customization/src/derived-value.ts",
    "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/customization/src/validation-draft.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/release-verification-service.ts", "packages/runtime/src/semantic-operation-gateway.ts", "test/architecture/repository-hygiene.test.ts",
    "test/evidence/G16-LINKED-READS-S2.expected-red.json", "test/helpers/linked-reads-s2-fixture.ts", "test/helpers/reachability-producers.ts", "test/postgres/g16-linked-reads-s2.test.ts",
    "test/unit/g16-linked-reads-s2.test.ts"
  ],
  "symbols": [
    {"path": "packages/canonical-model/src/header-reads.ts", "name": "declaresHeaderReads"}, {"path": "packages/canonical-model/src/line-totals.ts", "name": "parseCompiledHeaderDependents"},
    {"path": "packages/canonical-model/src/line-totals.ts", "name": "termHeaderReads"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "rederiveHeaderLines"},
    {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "readHeaderOperands"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "progressEditTouchesHeaderRead"},
    {"path": "packages/customization/src/apply/derived-value.ts", "name": "headerReadsStatus"}
  ]
}
```
