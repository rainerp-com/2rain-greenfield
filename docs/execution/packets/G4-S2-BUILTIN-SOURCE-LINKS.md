# G4-S2 — Built-in source links

Status: implemented on `packet/G4-S2-BUILTIN-SOURCE-LINKS` over `00dc20bbe`. Files and controls evidence pending.
A link may start on any built-in header whose engine is blind to it, with the same company rule a tenant link gets. Fabrication and field repair can link orders to jobs, and distributors can link orders to deposits.
Purchase and sales orders accept optional links to shared or same-company tenant records. Items and locations accept shared targets. The compiler reads built-in ownership from its family contract; owned-to-owned foreign keys carry the company on both sides.
The commercial read model forwards the scoped base row. PO list, SO list and both CSV exports use the joined label. Both detail pages read the target through its own get in the order’s exact company. The create picker uses that same scope.
A shared built-in table admits one physical shape per link label across tenants. The four pinned inventory field references retain their released keys.
Surface reader floor 43 before and after the first built-in order link. Existing compiled relation keys suffice. No rung or migration.
Try it: on a PO create form in company A, search its Job picker. Create with an A job, then open the order, its list and its CSV.
Party awaits a list block. Layer-A sources and new built-in-to-built-in links stay excluded. Editing a saved link is X23.
Owed: files and controls evidence, independent Critical read and the train’s full run.
