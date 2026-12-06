# X14 slice 4 · Sign the rental contract (signature slot, exact-version challenge, sealed receipt)

**Design only, no product code. Amended 2026-12-06** after the independent read
[X14-CONTRACT-SIGNING-design-read.md](../execution/reviews/X14-CONTRACT-SIGNING-design-read.md)
(verdict PROCEED WITH AMENDMENTS, findings 1-18, owner rulings O1-O9 accepted). Findings are
cited as **[F*n*]**, rulings as **[O*n*]**. **Amended again 2026-12-06 (round 2)** per the
confirming read [X14-CONTRACT-SIGNING-design-confirm.md](../execution/reviews/X14-CONTRACT-SIGNING-design-confirm.md)
(verdict AMEND, items 1-9, cited as **[C*n*]**; no new owner ruling). **Based on `origin/main` at `ec5e1a62b`** (cites
moved from `00e3e241`, one merge earlier: X17-DISPATCH-S3; no cited line moved) **and the
unmerged `packet/X14-CUSTOMER-LINKS-S3` at `3cbd7bdde`** ("S3").
Companion to [X14-CUSTOMER-LINKS.md](X14-CUSTOMER-LINKS.md) (slice 4 row, Q2, Q5, "What stays narrow").
Authority: [ADR-0078 §Signing and attribution](../decisions/ADR-0078-governed-documents-files-templates-and-signatures.md#signing-and-attribution),
[ADR-0081](../decisions/ADR-0081-staff-sign-in-and-decision-authority.md) (Sign is an admitted contact purpose).
Jurisdiction-specific signature certification (eIDAS QES/AdES, ESIGN/UETA attestations,
qualified timestamps) stays out of scope: this block supplies attributable intent and
verifiable bytes, as ADR-0078 says.

## Dependency (binding)

**4a-1 builds after `packet/X14-CUSTOMER-LINKS-S3` lands on `main`.** It reuses S3's
single-use challenge pattern (`contact_decision_challenges`, S3 `0125:39`), S3's lock order
with the header `FOR UPDATE` (S3 `0125:202-220`) and S3's migration as its predecessor. S3
must first renumber its migration: `0125_customer_link_decisions.sql` collides with main's
`0125_staff_record_link_reads.sql` and `0126_booking_exact_sets.sql` [F14]. 4a-1's own
migration number is allocated at merge.

## The finding this note closes

The slice 4 row assumes "DOCS-1's signature slot and exact-version challenge". Neither
exists on `main`. `DocumentFieldDefinitionSchema` (`packages/canonical-model/src/schemas.ts:3309`)
admits only `type: 'files'`; the only purpose kinds are `view` (main) and `decide` (S3);
no table, function or key stores a signature, consent text or receipt seal. The only
asymmetric platform key is the identity service's Ed25519 **invitation** key
(`apps/api/src/contact-identity.ts:63`, kid = SHA-256 of SPKI) with no history: rotating it
today simply invalidates outstanding invitations, which is correct for invitations and
wrong for receipts. This note designs the missing piece as a general platform block.

## At the rental counter (4a-1)

The shop issues rental agreement RA-1042 (PDF generated from the record, version 3) for
the replacement lift. On the record's **Signatures** section, slot "Customer signature"
reads *Awaiting Morgan Lee (Maintenance lead, for Northside Plant Ltd) — v3*. The dispatcher
issues the invitation; Morgan opens it, reads the PDF (same bytes, same digest the shop
sees), reads consent text "Rental agreement consent, revision 2", types her name, presses
**Sign** and confirms with her passkey. She gets a receipt page with **Download signed
receipt** (a ZIP: the unchanged PDF, `receipt.json` (exact receipt bytes), `seals.json`,
`keys.json`, a plain-text `VERIFY.txt`). The office record shows *Signed v3 by Morgan Lee,
2026-12-09 14:02 UTC, receipt R-…* once the seal verifies (*Signed v3, seal pending* until
then) [F10]. If staff later change the rate and generate v4, the line reads *Signed v3 on
2026-12-09; record changed since* [F10, O7]. A year later, after two key rotations, anyone
with the ZIP, the deployment's root key id (printed on the office Record and in the operator
docs, not only in the ZIP) and the public verifier
(`node scripts/verify-signature-receipt.mjs bundle.zip --root <kid>`) gets *valid — revocation
not checked (no current key set supplied)* (the same words as §4 anchor (b), everywhere they are
printed [C3]); with the published key set (`--keys`) it gets **valid**; changing one byte of
the PDF, the time, or the name gets **invalid** [F3].

## One block, five businesses

| Business | Slot on | Signer(s) | Source of the exact bytes |
| --- | --- | --- | --- |
| Rental + repair | Rental agreement | Customer contact (4a-1); shop counter-sign (4b) | Generated PDF template |
| Fabrication | Drawing package / sales order | Customer approver, then shop engineer (4b order) | Generated PDF or a published upload category (4b) |
| Distribution | Credit application / delivery note | Customer contact | Generated PDF |
| Logistics | Stop (bill of lading) | Receiver contact; driver as staff signer (4b) | Generated PDF per stop |
| Handyman | Visit work order / change order | Homeowner contact | Generated PDF |

Same handlers, same tables, same receipt format; only the release declarations differ.
A signature slot never satisfies a photo slot and vice versa (X3 predicates stay typed).

## 1. Declarations (release artifacts)

**1a. Consent text — inline on the slot in 4a-1 [F16].** No new closed member in 4a-1. The
slot carries `consent: {consentId, revision, locale, title, text}`. The reusable member
`declareConsentText` (same five fields, referenced by `{consentId, revision}`) comes in 4a-2
or 4b; the digest, immutability rule and retained copy are identical either way.

- `consentDigest = SHA-256(canonicalize({consentId, revision, locale, title, text}))` using
  `packages/canonical-model/src/canonicalize.ts`, the **only** canonicalizer [F5]. Text
  20–4000 chars, NFC (the parser refuses non-NFC text), no markup.
- A revision is immutable: the compiler refuses a changed text under an existing
  `(consentId, revision)` across the release lineage (upgrade replay diagnostic in
  `packages/customization/src/upgrade-diagnostics.ts`). Editing always produces `revision + 1`.
- One locale per revision; translations are separate revisions keyed by locale (4b).

**1b. Signature slot** — `addDocumentField` gains `type: 'signature'` (ADR-0078 already
admits it; a new schema arm, so existing `files` releases keep identical bytes):

```json
{ "schemaVersion": "v7", "type": "signature",
  "entityId": "acme.rent:entity.rental_agreement", "fieldId": "acme.rent:field.customer_signature",
  "label": "Customer signature",
  "source": { "kind": "template", "templateId": "acme.rent:template.rental_agreement" },
  "consent": { "consentId": "acme.rent:consent.rental_agreement", "revision": 2, "locale": "en-CA",
    "title": "Rental agreement consent",
    "text": "By typing my name and pressing Sign I agree to the attached agreement ..." },
  "order": "sequential",
  "signers": [
    { "position": 1, "roleId": "acme.rent:signer.customer", "label": "Customer",
      "party": { "kind": "contact", "relationId": "acme.rent:relation.agreement_contact" },
      "capacityLabel": "Authorized representative" } ],
  "completion": { "kind": "none" } }
```

- **4a-1 admits exactly:** `source.kind = 'template'`, inline consent, one signer,
  `party.kind = 'contact'`, `completion.kind = 'none'`. Everything else is refused with a
  "not yet" diagnostic.
