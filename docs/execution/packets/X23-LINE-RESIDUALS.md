# X23 · Address fields on tenant line tables

X23a design accepted 2026-11-29. Implementation and evidence pending. Starting tip `cf4005c491cb75e026783e6eeb77c6b815a12943`.
Rule 17 aims for a line to take every field kind a record takes and a saved link to be editable under its original company and lifecycle rules. X23a covers addresses for logistics stops, service visits and hotel transfers.
Only company-owned tenant lines qualify. Layouts, map placement, route display, first-party lines and posted documents retain their existing eligibility.
X23b (editable links, including a job on a previously saved PO) awaits the ADR-0052 §4 decision and a versioned update contract. Links added to published tenant types, links targeting lines and intervals on lines remain excluded.
Owed before first tenant: the preceding serving binary answers a query on the preceding release and refuses a release with a line Address by its surface reader requirement.
