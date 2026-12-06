# X14-CUSTOMER-LINKS-S2 — A named contact submits a requested delivery photo from a phone

Status: BUILT. Tier: Critical (customer uploads, grants, scanner). Branch `packet/X14-CUSTOMER-LINKS-S2` from main `00e3e241a`, merged with main `ec5e1a62b`. Critical path: `db/migrations/0127_customer_link_uploads.sql`. No stops taken.

CI tier: pending full

## Claims

1. A released customer link can be a **Submit files** request: one files field of the record and 1-4 of its **customer** categories, one slot each. The compiler refuses an internal category or another field; the release needs surface reader 85. Staff issue it on the Record (**Send delivery photos**) without a publication; the identity origin shows the requested categories.
2. On the contact origin the enrolled, named contact sees one upload form per slot (`capture="environment"` on a phone). Bytes are type-checked, staged for that grant and retry key, inspected by the separate scanner process (its own database login, ClamAV protocol), then published to the record's files field with the contact as actor. A rejected or unscanned stage, an unavailable scanner, or the demo scanner policy publishes nothing.
3. Every contact call resolves session, grant, account, stored recipient relation and the record's company together in PostgreSQL (`contact_live_grant`); publication rechecks it after the scan, with the issuer's live issue and upload authority, release fence and policy epoch.
4. Completion counts the exact grant, customer category and version (`contact_submissions`, one per slot). A staff photo, another contact, a sibling grant or another company never fills a slot. A retry first passes the live grant and returns only that grant's receipt.
5. The dispatcher sees the clean photo in the Record's files, the `submit` event with the contact's name in the activity rail, and can run Delivered: X3's existing evidence guard on the dedicated photo-only field accepts it. A prior staff photo can satisfy Delivered while the customer request stays open.

## Decisions

- Design read amendments A3/A4/A8/A9 are written into the design note's slice 2 row. A8: uploads are contact SQL entries, not semantic operations, so `authorizeBeforeReplay`'s rule (live scope and fence before any receipt) is enforced in `contact_upload_stage`/`contact_upload_publish`.
- `contact_grants.version_id`/`digest` become nullable (both or neither). `contact_live_grant`, `contact_staff_terms` and `contact_outstanding_grants` are replaced with a Submit files branch; `contact_recipient` admits `submitFiles`. Its purpose list and the event-type list keep slice 3's `decide` so the later merge stays mechanical (no slice 3 code copied).
- Customer categories are `visibility: 'customer'` (canonical enum widened, gated by `CUSTOMER_UPLOAD_SURFACE_READER`). Provisional numbering: migration 0127 and surface rung 85 (main's top + 1); the orchestrator renumbers.
- The phone flow is covered by served-page integration (real `contactHandler` over HTTP) instead of a browser spec, per the charter. Uploads run only when the contact process has `DOCUMENT_SCANNER_SOCKET` (operations doc updated).
- The PostgreSQL file runs in shard 52 at an estimated 240 s (S1's fixture is measured at 240 s; this file adds three activations). Re-measure from the full run's `reachability-postgres-52` artifact.

## Controls

`test/evidence/X14-CUSTOMER-LINKS-S2.expected-red.json`, five entries, each killing one assertion of `test/postgres/customer-link-uploads.test.ts`:
- `x14-s2-publication-live-grant` → "Revocation during scan published a version" (the charter's red).
- `x14-s2-requested-category` → "internal category staged"; `x14-s2-stage-grant` → "a sibling grant published another grant’s stage"; `x14-s2-company-ceiling` → "a reassigned record received a published version through another company"; `x14-s2-clean-verdict` → "a rejected upload published".

## Gates

- Local: TypeScript, ESLint on touched files, unit files `customer-link-protocol`, `reader-rung-registry`, `customization-two-stage-draft`, `customization-upgrade` (99 cases) passed. The new PostgreSQL file passed on the pinned PostgreSQL image (Docker, 663 s locally). Schema snapshot regenerated locally on the pinned image.
- Preflight: green except two lock-observability tests that fail only when run as root (sandbox).

## Test it yourself

Needs the pilot contact origin with the scanner process (`docs/operations/staff-signin.md`) and an enrolled contact (slice 1, step 1a).

1. In Customize add to a company record type with a stored contact relation: a files field with a customer category such as **Delivery photo** (images only), and a customer link whose purpose is Submit files for that category. Add a validation that the field is required for the Deliver move (X3). Approve and activate.
2. On a record whose relation names the enrolled contact, choose **Send delivery photos**, review the recipient and requested category, confirm with your passkey and hand over the invitation.
3. On the phone open the invitation, continue with the contact passkey, take or choose a photo and press **Upload delivery photo**. Expect "Received · photo name · receipt …".
4. On the Record: the photo is in the files field, the activity shows the contact's name with the submission, and **Deliver** now succeeds. Revoke the invitation; a further upload is refused.
5. Command (needs Docker): `node --import tsx --test test/postgres/customer-link-uploads.test.ts`.

## Owed

- The visual Customize choice and the two-stage drafter offer only View; a Submit files link is declared through the closed patch (`declareCustomerLink`). Add the upload purpose to `draftCustomerLink`, targets and the drafter registry.
- Structured intake (slice 5) and a staff completion view of a multi-slot request (the contact page and receipts show it today).

## Review focus

`0127_customer_link_uploads.sql`: lock order in `contact_upload_publish` (account → grant → recipient record → advisory → stage) against the scanner worker and staff publication; the replaced `contact_staff_terms` view branch must stay byte-identical in its terms; grants to `north_star_contact`.
