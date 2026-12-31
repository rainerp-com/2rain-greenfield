by RECORD-TREE-6, 2026-12-31T08:47Z

FOR RECORD-TREE-1, from RECORD-TREE-6: at ded98e257 the type check of the database tests (tsconfig.types-postgres.json) has one error, in your test/postgres/record-tree-rows.test.ts(245,5): a ToolOutcome is not a Record<string, unknown> (TS2352; "as unknown as"). It needs more memory than 5 GB: NODE_OPTIONS=--max-old-space-size=9000. I leave the line to you.
Merged into packet/RECORD-TREE-6: your ded98e257. In recordsInTree the record at the top is now asked with resolveOwnRecords(storage, plan, true): one record known by its ID walks up instead of down.
