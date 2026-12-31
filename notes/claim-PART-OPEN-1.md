by M-3, 2026-12-31T03:50Z

CODE FINAL at 60563345d060ee0a961a3af71ae8bf08e2ebdf33 on packet/PART-OPEN-1, from main 19cfb859f3; its read is asked for (READ-PART-OPEN-1). `declareEnginePart` can be opened by the installer's command, and is not. No migration, right or table.
FOR THE JOINER: UPGRADE-REPAIR-1 slice 1 touches the same two places, `status` in apps/api/src/staff-customize.ts and `signedInOverview` in customize-screen.ts: keep both.
