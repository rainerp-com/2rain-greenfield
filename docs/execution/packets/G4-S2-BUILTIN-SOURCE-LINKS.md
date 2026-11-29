# G4 s2 — Built-in source links

**Stopped on revision 1(c).** Executable tip `4be7cc5b1ea2ce5c8a357ddda3e463cf8b84e23d`.
The goal is “a link may start on any built-in header whose engine is blind to it, with the same company rule a tenant link gets”. No feature changes landed.
The [pinned inventory contract](../../../packages/domain/src/inventory/contracts.ts) marks four location fields `sameEntity` across inventory movement, transaction lines (from and to), and stock count. Location is tenant-shared.
[Storage lowering](../../../packages/compiler/src/storage.ts) passes those pins into `registerRelation`. In the committed application all four foreign keys target `(tenant_id, environment_id, record_id)`. Location has no `legal_entity_id`.
Revision 1(c) would therefore reject the uncustomized application. The lead needs to rule on applying the new guard to declared links while preserving the separately pinned field references, or charter a pinned-contract change.
The committed surface reader floor is 43. No rung was taken. A floor with a built-in link remains unmeasured.
Party needs a list block. Layer-A sources and built-in targets for new built-in links stay outside this packet. Editing a link after create is X23.
Owed after the ruling are the implementation, isolation and engine tests, files and controls CI, and Critical review. No evidence runs were dispatched.
