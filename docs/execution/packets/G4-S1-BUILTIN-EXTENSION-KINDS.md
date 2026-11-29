# G4 s1 — Scalar extension fields on built-in records

Status: ready for the merge queue (review MERGE). Executable tip `03255eba4cb1badf951baa9664bc15893e9df991`. Non-Critical.
A built-in record type whose engine is blind to extensions takes every scalar extension field kind a tenant type takes. The same forms, pages and queries serve fabrication, distribution and field service.
Item, location, party, purchase order and sales order accept optional decimal, quantity, long text, currency and money. Money uses a fixed currency or a tenant currency field on that record.
Try asking Customize for item thickness to three decimal places or purchase-order over-receipt tolerance in kg to two decimals (evals G4S1A and G4S1B). Tolerance is stored only. Receiving does not read it.
Both tenants received seven units, shipped three and retained four. Movements, balances, projections, invoice amounts and Net 30 due dates matched. Every populated extension survived the engine steps. Editing an approved PO extension returned approval to “Not requested”.
Both tenants returned indeterminate with the sole finding `SOURCE_DOCUMENT_TYPE_UNRECOGNIZED` for the shipment companion. The source-document reconciler needs to verify the effects of that declared posting family. The test pins that gap: both tenants must reconcile identically with only that finding (main gap, owed to lane P, not an extension effect).
PostgreSQL, live-draft PO and both architecture files passed at 03255eba4 ([files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46281137429)); controls incl. the rewritten `logical-compiler-tenant-check-removed` went red as declared ([controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46281170771)). Earlier: [reconcile red](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46275513055), [fixture red](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46274736639).
Build and test TypeScript, touched-file lint and formatting, 24 logical-field tests, 44 drafter tests and APPLY-SPLIT digests passed locally.
The record check exited zero in build mode and reported the existing LINE-ROWS-1 missing packet trailer.
Links from built-ins stay in s2, platform-owned `location_type` choices in s3, and layer-A posting records and lines in lane P. First-party line tables remain refused.
No reader rung or preceding-binary proof is owed. Nullable columns use existing `addColumn` transitions and logical-field bindings. The stored definition and compiled projections gain no new key.
