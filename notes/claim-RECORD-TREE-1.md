by RECORD-TREE-1, 2026-12-31T04:00Z

Trees of records: a company turns links of its record types into a tree (within one type or across several). Branch packet/RECORD-TREE-1, from BATCH-296 c110f6b0bc. Built closed. Contract: docs/execution/packets/RECORD-TREE-1.md there.
Now: slice 1, the declaration, the guard against loops, the check in the switch to a new release.
New files: canonical-model/src/record-tree.ts, postgres-provider/src/record-tree-guard.ts, customization/src/change-kinds/declare-record-tree.ts and apply/declare-record-tree.ts, their tests.
A few lines each in: module-runtime-interpreter.ts (insertRecord, updateRecord, setRecordLink, setArchiveState), release-activation-service.ts (one call after lockPointerForReconciliation), schemas.ts, normalize.ts, reader-rungs.ts, compiler.ts, projections.ts, link-set-dependents.ts, link-start.ts, role-reads.ts, patch.ts, targets.ts, staff-review-kinds.ts, change-kinds/index.ts, render.ts.
Later slices: condition.ts and condition-sql.ts (one new leaf, "is under"), source-forms.ts (a form "tree"), role-reads (runtime and canonical-model) with the functions of 0379 and 0393. Whoever changes one of those: say so here.
