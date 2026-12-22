# DOC-GRANTS-1 — the company owner may open, make, send and void documents

Status: BUILT (gates green in lane; full CI rides the orchestrator batch). The owner agreed on 2026-12-22, 17:36 UTC ("Yes, give the rights"), to the full statement below, for the owner seat only.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51171528792
Branch `packet/DOC-GRANTS-1`, with BATCH-253 and `claude/older-controls-254` merged. Tier: Critical (a permission change, migration 0233, number of BATCH-254). **Never in a batch with CONTRACT-DRAFT-1 before that packet's round-2 ACCEPT.** The owner's yes covers no colleague and no technician.

## What the owner agreed to

"The one person in the owner seat, and nobody else, gets these rights by themselves, in every company of the business: open, download, add and create documents on every kind of record they can already read; void a customer's signature (with a written reason and a passkey); and, once an approved design contains a customer link, enroll that customer and send them the link, whether it is to read, decide, upload files or sign, showing the company name and exactly the fields that design prints. Nobody presses 'give this right': approving such a design gives it at go-live. If you are the only person who can approve, you alone can design it, approve it and send it, with no second look. No screen lets you hand these rights to a colleague, and none takes them away. Only the hosting company can remove one, by hand in the database, and it then stays off. Removing a right also stops links already sent, but not a PDF the customer already saved, and it does not undo a signature. Retiring a link stops the link, but the rights it brought stay with you."

## Owner may change

**O1 (a), taken by the orchestrator, is a permission change**: the owner seat (role_key `staff-owner`) gets the rights below, nobody else does. Not chosen: (b) the role form also offers them for a colleague (later, ROLE-DOCUMENTS-1); (c) the hosting company grants them by hand.

**Undoing it.** Reverting the code undoes nothing where migration 0233 ran: the runner refuses to start without the file, and the installed function would go on adding rights at every go-live. Undoing it needs a new migration that does both: it puts back the 0192 text of `staff_owner_seat_sync`, and it revokes the rows already given.

1. `northstar.documents:permission.view`, `.download`, `.upload` and `.void-signature`, on `northstar.documents:resource.attachments`.
2. `<app>:permission.document_attach_<type>`, for each active record type, new ones at the go-live that adds them. The shipped 40: bookkeeping_draft, bookkeeping_draft_line, customer_credit, customer_invoice, customer_invoice_line, customer_payment, goods_receipt, goods_receipt_line, inventory_movement, inventory_period_lock, inventory_transaction, inventory_transaction_line, item, item_alias, legal_entity, location, party, party_address, party_role, posted_stock_balance, price_list, price_list_assignment, price_list_entry, purchase_order, purchase_order_line, purchase_order_received, reservation, reservation_balance, sales_order, sales_order_line, sales_order_shipped, shipment, shipment_line, stock_count, stock_count_line, tax_code, vendor_bill, vendor_bill_line, vendor_credit, vendor_payment.
3. From the first go-live with a customer link, and kept after the link is retired: `northstar.contacts:permission.issue` and `.enroll`, on `northstar.contacts:resource.links`.
4. From the same go-live, and also kept: `northstar.app:permission.customer_disclose_legal_entity_name` (the company name) and `<app>:permission.customer_disclose_<field>` for exactly the fields those links print. The shipped design has no customer link, so 3 and 4 give nothing until the owner designs one.

## Today, gap, slice

- Today: the database checks these rights (0048, 0060, 0116, 0130), and `releasePolicyBindings` (`serving-gateways.ts:1054`) lists them, but they are not in the design's own `permissions`, so the seat (`staff_owner_seat_sync`, 0192) never held them. Only test fixtures granted them.
- Shown red first: on the base, the seated owner who opens a record's documents gets `DOCUMENT_REQUEST_REFUSED`. This settles the design's open question 2.
- Slice: migration 0233 adds `staff_owner_document_grants(definition)`, a list computed from the live design, and replaces the sync so the seat also gets that list. No table grant, no EXECUTE grant, no other role.
- Follow-ups, not built: the role form offering these rights (ROLE-DOCUMENTS-1); the statement and template rights that `releasePolicyBindings` also lists, which the design did not name.

## Claims

1. A person holding only the owner seat lists, downloads and generates a record's PDF, enrolls the customer and issues the link, through the product's document gateway and contact service.
2. A colleague holding every grant of the published Admin role has none of these rights and is refused listing and generating.
3. The seat's document rights equal the document part of `releasePolicyBindings` for active record types; a field no link prints stays undisclosed.
4. Without a customer link there is no contact or disclosure right; a retired record type gets no attach right.
5. Add-only: a right taken from the seat stays taken at the next go-live, which does add the new record type's attach right.
6. Whoever approves a new or changed customer link reads one "Access change" sentence for it: the owner seat gets the right to enroll the customer and send this link, with which fields, and keeps it after the link is retired.