- **4b adds:** `source.kind = 'category'` (staff selects the exact scanned version);
  `party.kind = 'staff'` (`{ permissionId }`) for counter-signing; 2–4 signers with
  `order: 'sequential' | 'any'`; `completion.kind = 'guard'` (X3 predicate
  `signatureSlotComplete(fieldId)`); `completion.kind = 'move'` (S3's `contact_decision_edge`
  clauses; ruling O3 defers this to 4b).
- Capacity: the slot carries a fixed `capacityLabel`; the signer's *on behalf of* is the
  contact's stored Party name at sign time (server-supplied, never typed by the signer).
- The compiler resolves the template to the slot's own entity and the relation to a stored
  reference from the slot's entity to a contact type; refuses cross-type slots,
  parent-scoped child entities (as S3 N8), wildcard IDs, duplicate positions and a slot used
  as input to any Tier B capability.

**1c. Customer link purpose [F2].** The `sign` purpose carries the **same four view terms**
as a `view` link plus the slot:

```json
{ "kind": "sign", "templateId": "acme.rent:template.rental_agreement",
  "revisionId": "<template revision>", "disclosedFieldIds": ["…"], "includeCompanyName": true,
  "fieldId": "acme.rent:field.customer_signature", "position": 1 }
```

`contact_recipient` (`db/migrations/0116_customer_link_views.sql:107-123`) admits kind
`'sign'` beside `'view'` (and S3's `'decide'`); `contact_version_allowed` (`0116:142-158`)
runs **unchanged**, so every field used to render the PDF still needs its
`customer_disclose` permission and a reclassified field yields zero bytes on a sign link.
Compiler **and** writer: the slot's `source.templateId` equals the purpose's `templateId`;
the link's `contactRelationId` equals the signer's `party.relationId`; `position` exists on
the slot. Lifetime ≤ 24 h as today. Schema:
`packages/canonical-model/src/document-template-schema.ts:104-118`.

## 2. Storage (4a-1: one forward migration; number allocated at merge, after S3's)

All tables: tenant/environment/company scoped, forced RLS, `REVOKE ALL FROM PUBLIC`,
immutability trigger (`platform.refuse_staff_audit_change`) except the named mutable
columns, `SECURITY DEFINER` functions with `search_path=pg_catalog,pg_temp`, contact role
gets EXECUTE on purpose functions only.

| Table | Rows, keys, constraints |
| --- | --- |
| `platform.signature_obligations` | One row per `(company, entity, record, field_id)`. **Mutable pointer** (amendment 5): `version_id`, `digest`, `consent_digest`, `pointer_revision bigint` (+1 on every point: first request, replacement, re-request), `status` (`open`,`complete`,`declined`,`voided`), `release_id`, `fence`. FK to `document_versions`. Updated only by `platform.signature_obligation_point` (staff), the sign writer and the void writer, always under `FOR UPDATE`. |
| `platform.consent_text_revisions` | Immutable copy of every consent revision ever presented: `consent_digest` PK, id, revision, locale, title, text. Inserted (on conflict do nothing, digest-checked) when an obligation is pointed. Survives release rollback and lineage reset of release blobs. |
| `platform.signature_challenges` | S3 pattern: `challenge_digest` PK, `intent bytea` (the exact intent bytes, §3), `handle_digest`, `grant_id`, `obligation_id`, `pointer_revision`, `version_id`, `digest`, `consent_digest`, `position`, `outcome` (`sign`; `decline` from 4a-2), `capture_digest`, `disclose_event_id` (FK, [F11]; **nullable in the table, required by
`contact_signature_open`**, so R14 is the function's check alone [C6]), `issued_at`, `expires_at` (≤ 10 min, ≤ session), `consumed_at`. |
| `platform.signature_outcomes` | The fact. `outcome_id`, `obligation_id`, `pointer_revision`, `position`, `kind` (`signed`,`declined`,`voided`), `voids` (FK to an outcome, `UNIQUE`, only for `voided`), signer columns (account or staff principal, contact type/id, display name, role, capacity, on-behalf-of), `version_id`, `digest` (FK to `document_blobs(owner_scope,digest)` — purge-blocking), `consent_digest` (FK), `capture` jsonb, `capture_digest`, `authentication_id` `UNIQUE` (FK to the verified ceremony), **retained proof [F6, O5]:** `intent` bytea, `authenticator_data`, `client_data_json`, `assertion_signature`, `credential_id`, `credential_public_key` (COSE, copied from `contact_credentials.public_key`, `0116:26`), `served_at` + `disclose_event_id` [F11], `grant_id`, `request_key` `UNIQUE`, `request_digest`, `release_id`, `fence`, `occurred_at` (**proposed by the API from the database time**, §3 step 5 [N2], stored only within the bound in §3 step 5
[C2]), `receipt` bytea (exact receipt bytes, §4), `receipt_sha256`, `event_id` (FK contact access event), `invocation_id` (trust receipt). **One-outcome constraint (amendment 8):** partial `UNIQUE(obligation_id, pointer_revision, position) WHERE kind IN ('signed','declined')`; a void is a separate row referencing the original, so both stay. |
| `platform.receipt_signing_keys` | Deployment-global key **history** (not tenant data, [O4]): `kid` PK (SHA-256 of SPKI), `alg='Ed25519'`, `spki`, `activated_at`, `retired_at`, `revoked_at`, `revocation_reason`, `predecessor_kid` (null for a root), `rotation_statement` (§4, framed; null for a root). `UNIQUE(predecessor_kid)` (a key certifies at most one successor) [C3]. Partial unique index: one row `WHERE retired_at IS NULL AND revoked_at IS NULL`. Rows are never deleted; `retired_at`/`revoked_at` set once. **A row is not trusted because it is in this table** (PostgreSQL has no Ed25519; any holder of the sealer login could insert one): the API trusts a row only after verifying its statement chain from a root kid in deployment configuration (§4) [F7]. Written **only** by the three key functions below [C4]. |
| `platform.receipt_key_events` | Append-only operator log: `rotate`, `revoke`, `break-glass-root`, `reseal`, with operator principal, reason, time. [F7, O6] |
| `platform.signature_receipt_seals` | `seal_id` PK, `outcome_id`, `kid`, `sealed_at`, `signature` bytea(64), `flagged_at` (set once, by `platform.signature_seal_flag` only [C9b]), `superseded_at` (set once). Partial `UNIQUE(outcome_id, kid) WHERE superseded_at IS NULL`. Several live seals per receipt (re-seal by a newer kid). A seal is superseded only if it is flagged (good or not) or its kid is revoked (§3 step 6) [F7d, C9b, N3]. The unique index is on live seals only, so superseding the flagged seal frees the slot for the active kid's replacement. Insert/supersede only through `platform.signature_seal`, EXECUTE granted to `north_star_receipt_signer` only; the function checks no `current_user`, so the grant is the one mechanism (R8). |

Also:
- `contact_ceremonies` (`0116:57-66`) gains `purpose text NOT NULL DEFAULT 'redeem' CHECK
  (purpose IN ('redeem','sign'))`, `account_id`, `credential_id` (both written at **begin**
  for `sign`, from the session: `contact_sessions.credential_id`, `0116:72`),
  `answered_at`, `authenticator_data`, `client_data_json`, `assertion_signature` (written
  when the reply arrives, **before** verification) and `verified_at` (written **only** by
  `platform.contact_ceremony_verified`, an identity-only `SECURITY DEFINER` function called
  after `verifyAuthenticationResponse` succeeds) [F1]. `contact_redeem` refuses
  `purpose='sign'`; the sign writer refuses `purpose='redeem'`.
- `contact_access_events.event_type` adds `sign`, `sign-void`, `receipt-read` (`sign-decline`
  in 4a-2).
- `contact_grants` gains nullable `obligation_id`, `pointer_revision` (set only for `sign`
  grants, by the point writer).
- **Platform permission** `northstar.documents:permission.void-signature` [F14]: declared as
  `voidSignature` in `DOCUMENT_PERMISSIONS` (`packages/canonical-model/src/documents.ts:22-26`),
  which already feeds the current-policy permission bindings on resource
  `northstar.documents:resource.attachments`
  (`packages/postgres-provider/src/document-attachments.ts:104-110`). A role gets it exactly
  as it gets `upload` today: a role grant in the current policy. Checked in SQL with
  `platform.document_granted(company, 'northstar.documents:permission.void-signature',
  'northstar.documents:resource.attachments')`.
- **Sealer read function, no table grants [F14]:** `platform.signature_seal_work(max int)`,
  `SECURITY DEFINER`, EXECUTE to `north_star_receipt_signer` only. Returns, across tenants,
  outcomes with no live **unflagged** seal by the active kid (SQL cannot verify Ed25519, so
  "verified" means "not flagged by the API" [C9b]) **plus every outcome with a flagged live
  seal**: `outcome_id`, `receipt` bytes, `receipt_sha256`, `occurred_at`,
  `document_sha256_recomputed = sha256(blob bytes)` computed **inside** the function (the
  sealer never receives the PDF), the stored digest, the existing seals with `flagged_at`, and
  `db_now = platform.staff_observed_time()` (the sealer reads the database clock only through
  this column and proposes `sealedAt` from it, so a host clock 6 s off still seals [C9c]).
- **Seal flag function [C9b]:** `platform.signature_seal_flag(seal_id)`, `SECURITY DEFINER`,
  EXECUTE to the staff web and contact logins (the two that read receipts); sets `flagged_at`
  once on a live seal; nothing else. The API calls it whenever its Ed25519 check of a stored
  seal fails (R15); a flagged seal never counts as sealed, and the sealer replaces any flagged
  seal whether or not it verifies [N3].
- **Key functions [C4]:** `platform.receipt_key_register(kid, spki, activated_at,
  predecessor_kid, rotation_statement, retire_predecessor_at)` (inserts the row and, in the
  same call, retires its predecessor; idempotent when an identical row exists),
  `platform.receipt_key_retire(kid, retired_at)` and `platform.receipt_key_revoke(kid,
  revoked_at, reason)` (each sets its column once; an equal existing value is a no-op, a
  different one is refused). Each also appends the matching `receipt_key_events` row. All
  three are `SECURITY DEFINER`, EXECUTE to `north_star_receipt_signer` only, and are reached
  only through the sealer's operator commands (§4), so every key change is also in the
  sealer's file.
- **The sealer login [C4]** has no SELECT, INSERT or UPDATE on any table. It may EXECUTE
  exactly `signature_seal_work`, `signature_seal` and the three key functions above, and
  nothing else (R8 and the grant inventory).

**Readers.** The `signature` field arm and the `sign` purpose are a new semantic: one new
mandatory surface-reader rung assigned at merge (`packages/canonical-model/src/reader-rungs.ts`);
an older reader refuses a release containing either; a release with neither is byte-identical
to today's (absence parity test, as S1). Tenant-completeness manifest
(`test/architecture/tenant-completeness.test.ts`) classifies all new tenant tables as
retained/immutable; `receipt_signing_keys` and `receipt_key_events` as platform-global, and
a tenant export carries the **full chain from the root kid(s) to every kid its seals
reference** [F13].

## 3. The exact-version challenge

**Pointer rule [F8, F9, C1].** A sign grant is live only while `grant.pointer_revision =
obligation.pointer_revision`. This comparison — **the pointer only** — lives in **one**
function, `platform.signature_grant_current(grant, obligation)`, called by
`contact_live_grant` for sign grants and again by every sign-path writer under the
obligation lock. `obligation.status = 'open'` is **not** part of grant liveness: it is
checked by `contact_signature_open` and `contact_sign` alone. So after Morgan signs (status
`complete`) her grant stays live for its lifetime: the receipt page, the download [O8], the
10 s seal wait, the exact retry and the void shown to her [O1] all keep working. **Every pointer bump kills every earlier grant and every challenge opened
under it**, whatever bytes the new pointer names (same-bytes re-request included). The point
writer revokes no grant rows; the pointer is the one mechanism (R2).

**Lock order (one order, every writer takes a prefix-consistent subset) [F8]:**
request key → issuer → contact account `FOR UPDATE` → grant → release pointer `FOR SHARE` →
policy → source lines → company master → **header `FOR UPDATE`** (as S3, so a first-line
insert, which reads its header `FOR SHARE`
(`packages/postgres-provider/src/module-runtime-interpreter.ts:2725-2726, 5291-5293`), cannot
commit beside a sign) → obligation `FOR UPDATE` → challenge → ceremony. Lookups that only
find which rows to lock (point's recipient read, below) take no locks and are re-checked
once the locks are held.

1. **Point (staff).** *Request signature* / *Use this version for signing* / re-request after
   a void: `platform.signature_obligation_point`. Company check:
   `document_granted(co, 'northstar.contacts:permission.issue', 'northstar.contacts:resource.links')`
   and `document_granted(co, 'northstar.documents:permission.view', …attachments)`, plus staff
   passkey confirmation. **[C5]** On `main` the S1 issue path locks the header `FOR SHARE`
   inside `contact_recipient` (`0116:134-137`, called at `0116:338`) **before** the account
   (`0116:341`), so point must not copy it. Point first reads the recipient **without locks**
   (the same storage-plan resolution as `contact_recipient`, as a plain read with no
   `FOR SHARE`) to learn which contact account to lock; then locks the account `FOR UPDATE`;
   then release, policy, source lines, company, header `FOR UPDATE`, obligation `FOR UPDATE`
   (created if absent); then **re-checks** the recipient under those locks (`contact_recipient`,
   whose header `FOR SHARE` is already covered by the held `FOR UPDATE`) and refuses if the
   contact, release or fence changed. Sign holds the account then waits for the header; point
   now does the same, so neither waits on the other's later lock. Refuses unless status is `open`, `voided` or absent (a `complete`
   obligation needs a void first). Sets `version_id`/`digest` to the chosen generated version
   of the slot's template, `consent_digest` from the live release's slot, increments
   `pointer_revision`, sets `status='open'`, copies the consent revision, then issues the new
   grant with that `obligation_id`/`pointer_revision` (S1 issue path).
2. **Read (contact).** Morgan reads the PDF through `contact_read`, which writes a
   `disclose` access event for this grant and version (`0116:222-240`) [F11].
3. **Open (contact).** `platform.contact_signature_open(handle, epoch, grant, outcome,
   capture, intent)`: rechecks the live grant (incl. `signature_grant_current`), checks
   obligation `status = 'open'` [C1], and **requires a `disclose` event for this grant and `version_id` in this session** (R14).
   The API builds the intent bytes with `canonicalize.ts` from
   `{grantId, obligationId, pointerRevision, position, versionId, pdfSha256, consentDigest,
   outcome, captureDigest, nonce}` (32-byte server nonce); the function checks
   `convert_from(intent, 'UTF8')::jsonb` [C9a] equals the `jsonb` it builds from its own columns (semantic, never
   serializing), stores the bytes verbatim and computes
   `challenge_digest = sha256('northstar.sign-intent/v1\n' || intent)` in SQL (hashing
   bytes only) [F5]. It stores the challenge with this session's `handle_digest` and the
   `grant_id` (S3 pattern, `0125:246`). Capture: `captureDigest = SHA-256(UTF-8(NFC(typedName)))`; SQL refuses
   `normalize(value, NFC) <> value` [F5]. The page shows the digest prefix beside the PDF.
4. **Prove (identity service) [F1].** The challenge digest **is** the WebAuthn challenge.
   *Begin* inserts a `purpose='sign'` ceremony with `challenge`, `grant_id`, and the
   session's `account_id` and `credential_id` (`allowCredentials` = that credential only),
   `userVerification: 'required'`. *Answer* stores `authenticatorData`, `clientDataJSON` and
   the signature (`answered_at`). *Verify* runs `verifyAuthenticationResponse`
   (`apps/api/src/contact-identity.ts:379`) against the stored credential public key; only
   on success does it call `platform.contact_ceremony_verified(authentication_id)`, which
   sets `verified_at`. The redeem flow's "consume before verify" and "consume pending on new
   prompt" (`contact-identity.ts:268-271, 313-315`) do not touch `verified_at`; a ceremony
   consumed that way is unusable for sign.
5. **Commit (contact writer).** `platform.contact_sign(handle, epoch, grant, request_key,
   challenge_digest, receipt, authentication_id)`, in the lock order above. Under the locks:
   live grant (`contact_live_grant`, which includes `signature_grant_current` and the
   unchanged `contact_version_allowed` [F2]); session window;
   `document_generated_allowed(..., verify_revisions => true)`
   (`db/migrations/0060_generated_document_sources.sql:198`; the contract still matches the
   record's terms, R6); `signature_grant_current` again under the obligation lock (R2); the
   challenge's `(version_id, digest, consent_digest)` equal to the obligation's (R3; the
   pointer is **not** in this tuple, it is R2's alone); the live release's slot consent
   digest equal; stored `document_blobs.digest` equal; challenge unconsumed, unexpired,
   `outcome='sign'`, **and bound to this session and grant**: challenge `handle_digest` =
   this session's handle digest and challenge `grant_id` = the grant (S3 `0125:246`), so after
   a reissue the old tab's challenge is refused under the new grant (§6 sign vs. reissue)
   [C7]; ceremony `purpose='sign'`, `challenge = challenge_digest`,
   **`verified_at IS NOT NULL`** (R5), **`answered_at` ≤ 5 min old** (age measured from
   `answered_at`, never from `verified_at`, so a NULL `verified_at` is refused by R5's check
   alone [C6]), `credential_id` = the session's, `account_id` = the grant's, current
   generation. Obligation **`status = 'open'`** is checked here (and in open), never in grant
   liveness [C1]; the one-outcome index is the backstop (R4).
   **Time [C2, N1, N2].** The API cannot know the database's observation time when it builds the
   receipt bytes, so **the contact login proposes the time**: the API puts a proposed
   `occurredAt` in the receipt bytes. **That proposed time comes from the database, not the
   API host's clock** [N2]: just before building the bytes the API calls
   `platform.signature_proposed_time()` (`SECURITY DEFINER`, returns
   `platform.staff_observed_time()`, the same clock as `db_now` in `signature_seal_work`;
   EXECUTE to the contact and staff web logins only), so API-host clock skew cannot make the
   bound refuse every signature. `contact_sign` stores it as `occurred_at` only if it is
   at or after the ceremony's **`answered_at`** (always set, never later than `verified_at`;
   **not** `verified_at`, which is NULL in R5's fixture and would make the time bound refuse
   a bad ceremony by itself, shadowing R5's control) [N1] and at most 5 s before
   `platform.staff_observed_time()` (and not after it), and refuses otherwise. The time on a
   receipt is therefore the contact login's proposal inside that bound, not a value the
   database observed itself. The void writer applies the same bound to the staff login's
   proposal, with the same database-supplied time (lower bound: the `answered_at` of the
   staff passkey confirmation).
   Then consume the challenge, check the receipt bytes (built by the API with
   `canonicalize.ts`, §4; parsed with `convert_from(receipt, 'UTF8')::jsonb` [C9a])
   semantically equal the `jsonb` SQL builds from the outcome's columns and the bounded
   `occurredAt` — whose pointer, version, digest and consent are taken from the
   **obligation**, never from the challenge — insert the outcome with the bytes and
   `receipt_sha256 = sha256(receipt)`, access event, one trust receipt, set obligation
   `complete` when all positions signed. All or nothing. (The receipt comparison is a second
   defence behind R2 and R3; their tests therefore build receipt bytes carrying the
   obligation's current pointer, version and digest, §9 [C6].)
   **Change document [F14]:** the trust change document names the **governing record**
   (the slot's entity and record id) **at its current, unchanged revision**, with one change
   entry `{field: <slot fieldId>, from: 'open', to: 'complete', outcomeId}` — the same
   pattern S3 uses for its moved row (S3 `0125:283`), satisfying `revision > 0` and the
   record reference required by `db/migrations/0006_trust_substrate.sql:178-180, 232`. Void
   does the same with `to: 'voided'`. The outbox row wakes the sealer.
6. **Seal (isolated signer).** `north_star_receipt_signer` (separate process and DB login,
   modelled on the S1 scanner worker; only it holds the Ed25519 private key) calls
   `signature_seal_work`, refuses — and raises an alarm — if
   `canonicalize(JSON.parse(bytes)) ≠ bytes`, if `sha256(bytes) ≠ receipt_sha256`, or if the
   recomputed PDF digest differs from the stored one [F5]; proposes `sealedAt` from the work row's `db_now` (not its own host clock) [C9c],
   signs (§4) and calls
   `platform.signature_seal(outcome_id, kid, sealed_at, signature, supersedes)`, which refuses
   unless `kid` is the single active, unrevoked key, `sealed_at ≥ occurred_at`, and
   `|sealed_at − platform.staff_observed_time()| ≤ 5 s` [F4]; `supersedes` names a live seal
   that is **flagged** (the API's check failed) or a seal by a revoked kid [F7d, O6, C9b].
   **The sealer replaces any flagged seal, good or not** [N3]: it does not re-verify first, so a
   seal wrongly flagged by a misconfigured instance (for example a wrong root-kid list) is
   recovered by a fresh seal; the replacement is by the active kid, and a bad replacement is
   flagged and replaced again the same way. The API
   verifies every seal's Ed25519 signature (same verifier code, §4) before treating an
   outcome as sealed and flags each one that fails (`signature_seal_flag`) (R15). The contact page waits up to 10 s for a verified
   seal, then shows *Signed — receipt being sealed* with a reload. The web, contact and
   worker logins have no EXECUTE on `signature_seal` or `signature_seal_work` and no key.

Retry: an exact replay of `request_key` with the same digest returns the stored receipt after
`authorizeBeforeReplay`-style live grant + fence check (S3); a different digest conflicts.

## 4. Receipt format and offline verification

**One canonicalizer [F5].** Every hashed or signed JSON is produced by
`packages/canonical-model/src/canonicalize.ts`. SQL never serializes JSON for hashing; it
compares `jsonb` values and hashes stored bytes. Verifiers hash files and never re-serialize.

**The bundle** (ZIP; writer is new, none exists in `apps/api`): `document.pdf`,
`receipt.json` (**the exact stored receipt bytes**), `seals.json`, `keys.json`, `VERIFY.txt`.

`receipt.json` = `R` (`northstar.signature-receipt/v1`): `receiptId`, `kind`
(`signed|declined|voided`), `occurredAt` (UTC, µs ISO-8601; proposed by the API, stored only within §3 step 5's
bound [C2]),
`company {id, legalName}`, `record {entityId, recordId, displayId, label}`,
`slot {fieldId, label, position, pointerRevision}`, `document {versionId, sha256,
byteLength, fileName, templateId, templateRevisionId, releaseRoot, servedAt}` [F11],
`consent {consentId, revision, locale, title, text, sha256}`, `signer {kind, principalId,
displayName, roleId, roleLabel, capacityLabel, onBehalfOf}`, `capture {kind:'typedName',
value, sha256}`, `authentication {method:'webauthn-passkey', userVerified:true,
credentialId, credentialPublicKey, intent, authenticatorData, clientDataJSON, signature}`
(binary fields base64url; `intent` is the verbatim intent string) [F6, O5],
`issuedVia {grantId, definitionId}`, `reason` (void; decline in 4a-2; ≤ 500 chars) and
`voids {receiptId, receiptSha256}` (void only). No IP address or user agent (ADR-0078).

`seals.json` = `[S…]`, `S = {kid, alg:'Ed25519', sealedAt, sig}`. **No `receiptSha256`
field**: the verifier computes it from `receipt.json` (so no unsigned digest in the bundle
is ever compared — R1 stays single). `sig` signs the UTF-8 bytes of
`"northstar.signature-seal/v1\n" ‖ canonicalize({kid, receiptSha256, sealedAt})` [F13].

`keys.json` = the full chain from the root kid(s) to the sealing kid(s): each `{kid, spki,
activatedAt, retiredAt, revokedAt, predecessorKid, rotationStatement}`. A rotation statement
is the predecessor's Ed25519 signature over
`"northstar.receipt-key-rotation/v1\n" ‖ canonicalize({activatedAt, kid, predecessorKid, spki})` [F13].

**Anchors — exactly two [F3, O2].** A bundle's own `keys.json` and `VERIFY.txt` are never an
anchor.
- **(a) Trusted key set**, obtained outside the bundle: the deployment's published set at
  `https://<contact-origin>/.well-known/northstar-receipt-keys.json` (or a saved copy). The
  sealing kid must be in it. Revocation is taken **only** from this set.
- **(b) Pinned root kid** (`--root <kid>`), printed on the office Record's Signatures section
  and in the operator docs. The verifier walks rotation statements **forward only**, from the
  pinned kid to the sealing kid (each statement verified with the predecessor's key). It never
  walks from a later key back to an earlier one, so a forged predecessor of a pinned key
  proves nothing. With (b) alone the output is *valid — revocation not checked (no current
  key set supplied)*; the verifier, the API, the operator docs and *At the rental counter*
  print exactly these words [C3].
- **Revoked kid in the chain [C3].** A chain that **passes through** a revoked kid is
  untrusted, in the API and in the verifier: with (a), every kid on the walk from root to the
  sealing kid must be unrevoked, not only the sealing kid. So a thief holding a revoked k2
  cannot certify a k3′ that verifies. (With (b) alone revocation is not known, hence the
  words above.)

**Offline verification** (`scripts/verify-signature-receipt.mjs`, no network unless asked,
no DB): (1) `receiptSha256 = SHA-256(receipt.json bytes)`; (2) for a seal: anchor check (a)
or (b); `SHA-256(spki) = kid`; kid **not revoked** in the trusted set (a), whatever
`sealedAt` says (R12) [F4]; consistency `activatedAt ≤ sealedAt < retiredAt ?? ∞`; Ed25519
over the framed seal input (R1); (3) `SHA-256(document.pdf) = document.sha256` (R11);
(2b) every kid on the chain from the anchor to the sealing kid unrevoked in (a) [C3];
(4) `consent.sha256` and `capture.sha256` recomputed from the included text (capture: NFC
UTF-8); (5) passkey binding: `SHA-256("northstar.sign-intent/v1\n" ‖ intent)` equals
`clientDataJSON.challenge`, `clientDataJSON.type = 'webauthn.get'`, and the intent's
`pdfSha256`, `consentDigest`, `captureDigest`, `pointerRevision`, `position` equal R's
(assertion-signature check over `authenticatorData ‖ SHA-256(clientDataJSON)` with
`credentialPublicKey` follows in 4b; the bytes are retained from the first signature);
(6) `occurredAt ≤ sealedAt` — **no upper bound** [F4]. Output: `valid`, or the first failing
check. The same code runs server-side on every receipt read (staff and contact).

**Seal time [F4].** The sealer proposes `sealedAt` (it is inside the signed bytes);
`signature_seal` refuses unless it is ≥ `occurred_at` and within 5 s of the database clock.
That stops honest drift only; it cannot stop a thief. Hence: **a revoked kid is untrusted
for every seal, whatever its `sealedAt`**, and on compromise **every** receipt that kid
sealed is re-sealed.

**Key history and rotation [F7, O4, O6].**
- **Root pin outside the database.** Deployment configuration `NORTHSTAR_RECEIPT_ROOT_KIDS`
  (one kid; a second only after break-glass). The API verifies the statement chain from a
  root to every key row before publishing `/.well-known` or trusting any seal; a row that
  does not chain is ignored and alarmed.
- **Sealer's own history [C4].** The sealer keeps an append-only key-history file —
  **hash-chained, not signed** (4a-1 as built; review note 12d): a truncated tail is not
  detectable from the file alone and a consistent rewrite passes replay; the database rows
  and the published key set are the cross-check. The file
  with **four entry kinds**: `register` (spki, activation time, predecessor, statement),
  `retire` (kid, time), `revoke` (kid, time, reason) and `break-glass-root` (spki, activation
  time, reason). On start it **replays every entry in file order** through the key functions
  (§2): rows are deterministic and the functions are idempotent, so a restore to an older
  backup gets back every later key, retirement **and revocation** — a stolen k2 cannot become
  active and unrevoked again, and k3's register (which retires k2 in the same call) does not
  collide with the one-active-key index. The sealer refuses to start if a database row
  contradicts its file.
- **Rotation (routine, predecessor not compromised).** Operator starts the sealer with a new
  key (`pnpm sealer:rotate`); it writes the statement signed by the still-held predecessor
  into its file, then calls `receipt_key_register` (registers the kid and retires the
  predecessor in one transaction, at a time the call takes after the predecessor's row lock,
  so no seal by the predecessor is dated at or after its retirement; review note 11a); a
  `rotate` key event is logged. `sealer:rotate` refuses
  when the predecessor is revoked.
- **Revocation and re-seal [O6].** Operator runs `pnpm sealer:revoke --kid <kid> --reason …`,
  which appends a `revoke` entry to the file and calls `receipt_key_revoke` (key event
  `revoke`). From
  that moment every seal by that kid verifies as invalid (server and offline with (a)); the
  outcome shows *cannot be verified* (§5) until re-sealed. 4a-1 ships a one-shot operator
  command (`pnpm sealer:reseal --kid <revoked kid>`) that re-seals each affected outcome with
  the active kid (a new seal row; `R` bytes unchanged; key event `reseal`). Automatic re-seal
  on revocation is 4b.
- **Break-glass new root (lost **or stolen** private key) [F7c, C3].** The replacement for a
  stolen key is **always** a break-glass root, never a rotation: a stolen key must not
  certify its own successor. Operator revokes the stolen key (above; a lost key is retired),
  runs `pnpm sealer:break-glass --reason …`, which generates a new key with no predecessor,
  appends a `break-glass-root` entry and registers it (key event `break-glass-root`); the
  operator adds its kid to `NORTHSTAR_RECEIPT_ROOT_KIDS`. Old receipts
  keep verifying under the old root; new ones chain to the new root; the office Record lists
  both roots.

## 5. Void, decline, retention, restore

- **Void (4a-1: staff only) [O1].** Governed staff operation *Void signature*: company check
  `document_granted(co, 'northstar.documents:permission.void-signature', …attachments)` and
  `…permission.view`, reason required, staff passkey confirmation. Lock order: request key →
  issuer → release → policy → company → header `FOR UPDATE` → obligation `FOR UPDATE`.
  Inserts a `voided` outcome with `voids = original` (unique: one void per outcome); sets the
  obligation `voided`; sealed receipt that embeds the original receipt's SHA-256 (R9). The
  original receipt stays and stays valid as a statement of what was signed then; the void
  receipt is the later statement; the office Record shows both. While the contact still
  holds a live grant, the contact's receipt page shows the void. Contacts cannot void.
  Re-request after a void is a point (new pointer revision, new grant).
- **Decline (4a-2) [O9].** Same challenge with `outcome:'decline'`, optional reason, passkey
  proof; sealed receipt; obligation `declined`. Re-request = a point (same bytes allowed).
  Until 4a-2 a customer who will not sign simply does not sign.
- **Reissue.** S1's reissue rule plus: predecessor still active, exactly one successor
  (`predecessor UNIQUE`), same `obligation_id/pointer_revision`; lock order as above; two
  reissues race on the account and grant locks; the loser issues nothing.
- **Retention.** Outcomes FK `document_blobs`, `document_versions` and
  `consent_text_revisions`; no delete grants exist; the future purge writer (none on `main`)
  must treat outcomes as active references — an architecture test lists
  `signature_outcomes` among purge-blocking references.
- **Bad seal = quarantine, not outage [F12].** A seal that does not verify (junk bytes, a
  revoked kid, a key row that does not chain) marks that receipt *cannot be verified*: alert,
  no download offered as valid, the office line says so; the tenant keeps serving. The tenant
  is refused only when a PDF blob's bytes do not match its stored digest.
- **Unsealed alarm [F10].** An outcome with no verified seal for more than 5 minutes raises an
  operator alarm (structured log at error level on the API's health surface).
- **Receipt download [O8].** Contact: during the live grant/session only in 4a. Staff:
  *Download signed receipt* on the Record's Signatures section at any time, to hand over;
  the bundle holds the PDF, so it requires `document_granted(co,
  'northstar.documents:permission.view', …attachments)` **and**
  `…permission.download` (`DOCUMENT_PERMISSIONS.view`/`.download`) [C8]; without both the
  Signatures line shows the status only.
- **Restore.** Retained: outcomes, seals, consent copies, blobs, obligations. A new restore
  generation invalidates grants, sessions, ceremonies and therefore open challenges (S1
  mechanism; challenges are reachable only through a live grant, so no separate challenge
  control — R10 dropped [F18]). After restore the sealer replays its file — registrations,
  retirements and revocations — before sealing (§4) [C4]. Full re-verification of every seal and blob before serving is 4a-2; in
  4a-1 every read verifies its own receipt (quarantine rule above). An older snapshot can
  lose a signature the contact holds a valid receipt for: 4b adds staff **Import receipt**.

## 6. Races (each a PG test over independent connections, real roles)

| Race | Serialization | Expected |
| --- | --- | --- |
| Double Sign (two tabs, two challenges) | obligation `FOR UPDATE`; status check; one-outcome unique as backstop | one outcome; second refused "already signed"; exact retry returns receipt |
| Sign vs. point (replacement or same-bytes re-request) | account, header, obligation in one order; pointer | point first ⇒ old grant not current, zero signatures; sign first ⇒ point refused (`complete`) until a void, which keeps the original |
| Sign vs. reissue | account, grant, obligation | signed under old grant then reissue refused (not open), or reissue first and old challenge refused |
| Sign vs. record edit of terms | header `FOR UPDATE` vs line insert's header `FOR SHARE` | edit first ⇒ `document_generated_allowed` false, zero signatures; sign first ⇒ edit waits, then the slot reads "record changed since" |
| Sign vs. consent revision (release activation) | release pointer `FOR SHARE`, fence | activation first ⇒ grant dead (`0116:187-190`), zero signatures |
| Sign vs. revoke / recover contact | account `FOR UPDATE` | revoke first ⇒ zero; sign first ⇒ outcome kept |
| Void vs. sign | header, obligation | void needs an existing signed outcome; no void of a non-signature |
| Two seals | partial unique `(outcome, kid)` live | one live seal per kid |
| Key rotation mid-seal | active-key row `FOR SHARE` in `signature_seal` | seal by retired key refused; sealer retries with new key |

## 7. Customize and drafter

**4a-1:** `addDocumentField{type:'signature'}` with inline consent and
`declareCustomerLink{purpose:'sign'}` through the strict patch parser
(`packages/customization/src/patch.ts:508-528, 673-679`), apply (`apply.ts:314-321`,
`apply/document.ts`, `customer-link.ts`), the target catalog (`targets.ts`: only templates on
the slot's entity, stored contact relations) and upgrade diagnostics (consent immutability).
**4a-2:** visual Customize (*Documents and reports → Ask a customer to sign*: pick the
template, the recipient link, write consent text ("revision N"), preview with a synthetic
signer and a sample receipt), the two-stage drafter registry (`ai-draft-kinds.ts`,
`ai-draft.ts`) and its eval (five businesses, unfamiliar labels — "Hire docket", "Bill of
lading", "Change order" — in held-out cases), standalone `declareConsentText`. The assistant
drafts declarations; it never signs, voids or requests signatures on its own.

## 8. Slices [F15, O9]

**4a-1 — the owner can sign for real.** Slot (4a-1 subset) with inline consent through the
strict patch parser; `sign` purpose with the view terms; obligation pointer; challenge;
verified ceremony; sign writer; receipt bytes; isolated sealer with key history file
(register/retire/revoke/break-glass, replayed on start), rotation statement, root pin,
revocation and one-shot re-seal; bundle; offline verifier;
the Record *Signatures* line (version, seal state, "record changed since", root kid(s),
staff download); staff void. Migration + rung. Depends on S3 merged (see Dependency).
No half-state: without decline the customer simply does not sign.

**4a-2.** Decline, visual Customize, drafter + five-business eval, restore re-verification
of every seal and blob, standalone `declareConsentText`.

**4b — the rest.** Staff signers and counter-sign, multiple signers and order, upload-category
sources, drawn mark, completion guard (X3) and completion move [O3], automatic re-seal on
revocation, assertion-signature check in the verifier, receipt import after older restore,
translations, signer-facing receipt list across grants.

### Files 4a-1 touches

Exist on `main` unless marked **new**:

- `packages/canonical-model/src/schemas.ts` (3309-3311, signature arm),
  `document-template-schema.ts` (104-118, sign purpose), `normalize.ts`, `reader-rungs.ts`,
  `documents.ts` (22-26, `voidSignature`), `canonicalize.ts` (read only; the one canonicalizer)
- `packages/compiler/src/documents.ts`, `document-templates.ts`, `projections.ts`
- `packages/customization/src/patch.ts` (508-528, 673-679), `apply.ts` (314-321),
  `apply/document.ts`, `customer-link.ts`, `targets.ts`, `upgrade-diagnostics.ts`
- `apps/api/src/contact-identity.ts` (sign ceremony begin/answer/verify),
  `contact-http.ts` (contact page: read, open, sign, receipt, download),
  `staff-identity-http.ts`, `staff-main.ts` (request signature, void, staff download, roots)
- `packages/postgres-provider/src/customization-service.ts`, `document-attachments.ts`,
  `request-runtime-view-service.ts`, `serving-gateways.ts`
- `db/migrations/` **new** (one file, after S3's), `db/schema.snapshot.json` (from CI)
- `test/architecture/tenant-completeness.test.ts`; grant inventory
  `test/postgres/application-grants.test.ts` with `application-grants.tsv` and
  `application-grants-by-mode.tsv` (the sealer login's five EXECUTE rows, the flag
  function's rows) [C9d]
- **Login bootstrap [C9d]:** `CREATE ROLE north_star_receipt_signer LOGIN NOINHERIT …` in the
  4a-1 migration (as `north_star_document_scanner`, `0048:3`); its pool beside the scanner's
  `rolePool` in `packages/postgres-provider/src/composed-application-runtime.ts` (483-488);
  its connection setting beside `DOCUMENT_SCANNER_DATABASE_URL`, read by `setting()` in
  `apps/api/src/staff-main.ts` (20-34)
- **Root-kid config reader [C9d]:** `NORTHSTAR_RECEIPT_ROOT_KIDS` read with `setting()` in
  `apps/api/src/staff-main.ts` and passed to the receipt-trust module (new, below)
- **`/.well-known` route [C9d]:** `GET /.well-known/northstar-receipt-keys.json` on the
  contact origin in `apps/api/src/contact-http.ts`
- **`package.json` scripts [C9d]:** `sealer`, `sealer:rotate`, `sealer:revoke`,
  `sealer:break-glass`, `sealer:reseal`, `verify:receipt`
- **new:** sealer process (`apps/sealer/` or beside the S1 scanner worker
  `apps/api/src/staged-scanner-worker.ts`), receipt-trust module (chain walk, revoked-kid
  rule, seal flagging) used by the API, `scripts/verify-signature-receipt.mjs` (verifier
  library shared with the API), a ZIP writer, operator doc page
- To locate at build (the read could not): the file rendering the office Record's document
  section (the *Signatures* line goes there); whether Customize can add a contact relation to
  an existing record type (if not, the rental agreement type is created with it).

## 9. Slice 4a-1 acceptance

Each control weakens **one** named check and makes **one** named observation fail; no
second defence catches it [F17, F18].

| # | Test (observation) | Expected-red control (single check weakened) |
| --- | --- | --- |
| R1 | Verifier: `receipt.json` with `occurredAt` edited to an **earlier** time (so check (6) `occurredAt ≤ sealedAt` still passes; seals, PDF, consent, intent untouched) ⇒ **invalid** [C6] | `x14-sign-seal-verify`: skip Ed25519 verification of the seal in the verifier |
| R2 | PG: challenge opened under pointer *n*; staff re-request with the **same bytes** (pointer *n+1*, version/digest/consent unchanged); sign with the old challenge; the test's receipt bytes carry the obligation's **current** pointer *n+1*, version and digest, so the receipt comparison passes [C6] ⇒ **zero signatures** | `x14-sign-pointer`: `signature_grant_current` ignores `pointer_revision` |
| R3 | PG: challenge for v3; fixture repoints the obligation's digest to v4 (generated at the same record revision) **without** a pointer bump; sign with receipt bytes carrying the obligation's current pointer, version v4 and v4's digest, so the receipt comparison passes [C6] ⇒ **zero signatures** | `x14-sign-digest-bound`: drop the challenge-vs-obligation `(version_id, digest, consent_digest)` comparison |
| R4 | PG: a second `signed` outcome inserted directly (as the table owner, bypassing the writer) at the same `(obligation, pointer, position)` ⇒ **refused**, one outcome | `x14-sign-one-outcome`: drop the partial unique index |
| R5 | PG + identity: sign ceremony whose reply carries the right challenge but a **bad assertion signature** (`answered_at` set and recent, `verified_at` null; the age check reads `answered_at`, so it passes [C6]); `contact_sign` with it ⇒ **no signature on the record** | `x14-sign-ceremony-verified`: drop `verified_at IS NOT NULL`. With it dropped R5 **turns red**: the time bound's lower limit is `answered_at` (set in this fixture), not `verified_at`, so it no longer refuses the NULL-`verified_at` ceremony and the signature is stored [N1] |
| R6 | PG: edit the rate after v3; sign v3 ⇒ **zero signatures** | `x14-sign-source-current`: drop `document_generated_allowed(..., true)` from `contact_sign` |
| R7 | Verifier: pinned root k3; bundle `keys.json = [k1′ forged, k2 (stmt by k1′), k3 (real stmt by k2)]`, receipt sealed by k1′ ⇒ **invalid** | `x14-sign-anchor-forward`: allow walking statements backward from the pinned key |
| R8 | PG grant inventory: contact, web and worker logins call `signature_seal` ⇒ **no seal stored** | `x14-sign-seal-grant`: grant EXECUTE on `signature_seal` to `north_star_contact` |
| R9 | PG: staff void ⇒ original and void receipts **both** readable, void embeds original's SHA-256 (two rows) | `x14-sign-void-preserve`: void writer sets the obligation `voided` without inserting the void outcome |
| R11 | Verifier: one byte of `document.pdf` changed ⇒ **invalid** | `x14-sign-pdf-hash`: skip the PDF hash comparison |
| R12 | Verifier with key set (a): seal by a kid revoked in the set, `sealedAt` inside its active window ⇒ **invalid** | `x14-sign-revoked-kid`: ignore `revokedAt` |
| R13 | PG: a template field's `customer_disclose` permission withdrawn **by a policy change** (no new release, so the release fence does not kill the grant first [C6]); `contact_read` on a **sign** link ⇒ **zero bytes** | `x14-sign-disclosure`: `contact_live_grant` (`0116:190`) skips `contact_version_allowed` for sign grants |
| R14 | PG: `contact_signature_open` without a prior `disclose` event for this grant and version ⇒ **no challenge** (`disclose_event_id` is nullable in the table, so no constraint shadows the check [C6]) | `x14-sign-served`: drop the disclose-event requirement in the function |
| R15 | API: outcome with a junk 64-byte seal ⇒ office shows *cannot be verified*, no valid download | `x14-sign-seal-checked`: API treats any stored seal as verified |

R10 is retired (challenges die with the grant by restore generation; S1's control covers it).

Tests only (no control; the failure announces itself or another named control covers it):
double-sign race returns "already signed" and the exact retry returns the receipt; sign vs.
point / reissue / revoke / activation / line insert (§6); ceremony for another grant, older
than 5 min, another credential, old generation; ceremony consumed by a new prompt cannot sign;
`signature_seal` refuses `sealed_at` before `occurred_at` or > 5 s from the DB clock; a
re-seal a year later verifies (no upper bound); sealer refuses non-canonical receipt bytes;
framed seal and rotation-statement golden vectors; bundle's own `keys.json` is not an
anchor; anchor (b) alone prints "revocation not checked"; key row that does not chain from
the root is ignored and alarmed; sealer replays its file after a restore to an older backup;
break-glass root; a thief's k3′ signed by revoked k2 is untrusted with (a) (chain through a
revoked kid) and `sealer:rotate` refuses a revoked predecessor; a second successor of one kid
refused (`UNIQUE(predecessor_kid)`); restore to an older backup then sealer start replays a
revoke (stolen k2 stays revoked) and k3's register without index collision; the sealer login
can EXECUTE nothing but its five functions; a signed grant stays live after `complete`
(receipt page, download, retry, void shown) while open and sign refuse; receipt `occurredAt`
before the ceremony's `answered_at` or > 5 s before the DB clock refused; the old tab's challenge refused
under a reissued grant; staff download refused without `documents:download`; a flagged seal
is superseded, and so is a flagged one that in fact verifies (wrong root list) [N3]; a sealer whose host clock is 6 s off still
seals; point vs. sign from both sides completes without deadlock; one-shot re-seal after revocation verifies; junk seal superseded; tenant
keeps serving with a quarantined receipt and is refused on a PDF blob mismatch; "record
changed since" and "seal pending" lines; intent/assertion fields present and challenge
recomputes; slot `templateId` ≠ purpose `templateId` refused (compiler + writer); wrong
contact relation; position 2 on a 1-signer slot; unsigned photo never changes slot status;
delete of a referenced blob/version refused; tenant export includes the full key chain;
absence parity and older reader refuses; Customize parser/apply/targets/upgrade diagnostic.

"Test it yourself" (≤ 10 min): apply the patch (slot with inline consent + sign link),
generate the agreement, *Request signature*, sign on the phone, download the bundle, run the
verifier with `--root` from the Record (valid), edit `occurredAt` and run again (invalid),
`pnpm sealer:rotate`, run the original bundle again (valid), void from the Record, see both
receipts.

## 10. Owner rulings (decided 2026-12-06)

- **O1 — void.** Staff with `void-signature` plus passkey; reason required; the void shows on
  the contact's receipt page while a grant is live; the original bundle stays valid as "what
  was signed then"; the office Record shows both. (§5)
- **O2 — trust anchor.** Publish the key set at the contact origin; pin and display the root
  kid; no transparency log in 4a. (§4 anchors)
- **O3 — record move.** A signature does not move the record in 4a; ruled with 4b. (§1b, §8)
- **O4 — key scope.** Deployment-global; first (root) kid pinned in configuration. One-way
  door. (§2, §4)
- **O5 — retained proof.** The WebAuthn assertion and verbatim intent are kept in the receipt
  from the first signature; adds a credential public key to the customer's bundle; no IP or
  user agent. (§2, §4)
- **O6 — lost or stolen key.** 4a ships "revoked kid = invalid" and a logged break-glass
  new-root procedure; automatic re-seal is 4b; until then affected receipts are re-sealed by
  the operator's one-shot command. (§4)
- **O7 — edits after signing.** Allowed in 4a with the "record changed since" line; a hard
  freeze comes with the 4b completion guard. (§3, §6)
- **O8 — receipt download.** Contact download during the session only in 4a; staff hand
  over the bundle from the Record. (§5)
- **O9 — split.** 4a → 4a-1 and 4a-2; decline in 4a-2. (§8)

Unchanged from the first draft, no ruling: decline needs passkey proof (4a-2); one locale
per consent revision; typed name only in 4a (drawn mark 4b); older-snapshot loss handled by
4b receipt import.

**Decisions taken inside the rulings (one line each):**
- R4 asserts the partial unique via direct insert, not the status check the read preferred:
  the status check is always shadowed by the index, the index is not shadowed by the status
  check when the writer is bypassed.
- With only a pinned root (anchor b) the verifier says *valid — revocation not checked*;
  revocation is read only from a key set obtained outside the bundle.
- The sign ceremony stores the reply before verifying and `verified_at` after, so R5 kills
  exactly the verification check.

- Round 2 [C1-C9]: every confirming-read item applied as its smallest fix; O1-O9 unchanged.
  Staff void time uses the same proposed-within-bound rule as sign (C2). The sealer login's
  EXECUTE set is five functions; the flag function belongs to the receipt-reading logins.

## Open for owner

None. Every finding and confirming-read item resolves within O1-O9.

## Appendix — ADR-0078 amendment draft (corrected per the read; for owner acceptance)

> ### Amendment (draft): signature slot v1 and sealed receipts
> A `signature` document field declares one exact-version source, ordered signers (contact
> via a stored relation, or staff via a permission), and a consent text `(id, revision)`.
> Consent revisions are immutable release declarations, copied on first use into a retained
> store keyed by digest. A signature obligation stores and locks its current version pointer;
> every point (request, replacement, re-request) increments it, and a request or challenge is
> live only while its pointer equals the obligation's, so an earlier challenge cannot complete
> at an equal record revision or with equal bytes. The challenge is the WebAuthn challenge of
> a fresh user-verified passkey assertion over the canonical intent (pointer, version digest,
> consent digest, outcome, capture); a signature is recorded only after that assertion is
> verified, and the intent and assertion are retained in the receipt. At most one
> signed-or-declined outcome exists per obligation pointer and signer position. Void is a
> separate staff outcome referencing the original; both remain. A receipt's time is proposed
> by the writing login and stored only within a stated bound of the passkey verification and
> the database clock. A receipt is canonical JSON
> produced by the one platform canonicalizer, stored and shipped as exact bytes, and sealed by
> an isolated platform Ed25519 key over framed input. Receipt signing keys are
> deployment-global, not tenant data. The key history (activation, retirement,
> revocation, forward rotation statements) is retained permanently and exported in full with
> the receipts that reference it. The root key id is pinned in deployment configuration
> outside the database and displayed to users; a verifier trusts a sealing key only through a
> key set obtained outside the bundle or a forward chain from a pinned root, never through the
> bundle's own keys. A key certifies at most one successor; a chain that passes through a
> revoked key is untrusted; the replacement for a stolen key is a new root (break-glass), never
> a successor certified by the stolen key. The sealer's own key-history file records every
> registration, retirement and revocation and replays them after a database restore. A
> revoked key's seals are all untrusted and all replaced by re-sealing,
> never by editing a receipt. Only the sealer's database login can store a seal. No IP address
> or user agent is stored. This is attribution and tamper evidence, not a jurisdictional
> certification.

ADR-0081 needs no amendment: Sign is already admitted; the verified `purpose='sign'`
ceremony is the "separate fresh challenge over the displayed PDF and consent" it requires.

## As built in 4a-1 fix round 1 (2026-12-06)

- **One-way door: frozen consent bytes.** `consent_text_revisions` stores the canonical bytes
  once per (consentId, revision, locale) (`UNIQUE` + `ON CONFLICT DO NOTHING`). Any later change
  to `canonicalize()` output refuses every Request signature under an already-stored revision.
  Changing the canonicalizer, or reusing a revision number for new words after a slot was
  removed and re-added, is a one-way door; a wording change is a new revision. Admission counts
  consent length in Unicode code points, as PostgreSQL does.
- **Typed name.** The typed name is the signer's capture: hashed into the passkey intent and
  stored in the receipt, never compared with the contact's stored name. `signer.displayName` and
  `onBehalfOf` are the contact's stored caption; someone who types another name still signs as
  the named contact, and the receipt shows both.
- **Seal flags.** Only the office flags a seal, inside a staff request for its own tenant and a
  company whose attachments the staff member may view, and only when the sealing key is trusted
  and the seal is malformed or its Ed25519 signature fails. A wrong root setting or an untrusted
  kid reads "cannot be verified" and flags nothing.
