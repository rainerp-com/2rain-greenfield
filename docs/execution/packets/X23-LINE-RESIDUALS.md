# X23 · Address fields on tenant line tables

The [previous full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307957874) tested stack head `45e16ccd3` on main `52cef7342`. G4-S1 expects consistent shipment reconciliation after RECONCILE-SHIPMENTS-1.
X23a is stacked with G4-S1 and G4-S2 for the merge queue. The pre-merge review tested `06667e18d93180c0b46cda3a40dc679085bed3d3`.
Rule 17 aims for a line row to take every field kind a record takes and for a link’s value to be editable after creation under the same company and lifecycle rules as at create.
A company-owned tenant line can hold an Address on either named table, for example a logistics stop or a service visit. The header’s stored company scopes provider calls. The header’s lifecycle guards typed text and user pins.
A changed address revision can reuse its company installation’s matching pin until its original expiry. At the quota limit the typed address still saves. The line editor shows “Pinned” or “Map unavailable”. Provider coordinates stay in enrichment. Lists, print and exports expose user address data only.
Before the merge, 30 unit tests and the hosted line-address and hygiene suites passed. On the merged stack, TypeScript and all 14 preflight steps passed. The refreshed order renders and module name guard passed. [Surface and guard run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306817995) [Files run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46296719501) · [Earlier five-file run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46292377425)
On main `7c59b6f47`, CONTROL-ROT-2 classifies X23’s cross-company digest mutation in the live `platform.address_reuse_line_pin` function. The forged-floor control, four G4-S2 source-link controls and G4-S1’s rewritten logical-field control each target a unique TypeScript fragment.
Migration 0089 adds the digest index and scoped enrichment routine. A line Address requires surface reader rung 73. Compiles without one retain their original bytes. The migration’s isolation read is owed. Both committed schema snapshots match the [regenerated artifacts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46359802321) byte for byte.
First-party lines, line layout customization, map placement and route display stay outside the line-address eligibility rule. New links on published tenant types and intervals on lines remain excluded.
Rule-17 narrowing: links to a line row are now refused (base compiled them; no tenant or fixture used one)
X23b covers assigning a vehicle or driver to a saved leg and adding a job to a previously saved PO. It awaits the ADR-0052 §4 decision and a versioned update contract.
Try `node --import tsx --test --test-name-pattern="company-owned line addresses" test/unit/line-rows.test.ts`.
Before the first tenant, the actual preceding serving binary must answer a query on its preceding release and refuse the new line Address by its surface reader requirement.
CI tier: pending full
