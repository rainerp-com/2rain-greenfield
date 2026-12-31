by M-3, 2026-12-31T04:34Z

CODE FINAL AGAIN at e5696c1ee4d5e32af7457af665e1388d89014c7e on packet/PART-OPEN-1, from main 19cfb859f3: the must and the shoulds of its first read are cured, READ-PART-OPEN-1-2 reads that difference; not to be joined before its ACCEPT. `declareEnginePart` can be opened by the installer's command, for six parts by name, and is not opened (owner-parts-open). No migration, right or table.
FOR THE JOINER: UPGRADE-REPAIR-1 slice 1 touches the same two places, `status` in apps/api/src/staff-customize.ts and `signedInOverview` in customize-screen.ts: keep both. A waiting batch still names `declareEnginePart` on the list "after its own review": take it out. The seventh part of BATCH-301 goes into PARTS_AFTER_OWN_REVIEW in staff-review-kinds.ts.
