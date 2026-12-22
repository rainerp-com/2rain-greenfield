# DOC-GRANTS-1 — the company owner may open, make, send and void documents

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Branch `packet/DOC-GRANTS-1` from `packet/BATCH-251L` at `b242149d0`. Tier: Critical (a permission change, migration 0223). Stops: none.

## Owner may change

**O1 (a), taken by the orchestrator, is a permission change.** The owner seat (role_key `staff-owner`) receives the rights below on every installed company, automatically, and nobody else does. It is one commit, `33d8a9812`: reverting that commit takes the whole change out (git then asks about `DOC-GRANTS-1.expected-red.json`, corrected later: delete it). The other choices were (b) the role form also offers them for a colleague (a later slice, ROLE-DOCUMENTS-1) and (c) the hosting company grants them by hand.

1. `northstar.documents:permission.view`, `.download`, `.upload` and `.void-signature`, on `northstar.documents:resource.attachments`.
2. `<app>:permission.document_attach_<type>`, for each active record type, new ones at the go-live that adds them. The shipped 40: bookkeeping_draft, bookkeeping_draft_line, customer_credit, customer_invoice, customer_invoice_line, customer_payment, goods_receipt, goods_receipt_line, inventory_movement, inventory_period_lock, inventory_transaction, inventory_transaction_line, item, item_alias, legal_entity, location, party, party_address, party_role, posted_stock_balance, price_list, price_list_assignment, price_list_entry, purchase_order, purchase_order_line, purchase_order_received, reservation, reservation_balance, sales_order, sales_order_line, sales_order_shipped, shipment, shipment_line, stock_count, stock_count_line, tax_code, vendor_bill, vendor_bill_line, vendor_credit, vendor_payment.
3. Only while the live design has a customer link: `northstar.contacts:permission.issue` and `.enroll`, on `northstar.contacts:resource.links`.
4. Only while the live design has a customer link: `northstar.app:permission.customer_disclose_legal_entity_name` (the company name) and `<app>:permission.customer_disclose_<field>` for exactly the fields those links print. The shipped design has no customer link, so 3 and 4 give nothing until the owner designs one.

## Today, gap, slice

- Today: the database checks these rights (0048, 0060, 0116, 0130), and `releasePolicyBindings` (`serving-gateways.ts:1054`) lists them, but they are not in the design's own `permissions`, so the seat (`staff_owner_seat_sync`, 0192) never held them. Only test fixtures granted them.
- Shown red first: on the base, the seated owner who opens a record's documents gets `DOCUMENT_REQUEST_REFUSED`. This settles the design's open question 2.
- Slice: migration 0223 adds `staff_owner_document_grants(definition)`, a list computed from the live design, and replaces the sync so the seat also gets that list. No table grant, no EXECUTE grant, no other role, no runtime code.
- Follow-ups, not built: the role form offering these rights (ROLE-DOCUMENTS-1); the statement and template rights that `releasePolicyBindings` also lists, which the design did not name.

## Claims

1. A person holding only the owner seat lists, downloads and generates a record's PDF, enrolls the customer and issues the link, through the product's document gateway and contact service.
2. A colleague holding every grant of the published Admin role has none of these rights and is refused listing and generating.
3. The seat's document rights equal the document part of `releasePolicyBindings` for active record types; a field no link prints stays undisclosed.
4. Without a customer link there is no contact or disclosure right; a retired record type gets no attach right.
5. Add-only: a right taken from the seat stays taken at the next go-live, which does add the new record type's attach right.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)

- typecheck 0 errors; eslint and prettier on touched files clean; `regen-shared --check` current; schema check PASS (223 migrations; snapshot captured on a C.UTF-8 cluster, only this packet's entries differ); full-replay snapshot regenerated, identical.
- PostgreSQL, added or touched: staff-owner-document-grants 1/1 (peak 399 MB; its fixture has a 2048 MB volume); staff-owner-seat-journey 1/1.
- PostgreSQL, neighbours that use the seat: staff-owner-seat-boundaries 2/2; engine-grants-explicit 6/6; by-name-narrows-holders 1/1; staff-published-assignment-part-1 1/1; staff-signin 10/10.
- Architecture: test-reachability with expected-red-live-target 38/38; `expected-red validate` OK. repository-hygiene 12/13: the matrix-lock case fails the same on the base in this sandbox.

## Controls (`test/evidence/DOC-GRANTS-1.expected-red.json`)

Each run red for its declared reason, then restored green, in the sandbox:
`owner-documents-owner-role-only`, `owner-documents-listed-fields-only`, `owner-documents-links-only-when-declared`, `owner-documents-revoked-stays-revoked`; and the re-pointed older `owner-seat-tenant-predicate`.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/staff-owner-document-grants.test.ts` (about 4 min). Expect 1 passing.
2. On an installed company, sign in as the owner and open any order: its documents section opens instead of being refused. Sign in as a colleague with the Admin role: it is still refused.

## Not verified

- The other PostgreSQL files that install a staff owner (about 45) were not run. Full CI, and the browser pages: no test here clicks the documents section on the signed-in ERP (SIGN-HOSTED-PROOF-1 does).
- Pressing "void signature" as the owner: the right is checked as held, not used. Upload is used only through Generate PDF.
- A company installed before 0223 gets the rights at its next go-live, not at the upgrade. There is no such tenant (ADR-0066).
- A disclosure right stays with the owner after its link is retired, because the seat is add-only. The link itself still limits what a customer sees.

## Decisions

- Number 0223, provisional: the loader refuses a gap after 0222, so "next free from 0226" cannot run on this base. Joined after batch 252 it must be renumbered; 0227 is also used on another branch.
- Attach rights cover active record types only, as the design says; `releasePolicyBindings` lists retired ones too, and the test compares after leaving those out.
- `owner-seat-tenant-predicate` (OWNER-SEAT-1) now points at 0223, which holds the live text of that function. The seat journey test expects the new rights; nothing in it was removed.
- The first push, `6912d0cb5`, had a schema snapshot in the wrong collation. It is reverted by `58d2f6ad4` and recommitted whole, because a force-push is not allowed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DOC-GRANTS-1","base":"b242149d0047c6d04523366251aa32a676163f60","head":"e670f698eb40537b6a04aa7b6233f2244eac90f6","changedPaths":[".github/workflows/ci.yml","db/migrations/0231_owner_document_grants.sql","db/schema.snapshot.json","docs/execution/packets/DOC-GRANTS-1.md","docs/operations/staff-signin.md","test/architecture/expected-red-live-target.test.ts","test/evidence/DOC-GRANTS-1.expected-red.json","test/evidence/OWNER-SEAT-1.expected-red.json","test/postgres/staff-owner-document-grants.test.ts","test/postgres/staff-owner-seat-journey.test.ts"],"symbols":[]}
```
