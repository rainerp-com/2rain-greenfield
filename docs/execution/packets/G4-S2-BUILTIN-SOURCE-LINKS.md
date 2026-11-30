# G4-S2 — Built-in source links

Ready for independent Critical review on `packet/G4-S2-BUILTIN-SOURCE-LINKS`. CI tested executable tip `93bcaee808bababdf602ada47d16dfd143c8fc15`.
A link may start on any built-in header whose engine is blind to it, with the same company rule a tenant link gets. The drafter cases cover purchase orders linked to jobs and sales orders linked to deposit records.
Purchase and sales orders accept optional links to shared or same-company tenant records. Items and locations accept shared targets. Built-in family rules determine source ownership. Foreign keys between company-owned records carry the company on both sides.
The commercial read model forwards the scoped header. Both order lists and CSV exports use the joined label. The detail pages resolve labels through the target’s own query in the order’s company. The create picker uses the same scope.
PostgreSQL rejected a cross-company job and restricted archive of a linked job. A second tenant verified its release, passed the catalog check and produced identical posting results. Its conflicting PO Job link returned `LIVE_SET_SHAPE_CONFLICT` and the first tenant’s foreign key still rejected the cross-company job.
The surface reader floor measured 43 before and after the first order link. The compiled relation uses existing keys. This packet needs no rung or migration.
Four files passed and all five controls detected their mutations. [PostgreSQL and architecture runs](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46285149848) · [Expected-red controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46285149980)
To try it, open a purchase order create form in company A, choose an A job, and check its label on the order, in the list and in the CSV export.
Party awaits a list block. Layer-A sources and new built-in-to-built-in links stay excluded. Orders and records saved before a link is added keep it empty. Editing a saved link belongs to X23b, pending the ADR-0052 §4 decision and a versioned update contract. Review: Fable pre-check CLEAN, formal review MERGE (G4-S2-BUILTIN-SOURCE-LINKS-review.result.txt).
The independent Critical read and the train’s full run are owed. Review focus is company isolation in FK lowering and label reads, plus the shared-catalog conflict refusal. Isolation is also in the pre-first-tenant hardening read.
