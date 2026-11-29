# X23 · Address fields on tenant line tables

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307957874
Note: full run on stack head 45e16ccd3 (G4-S1 + G4-S2 + X23a on main 52cef7342); migration renumbered to 0087, surface rung 71; G4-S1 reconcile assertion now expects consistent after RECONCILE-SHIPMENTS-1.
X23a is stacked with G4-S1 and G4-S2 for the merge queue. The pre-merge review tested `06667e18d93180c0b46cda3a40dc679085bed3d3`.
Rule 17 aims for a line row to take every field kind a record takes and for a link’s value to be editable after creation under the same company and lifecycle rules as at create.
A company-owned tenant line can hold an Address on either named table, for example a logistics stop or a service visit. The header’s stored company scopes provider calls. The header’s lifecycle guards typed text and user pins.
A changed address revision can reuse its company installation’s matching pin until its original expiry. At the quota limit the typed address still saves. The line editor shows “Pinned” or “Map unavailable”. Provider coordinates stay in enrichment. Lists, print and exports expose user address data only.
Before the merge, 30 unit tests and the hosted line-address and hygiene suites passed. On the merged stack, TypeScript and all 14 preflight steps passed. The refreshed order renders and module name guard passed. [Surface and guard run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306817995) [Files run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46296719501) · [Earlier five-file run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46292377425)
Expected-red controls cover the forged floor and cross-company pin reuse. Main at ac6675b43 lacked the CONTROL-ROT-2 test. Its unmodified gate expected 324 classified targets and found 329. Its analyzer found the X23 target live and the same ten superseded targets as on main. [Controls run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46296719528)
Migration 0087 adds the digest index and scoped enrichment routine. A line Address requires surface reader rung 71. Compiles without one retain their original bytes. Both regenerated snapshots matched after renumbering. The migration’s isolation read is owed. [Snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46304917173) · [Merged PostgreSQL and hygiene tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46304926447)
First-party lines, line layout customization, map placement and route display stay outside the line-address eligibility rule. New links on published tenant types and intervals on lines remain excluded.
Rule-17 narrowing: links to a line row are now refused (base compiled them; no tenant or fixture used one)
X23b covers assigning a vehicle or driver to a saved leg and adding a job to a previously saved PO. It awaits the ADR-0052 §4 decision and a versioned update contract.
Try `node --import tsx --test --test-name-pattern="company-owned line addresses" test/unit/line-rows.test.ts`.
Before the first tenant, the actual preceding serving binary must answer a query on its preceding release and refuse the new line Address by its surface reader requirement.
CI tier: pending full
