# X40-WAREHOUSE-D1

- **Status** — D1a and D1b built on code tip `0cede884eb7dfbed8a6898303ea2661eaff58506`. Provisional operation rung 17 and query rung 10. No migration. [Eight PostgreSQL and architecture tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310999272) and [all five expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311003262) passed.
- A revision-checked move changes one declared acyclic self-reference under a graph lock for retail shelves, manufacturing assemblies and consulting departments.
- A company-scoped read totals complete, unit-compatible facts and holds over a declared subtree for distribution stock, construction materials and service capacity.
- Writers — `#post` checks stored company, item, place and unit for adjustments, paired transfers, counts, goods receipts, shipments and their compensations. `executeFulfillmentLifecycle` checks the stored reservation, revision and company for reserve and release.
- `rebuildPostedStockBalances`, `rebuildReceivedQuantities` and `rebuildFulfillmentProjections` replay scoped stored facts. `reconcile` independently compares them. A move writes one edge and its audit receipt. The test compares whole movement rows.
- Narrow — optional shared self-reference and one-company read. D1c archive guards await X9. D1d root admission and D2+ are separate. Review graph-first locking, all-company authority before replay and missing contributors. First-tenant handoff for `FIRST-TENANT-OWED.md` includes predecessor binaries serving old releases and refusing O17/Q10 by name, plus rollback, rebuild and lost-reply retry drills.
- Test it yourself — in Locations move a stocked bin between roots, then select each root in Stock by item. The bin’s quantity and holds follow it. The company total stays fixed.
- checklist: pass — 1. Place and contributor reads require their grants and the selected company. Foreign, unknown and unreadable roots return identical semantic response bytes.
- **2.** The declarations select behavior. The operation and query ladders gate readers. The four preceding application releases and bootstrap compare byte-identically.
- **4.** Missing, archived or mixed-unit contributions withhold dependent figures. A complete empty set yields zero.
- **6.** UI, workflow, import and agent operation invocations share the governed executor. Create, move, archive and restore serialize on the declared edge. Move, archive and status require every active company.
- **7.** The PostgreSQL evidence exercises the governed operations, existing location behavior and exact refusal envelopes. The request-boundary architecture check passes.
- **8.** Every SQL control preserves its bound parameters. Controls remove serialization, omit an intermediate place, widen the company read, substitute zero or skip company approvals.