## Review round 1 (REVISE: B1, B2)

- B1: the approval text never named the grant. Fixed in `render.ts`, the one text behind the draft, the decision and the approval; "Staff can" now reads "A person with the right can". A file request names the company name only: that is all it grants.
- B2: this record said the link rights last "only while" a link is live, and that a revert undoes everything. Both corrected above. No grant changed.
- N1: `staff-signin.md` says to withdraw sent links before taking the issue right away. Listed, not built: N2 (no test voids a signature as the owner, or takes a right from the seat and opens a sent link); N3 (until ROLE-DOCUMENTS-1, only the owner opens documents, so staff cannot see the files on their own records).

## Gates (sandbox, Node 22.22.2, PostgreSQL 16, after the merge)

- typecheck 0 errors; eslint and prettier on touched files clean; `regen-shared --check` current; both schema snapshots regenerated on a C.UTF-8 cluster, unchanged by the merge (231 migrations).
- PostgreSQL: staff-owner-seat-journey 1/1; staff-owner-document-grants 1/1 (as the green reference run of each control below).
- Unit: the 159 files that use the Customize package, links or signatures, no failure (one long run was stopped at its time limit near the end; the last 12 files were run again, 149/149).
- Architecture: expected-red-live-target with test-reachability 38/38. repository-hygiene 12/13: the matrix-lock case needs real Docker and fails the same on the base.
- Before the merge, not run again: staff-owner-seat-boundaries 2/2; engine-grants-explicit 6/6; by-name-narrows-holders 1/1; staff-published-assignment-part-1 1/1; staff-signin 10/10.

## Controls (`test/evidence/DOC-GRANTS-1.expected-red.json`)

Each run red for its declared reason, then restored green, after the merge: new `customer-link-access-named`, `customer-file-request-access-named`; earlier `owner-documents-owner-role-only`, `owner-documents-listed-fields-only`, `owner-documents-links-only-when-declared`, `owner-documents-revoked-stays-revoked`; re-pointed `owner-seat-tenant-predicate`.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/staff-owner-document-grants.test.ts` (about 4 min). Expect 1 passing.
2. `node --import tsx --test --test-name-pattern=customer-link-access test/unit/signature-slot-customize.test.ts`: the approver's sentences.
3. On an installed company, sign in as the owner and open any order: its documents section opens instead of being refused. Sign in as a colleague with the Admin role: it is still refused.

## Not verified

- The other PostgreSQL files that install a staff owner (about 45) were not run. Full CI, and the browser pages: no test here clicks the documents section on the signed-in ERP (SIGN-HOSTED-PROOF-1 does).
- Pressing "void signature" as the owner: the right is checked as held, not used. Upload is used only through Generate PDF.
- A company installed before 0233 gets the rights at its next go-live, not at the upgrade. There is no such tenant (ADR-0066).

## Decisions

- BATCH-254 numbered the migration 0233. Printed fields with the same name are told apart by their record type in the approval text (added at that join).
- The PostgreSQL test moved from shard 179, which the merge put over its time budget, to shard 200.
- Attach rights cover active record types only, as the design says; `releasePolicyBindings` lists retired ones too, and the test compares after leaving those out.
- `owner-seat-tenant-predicate` (OWNER-SEAT-1) now points at 0233, which holds the live text of that function. The seat journey test expects the new rights; nothing in it was removed.
- The first push, `6912d0cb5`, had a schema snapshot in the wrong collation. It is reverted by `58d2f6ad4` and recommitted whole, because a force-push is not allowed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DOC-GRANTS-1","base":"a970f63e3ff8cfeed98984dc830af63d17d9bdf6","head":"cc2ab43ba29801090c7c75d216098c193dca8013","changedPaths":[".github/workflows/ci.yml","db/migrations/0233_owner_document_grants.sql","db/schema.snapshot.json","docs/execution/packets/DOC-GRANTS-1.md","docs/operations/staff-signin.md","packages/customization/src/render.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/DOC-GRANTS-1.expected-red.json","test/evidence/OWNER-SEAT-1.expected-red.json","test/postgres/staff-owner-document-grants.test.ts","test/postgres/staff-owner-seat-journey.test.ts","test/unit/signature-slot-customize.test.ts"],"symbols":[]}
```
