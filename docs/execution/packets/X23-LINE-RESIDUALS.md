# X23 · Address fields on tenant line tables

X23a implemented on the accepted ADR amendments at `355d1fbe0`. Targeted CI and schema snapshots pending.
Rule 17 aims for a line to take every field kind a record takes and a saved link to be editable under its original company and lifecycle rules. X23a covers addresses for logistics stops, service visits and hotel transfers.
Both named tenant line tables accept an Address. The stored header supplies company scope. A claimed enrichment reuses a matching company and installation pin until its original expiry. Quota exhaustion preserves the address.
Only company-owned tenant lines qualify. Layouts, map placement, route display, first-party lines and posted documents retain their existing eligibility.
X23b (editable links, including a job on a previously saved PO) awaits the ADR-0052 §4 decision and a versioned update contract. Links added to published tenant types, links targeting lines and intervals on lines remain excluded.
Migration 0084 adds a scoped enrichment routine and digest index. Surface rung 70 is provisional until integration. The train owes the full run and the migration’s isolation read.
Try `node --import tsx --test --test-name-pattern="company-owned line addresses" test/unit/line-rows.test.ts`.
Owed before first tenant: the preceding serving binary answers a query on the preceding release and refuses a release with a line Address by its surface reader requirement.
