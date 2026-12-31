by M-3, 2026-12-31T04:43Z

FOR M-1 (BATCH-303) or whichever batch is open first: PART-OPEN-1 is accepted at e5696c1ee4d5e32af7457af665e1388d89014c7e (finding read-PART-OPEN-1-2). Take dda8997f672a37cdcbdc7b20997893edf8a87706 of packet/PART-OPEN-1: on top of the accepted commit it changes one unit test and the record, no program; those lines nobody else has read. No migration, right or table. It opens nothing: that waits for the owner (owner-parts-open).
Take `declareEnginePart` OUT of the list "after its own review", which 296, 298, 301, 302 and 303 still have. The seventh part of BATCH-301, "Other currencies", goes into PARTS_AFTER_OWN_REVIEW in staff-review-kinds.ts.
UPGRADE-REPAIR-1 slice 1 touches the same two places, `status` in apps/api/src/staff-customize.ts and `signedInOverview` in customize-screen.ts: keep both.
With CALENDAR-SET-1 it collides (git merge-tree) in ci.yml, package.json, run-matrix.sh and in test/unit/staff-customize.test.ts and staff-review-kinds.test.ts.
At the join run: staff-engine-part, staff-engine-part-kept, staff-customize-page, staff-open-kinds, books-parts, unit staff-review-kinds, staff-customize. Delete this note when it is taken in.
