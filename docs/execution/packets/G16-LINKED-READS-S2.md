# G16-LINKED-READS-S2 — a line's stored value reads a number of its own header and stays current when the header changes

Status: AMENDED (fix round 3 done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49026741451
Critical: `release-verification-service.ts` (a header operand bounds no probe). No migration; rung 114 (TRAIN-10; was 109); no stops. Base
`origin/packet/TRAIN-3` `5ea65f0fd`. Design note (as built); design read GO (am. 1-15). Review findings 1-7 closed ("fix N"); round 2 items 1, 4, 5 ("r2"); round 3 item 1 ("r3").

## Claims

1. A line's stored value may read a number of its own header through the parent relation (`path`, one hop); any other
   link, money, dates, totals and restricted fields refuse at compile and at save with one binder sentence (C4).
2. A header edit, a move with a patch or an applied approved change re-derives every live line reading a changed field,
   same transaction, after the header's own values (C1; am. 5; fix 3; r2 item 4, on a header editable in every state).
3. All or nothing: one line refusing refuses the header write; nothing changes (C2, I2). 4. Line writes read the header FOR NO KEY UPDATE (no stale create, am. 1); header writes take lines NOWAIT and refuse
   `MODULE_HEADER_LINES_BUSY` rather than wait (am. 2).
5. Header read only in the line's company; another company's id refuses `MODULE_DERIVED_HEADER_NOT_FOUND` (am. 7).
6. Lines take the parent's lock and maximum (1,000): 1,000 lines re-derive in one write, 1.4 s locally (am. 8).
7. Archived lines untouched; restore re-reads; each re-derived line bumps its version and is audited (I3, am. 10).
8. I6, the role read proof (am. 6) and server-written refusal (am. 3) bind every value showing a header field, also via
   row copies (fix 1); a selecting or filtering line query is a read, a sum cannot exist (optional), a total of one only
   on its header over its lines (fix 2); at compile, per member, and at save once on the final candidate (fix 6; r2 1).
9. Release integrity refuses dropped `headerDependents`; rung 109. Drafter offers "Header numbers"; MFG C05 compiles.
10. No progress cap reads its header, directly or via line values (a header edit would undercut done; r2 5; r3 1).

## Decisions

- Built without FAB F1/F2: module-wide `directlyWrittenEntityIds` (stricter) until F1 lands.
- ADR-0094 obligation 9 kept (header writes take lines NOWAIT, never wait; am. 2). Money through the hop refused outright, so no cost figure is copyable; cost sentence handed to FAB F5 / INV D11 (am. 11).
- Re-derived lines skip parent guards and line permissions (the header write is the authorized act); a progress edit
  whose patch holds a read field refuses by name, any other passes (fix 4); the drafter alone offers the value.
- r2 5 / r3 4 (accepted): that refusal is unreachable (a floor edit updates a child, which owns no lines): a backstop.
- Fix 5: X12's operand loop is the one refusal of a header total (duplicate removed).
- Fix 7 (traced): no role reads change document values but the worker's declared-field condition reader.

## Controls (test/evidence/G16-LINKED-READS-S2.expected-red.json; 28 entries, all 28 red and restored at r3 `d2e5cc868`)

PG: update branch, `move-with-patch` (fix 3), whole-or-nothing, under-lock, never-waits, derived-before-lines,
in-line-company, audited, restored-rereads, takes-line-maximum (+unit), `approved-change-rederives-lines` (r2 4; since BATCH-262 `approved-header-change-refused`: that shape no longer compiles).
Unit: apply-as-compile (r2: the one-by-one replay path), parent-only, classification, `header-total-not-read`,
server-written, line-readers, pinned, `header-read-closure`, `filter-readers-counted`, `no-sum-of-a-stored-value`,
`exposed-total-on-header-only`, `progress-edit-narrowed`, `rechecked-at-save` (re-check skipped),
`change-document-values-unread`; r2: `rechecked-once-per-save`, `progress-cap-not-header-read`; r3: `progress-cap-header-read-closure`.

## Gates (local, this sandbox; full CI rides a train)

r3: typecheck, eslint, prettier; `test:unit` 1569/1569; PostgreSQL file 13/13 (41 s; estimate, shard unchanged);
`regen-shared` current; no SQL; snapshots regenerated, identical (bar a two-overload order swap). 300 changes: 1 bind.
Discovery 52/52 under the unchanged 90 s limit (file 96 s alone, this sandbox).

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
  "head": "f0a16f7a5dc39674b0ea3eb0e8f6c56c0cd3ee19",
  "changedPaths": [
    "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/header-reads.ts", "packages/canonical-model/src/index.ts",
    "packages/canonical-model/src/line-totals-schema.ts", "packages/canonical-model/src/line-totals.ts", "packages/canonical-model/src/progress.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/projections.ts",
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
    {"path": "packages/customization/src/apply/derived-value.ts", "name": "headerReadsStatus"}, {"path": "packages/canonical-model/src/header-reads.ts", "name": "headerReadingFieldIds"}
  ]
}
```
