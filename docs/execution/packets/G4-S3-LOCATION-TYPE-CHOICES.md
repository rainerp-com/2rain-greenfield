# G4-S3 — Tenant choices on Location type

CI tier: pending full
Ready for the train. Non-Critical. CI tested executable tip `19ba347bae39099a469958918b8a53553f2b4534`.
A platform choice field that no engine reads takes tenant options. A field an engine branches on never does. The same location form and inventory operations serve field repair, equipment rental and distribution.
Only `location_type` is allowlisted. Its tenant options use `custom_<field>_<slug>`. Options on tenant-created fields keep their existing ID format. All other platform choice fields, including status, payment terms and currencies, return `CUSTOMIZE_CHOICE_PLATFORM_OWNED`.
Try asking Customize to add Van to Location type. After activation, select Van on a location. The drafter evals cover Van and the named refusal for Net 90.
Van and Warehouse each received seven units, reserved and shipped three, then counted three against a book balance of four. Movements and balances matched. Both reconciled with the sole known shipment finding `SOURCE_DOCUMENT_TYPE_UNRECOGNIZED`.
The shared CHECK widened once via ADR-0064. The second tenant inserted Store and updated it to Warehouse with its original choice list. Divergent tenant domains still follow ADR-0064’s existing conflict rule.
Four CI files passed, and both the payment-term admission and fulfillment-read mutations failed their intended tests. [PostgreSQL and architecture](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46291213317) · [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46291213324)
The first run found a superseded pre-count aggregate. The fixture now verifies the three-unit aggregate after posting the count. [Earlier evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46290629322)
Build and test TypeScript, touched-file lint and formatting, 50 focused tests and the apply-split digests passed locally. Live-model evals were added and have yet to run.
No migration, reader rung or preceding-binary proof is owed. The stored and compiled formats keep their keys and reader floors. The record check reported the existing LINE-ROWS-1 missing trailer. Before strict name enforcement, resolve the build-mode `PRESS012` warning for the hand-kept allowlist entry.
