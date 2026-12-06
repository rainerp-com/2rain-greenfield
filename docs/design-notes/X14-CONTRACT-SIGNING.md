# X14 slice 4 · Sign the rental contract (signature slot, exact-version challenge, sealed receipt)

**Design only, no product code. Based on `origin/main` at `00e3e241` and the unmerged
`packet/X14-CUSTOMER-LINKS-S3` at `66f8fdf72`.** Companion to
[X14-CUSTOMER-LINKS.md](X14-CUSTOMER-LINKS.md) (slice 4 row, Q2, Q5, "What stays narrow").
Authority: [ADR-0078 §Signing and attribution](../decisions/ADR-0078-governed-documents-files-templates-and-signatures.md#signing-and-attribution),
[ADR-0081](../decisions/ADR-0081-staff-sign-in-and-decision-authority.md) (Sign is an admitted contact purpose).
Jurisdiction-specific signature certification (eIDAS QES/AdES, ESIGN/UETA attestations,
qualified timestamps) stays out of scope: this block supplies attributable intent and
verifiable bytes, as ADR-0078 says.

## The finding this note closes

The slice 4 row assumes "DOCS-1's signature slot and exact-version challenge". Neither
exists on `main`. `DocumentFieldDefinitionSchema` (`packages/canonical-model/src/schemas.ts:3309`)
admits only `type: 'files'`; the only purpose kinds are `view` (main) and `decide` (S3);
no table, function or key stores a signature, consent text or receipt seal. The only
asymmetric platform key is the identity service's Ed25519 **invitation** key
(`apps/api/src/contact-identity.ts:63`, kid = SHA-256 of SPKI) with no history: rotating it
today simply invalidates outstanding invitations, which is correct for invitations and
wrong for receipts. This note designs the missing piece as a general platform block.

## At the rental counter (4a)

The shop issues rental agreement RA-1042 (PDF generated from the record, version 3) for
the replacement lift. On the record's **Signatures** section, slot "Customer signature"
reads *Awaiting Morgan Lee (Maintenance lead, for Northside Plant Ltd)*. The dispatcher
issues the invitation; Morgan opens it, reads the PDF (same bytes, same digest the shop
sees), reads consent text "Rental agreement consent, revision 2", types her name, presses
**Sign** and confirms with her passkey. She gets a receipt page with **Download signed
receipt** (a ZIP: the unchanged PDF, `receipt.json`, `keys.json`, a plain-text
`VERIFY.txt`). The office record now shows *Signed by Morgan Lee, 2026-12-09 14:02 UTC,
receipt R-…*. A year later, after two key rotations, anyone with the ZIP and the public
verifier (`node scripts/verify-signature-receipt.mjs bundle.zip`) gets **valid**; changing
one byte of the PDF, the time, or the name gets **invalid**.

## One block, five businesses

| Business | Slot on | Signer(s) | Source of the exact bytes |
| --- | --- | --- | --- |
| Rental + repair | Rental agreement | Customer contact (4a); shop counter-sign (4b) | Generated PDF template |
| Fabrication | Drawing package / sales order | Customer approver, then shop engineer (4b order) | Generated PDF or a published upload category (4b) |
| Distribution | Credit application / delivery note | Customer contact | Generated PDF |
| Logistics | Stop (bill of lading) | Receiver contact; driver as staff signer (4b) | Generated PDF per stop |
| Handyman | Visit work order / change order | Homeowner contact | Generated PDF |

Same handlers, same tables, same receipt format; only the release declarations differ.
A signature slot never satisfies a photo slot and vice versa (X3 predicates stay typed).

## 1. Declarations (release artifacts)

**1a. Consent text** — new closed member `declareConsentText`:

```json
{ "kind": "declareConsentText", "schemaVersion": "northstar.consent-text/v1",
  "consentId": "acme.rent:consent.rental_agreement", "revision": 2, "locale": "en-CA",
  "title": "Rental agreement consent",
  "text": "By typing my name and pressing Sign I agree to the attached agreement ..." }
```

- `consentDigest = SHA-256(canonicalize({consentId, revision, locale, title, text}))` using
  `packages/canonical-model/src/canonicalize.ts`. Text 20–4000 chars, NFC, no markup.
- A revision is immutable: the compiler refuses a changed text under an existing
  `(consentId, revision)` across the release lineage (upgrade replay diagnostic). Editing
  in Customize always produces `revision + 1`. Retiring is a lifecycle flag, never a delete.
- One locale per revision in 4a; translations are separate revisions keyed by locale (4b, Q4).

**1b. Signature slot** — `addDocumentField` gains `type: 'signature'` (ADR-0078 already
admits it; it is a new schema arm, so existing `files` releases keep identical bytes):

```json
{ "schemaVersion": "v7", "type": "signature",
  "entityId": "acme.rent:entity.rental_agreement", "fieldId": "acme.rent:field.customer_signature",
  "label": "Customer signature",
  "source": { "kind": "template", "templateId": "acme.rent:template.rental_agreement" },
  "consent": { "consentId": "acme.rent:consent.rental_agreement", "revision": 2 },
  "order": "sequential",
  "signers": [
    { "position": 1, "roleId": "acme.rent:signer.customer", "label": "Customer",
      "party": { "kind": "contact", "relationId": "acme.rent:relation.agreement_contact" },
      "capacityLabel": "Authorized representative" } ],
  "completion": { "kind": "none" } }
```

- **4a admits exactly:** `source.kind = 'template'`, one signer, `party.kind = 'contact'`,
  `completion.kind = 'none'`. Everything else is refused with a "not yet" diagnostic.
- **4b adds:** `source.kind = 'category'` (a published, customer-disclosable upload
  category — staff explicitly selects the exact scanned version, design-note Q2);
  `party.kind = 'staff'` (permission-gated: `{ permissionId }`) for counter-signing;
  2–4 signers with `order: 'sequential' | 'any'`; `completion.kind = 'guard'` (X3 predicate
  `signatureSlotComplete(fieldId)` usable on a staff move, e.g. *Release equipment*);
  `completion.kind = 'move'` (one designated ordinary edge, checked by S3's
  `contact_decision_edge` clauses, fired by the last signature).
- Capacity: the slot carries a fixed `capacityLabel`; the signer's *on behalf of* is the
  contact's stored Party name at sign time (server-supplied, never typed by the signer).
- The compiler resolves the template to the slot's own entity, the consent to an active
  revision in the same release, the relation to a stored reference from the slot's entity
  to a contact type; refuses cross-type slots, parent-scoped child entities (as S3 N8),
  wildcard IDs, duplicate positions and a slot used as input to any Tier B capability.

**1c. Customer link purpose** — `{ "kind": "sign", "fieldId": "<signature slot>", "position": 1 }`
on `declareCustomerLink`. The link's `contactRelationId` must equal the signer's
`party.relationId` (compiler + writer check). Lifetime ≤ 24 h as today.

## 2. Storage (one forward migration per slice; numbers allocated at merge)

All tables: tenant/environment/company scoped, forced RLS, `REVOKE ALL FROM PUBLIC`,
immutability trigger (`platform.refuse_staff_audit_change`) except the named mutable
columns, `SECURITY DEFINER` functions with `search_path=pg_catalog,pg_temp`, contact role
gets EXECUTE on purpose functions only.

| Table | Rows, keys, constraints |
| --- | --- |
| `platform.signature_obligations` | One row per `(company, entity, record, field_id)`. **Mutable pointer** (amendment 5): `version_id`, `digest`, `consent_digest`, `pointer_revision bigint` (+1 on every replacement or re-request), `status` (`open`,`complete`,`declined`,`voided`), `release_id`, `fence`. FK to `document_versions`. Only `platform.signature_obligation_point` (staff) and the sign writer update it, always under `FOR UPDATE`. |
| `platform.consent_text_revisions` | Immutable copy of every consent revision ever presented: `consent_digest` PK, id, revision, locale, title, text. Inserted (on conflict do nothing, digest-checked) when an obligation is pointed. Survives release rollback and lineage reset of release blobs. |
| `platform.signature_challenges` | S3 pattern: `challenge_digest` PK (SHA-256 of the intent, §3), `handle_digest`, `grant_id`, `obligation_id`, `pointer_revision`, `version_id`, `digest`, `consent_digest`, `position`, `outcome` (`sign`/`decline`), `capture_digest`, `issued_at`, `expires_at` (≤ 10 min, ≤ session), `consumed_at`. |
| `platform.signature_outcomes` | The fact. `outcome_id`, `obligation_id`, `pointer_revision`, `position`, `kind` (`signed`,`declined`,`voided`), `voids` (FK to an outcome, `UNIQUE`, only for `voided`), signer columns (account or staff principal, contact type/id, display name, role, capacity, on-behalf-of), `version_id`, `digest` (FK to `document_blobs(owner_scope,digest)` — purge-blocking), `consent_digest` (FK), `capture` jsonb, `capture_digest`, `authentication_id` `UNIQUE` (the passkey ceremony), `grant_id`, `request_key` `UNIQUE`, `request_digest`, `release_id`, `fence`, `occurred_at` (DB-observed), `receipt` bytea (canonical receipt bytes, §4), `receipt_sha256`, `event_id` (FK contact access event), `invocation_id` (trust receipt). **One-outcome constraint (amendment 8):** partial `UNIQUE(obligation_id, pointer_revision, position) WHERE kind IN ('signed','declined')`; a void is a separate row referencing the original, so both stay. |
| `platform.receipt_signing_keys` | Deployment-global key **history** (not tenant data): `kid` PK (SHA-256 of SPKI, as the invitation key), `alg='Ed25519'`, `spki`, `activated_at`, `retired_at`, `revoked_at`, `revocation_reason`, `predecessor_kid`, `rotation_statement` (predecessor's signature over the new SPKI + activation time; null for the first key). Partial unique index: one row `WHERE retired_at IS NULL`. Rows are never deleted; `retired_at`/`revoked_at` set once. |
| `platform.signature_receipt_seals` | `(outcome_id, kid)` PK, `sealed_at`, `signature` bytea(64). Several seals per receipt are allowed (re-seal after compromise, 4b). Insert only through `platform.signature_seal` granted to the new `north_star_receipt_signer` login. |

Also: `contact_ceremonies` gains `purpose text NOT NULL DEFAULT 'redeem' CHECK (purpose IN ('redeem','sign'))`;
`contact_redeem` refuses `purpose='sign'` and the sign writer refuses `purpose='redeem'`.
`contact_access_events.event_type` adds `sign`, `sign-decline`, `sign-void`, `receipt-read`.
`contact_grants` gains nullable `obligation_id`, `pointer_revision` (set only for `sign`
grants; a check ties them to purpose via the issue function).

**Readers.** The `signature` field arm, `declareConsentText` and the `sign` purpose are a new
semantic: one new mandatory surface-reader rung assigned at merge; an older reader refuses a
release containing any of them; a release with none of them is byte-identical to today's
(absence parity test, as S1). Tenant-completeness manifest classifies all new tenant tables
as retained/immutable; `receipt_signing_keys` as platform-global and exported with every
tenant export restricted to the kids its seals reference.

## 3. The exact-version challenge

1. **Point (staff).** *Request signature* on the Record: the staff writer locks header
   (`FOR SHARE`), then obligation (`FOR UPDATE`, created if absent), sets `version_id`/`digest`
   to the chosen generated version of the slot's template, `consent_digest` from the active
   release, increments `pointer_revision`, copies the consent revision, then issues the grant
   with that `obligation_id`/`pointer_revision` (S1 issue path, staff passkey confirmation).
   **Replacing the PDF** (regenerate → *Use this version for signing*) is the same writer: it
   bumps the pointer and revokes every live grant on the obligation in the same transaction.
   So a replacement kills the old challenge even when the record revision is unchanged.
2. **Open (contact).** `platform.contact_signature_open(handle, epoch, grant, outcome, capture)`
   rechecks the live grant and obligation (`status='open'`, pointer matches grant) and stores a
   challenge whose digest is
   `SHA-256("northstar.sign-intent/v1\n" ‖ canonicalize({grantId, obligationId, pointerRevision, position, versionId, pdfSha256, consentDigest, outcome, captureDigest, nonce}))`
   with a 32-byte server nonce. The intent JSON is returned to the page, which shows the
   digest prefix beside the PDF.
3. **Prove (identity service).** The intent digest **is** the WebAuthn challenge.
   The identity service runs a `userVerification: 'required'` assertion on the contact RP for
   the account's current-generation credential, records a `purpose='sign'` ceremony with
   `challenge = intent digest`, `grant_id`, and marks it consumed. Nothing else can create one.
4. **Commit (contact writer).** `platform.contact_sign(handle, epoch, grant, request_key, intent, capture, authentication_id)`:
   lock order = S3's (request key → issuer → contact account → grant → release pointer →
   policy → source lines → company master → header `FOR SHARE`) then **obligation `FOR UPDATE`
   → challenge**. Under the locks: live grant (`contact_live_grant`), session window,
   `document_generated_allowed(..., verify_revisions => true)` (the contract still matches the
   record's terms), obligation `status='open'` and `(pointer_revision, version_id, digest,
   consent_digest)` equal to the intent, the live release's slot consent digest equal too,
   blob digest re-hashed from the stored bytes equal to `digest` (4a: compare stored
   `document_blobs.digest`; full re-hash in the sealer), recomputed intent digest = challenge
   digest = ceremony challenge, ceremony consumed, ≤ 5 min old, same credential/generation,
   challenge unconsumed and unexpired, capture digest matches. Then consume the challenge,
   insert the outcome (canonical receipt bytes built **in SQL** from stored columns only),
   access event, one trust receipt (invocation + change document of the obligation status,
   domain event, outbox — the outbox row wakes the sealer), set obligation status
   (`complete` when all positions signed; `declined` on decline). All or nothing.
5. **Seal (isolated signer).** `north_star_receipt_signer` (separate process and DB login,
   modelled on the S1 scanner worker; only it holds the Ed25519 private key) reads the outbox,
   re-hashes the PDF blob and the canonical receipt bytes, signs, and calls
   `platform.signature_seal(outcome_id, kid, sealed_at, signature)`, which refuses unless
   `kid` is the single active key and the outcome has no seal by that kid. The contact page
   waits up to 10 s for the seal, then shows *Signed — receipt being sealed* with a reload.
   The web, contact and worker logins have no EXECUTE on `signature_seal` and no key.

Retry: an exact replay of `request_key` with the same digest returns the stored receipt after
`authorizeBeforeReplay`-style live grant + fence check (S3); a different digest conflicts.

## 4. Receipt format and offline verification

`receipt.json` = `{ "receipt": R, "seals": [S…] }`. `R` (`northstar.signature-receipt/v1`) holds:
`receiptId`, `kind` (`signed|declined|voided`), `occurredAt` (DB-observed UTC, µs ISO-8601),
`company {id, legalName}`, `record {entityId, recordId, displayId, label}`, `slot {fieldId,
label, position, pointerRevision}`, `document {versionId, sha256, byteLength, fileName,
templateId, templateRevisionId, releaseRoot}`, `consent {consentId, revision, locale,
title, text, sha256}`, `signer {kind, principalId, displayName, roleId, roleLabel,
capacityLabel, onBehalfOf}`, `capture {kind:'typedName', value, sha256}`, `authentication
{method:'webauthn-passkey', userVerified:true, credentialIdSha256, challenge}`, `issuedVia
{grantId, definitionId}`, `reason` (decline/void, ≤ 500 chars) and `voids {receiptId,
receiptSha256}` (void only). No IP address or user agent (ADR-0078).
Each seal `S = {kid, alg:'Ed25519', sealedAt, sig}` where `sig` signs
`"northstar.signature-seal/v1\n" ‖ SHA-256(canonical R) ‖ kid ‖ sealedAt`.

`keys.json` = the key history needed for this receipt: each `{kid, spki, activatedAt,
retiredAt, revokedAt, predecessorKid, rotationStatement}` back to the deployment's first key.

**Offline verification** (`scripts/verify-signature-receipt.mjs`, no network, no DB): (1)
canonicalize `R`, recompute `receiptSha256`; (2) find a seal whose `kid` is in `keys.json`,
`SHA-256(spki) = kid`, `activatedAt ≤ sealedAt < retiredAt ?? ∞`, and not revoked at or
before `sealedAt`; verify Ed25519; (3) walk `rotationStatement`s from that key back to a
**trust anchor** the verifier already holds (a pinned kid, or the deployment's published key
set at `https://<contact-origin>/.well-known/northstar-receipt-keys.json`); a bundle's own
`keys.json` is never its own anchor; (4) SHA-256 of the PDF = `document.sha256`; (5)
`consent.sha256` and `capture.sha256` recomputed from the included text; (6)
`occurredAt ≤ sealedAt ≤ occurredAt + 24 h`. Output: `valid`, or the first failing check.
The same code runs server-side on every receipt read (staff and contact) and on restore.

**Rotation.** Operator starts the signer with a new key; on start it registers the kid with a
rotation statement signed by the still-held predecessor, retiring the predecessor at that
instant (one transaction). Old receipts keep verifying because history rows are permanent.
**Compromise (4b):** mark `revoked_at` (backdated to the suspected time); the sealer re-seals
every receipt sealed by that kid after the revocation instant with the current key (a second
seal row; `R` bytes unchanged); the verifier rejects the revoked seal and accepts the new one.

## 5. Decline, void, retention, restore

- **Decline (4a).** Same challenge with `outcome:'decline'`, optional reason, passkey proof;
  sealed receipt; obligation `declined`. Staff re-request = new pointer revision (same bytes
  allowed) and a new grant.
- **Void (4a minimum: staff only).** Governed staff operation *Void signature* with permission
  `northstar.documents:permission.void-signature`, reason, staff passkey confirmation; locks
  obligation; inserts a `voided` outcome with `voids = original` (unique: one void per
  outcome); obligation `voided`; sealed receipt that embeds the original receipt's SHA-256.
  The original receipt stays and stays valid as a statement of what happened then; the void
  receipt is the later statement. Contacts cannot void.
- **Reissue.** S1's reissue rule plus: predecessor still active, exactly one successor
  (`predecessor UNIQUE`), same `obligation_id/pointer_revision`; two reissues race on the
  obligation lock and the grant lock; the loser issues nothing.
- **Retention.** Outcomes FK `document_blobs`, `document_versions` and
  `consent_text_revisions`; no delete grants exist; the future purge writer (none on `main`;
  `grep purge db/migrations` finds only a queued note) must treat outcomes as active
  references — an architecture test lists `signature_outcomes` among purge-blocking references.
- **Restore.** Retained: outcomes, seals, consent copies, blobs, obligations. A new restore
  generation invalidates grants, sessions, ceremonies and open challenges (S1 mechanism).
  Before serving, re-verify every seal and blob digest; refuse to serve the tenant on mismatch.
  An older snapshot can lose a signature the contact holds a valid receipt for: 4b adds staff
  **Import receipt** (verify offline-format bundle, re-insert the outcome as `restored-import`
  evidence with the original bytes). Key history is never restored from a tenant snapshot.

## 6. Races (each a PG test over independent connections, real roles)

| Race | Serialization | Expected |
| --- | --- | --- |
| Double Sign (two tabs, two challenges) | obligation `FOR UPDATE` + one-outcome unique | one outcome; second refused; exact retry returns receipt |
| Sign vs. decline | same | one outcome |
| Sign vs. reissue | grant lock, obligation lock | either signed under old grant then reissue refused (obligation not open), or reissue first and old challenge refused |
| Sign vs. PDF replacement (same record revision) | obligation pointer | replacement first ⇒ zero signatures; sign first ⇒ replacement refused (`status='complete'`) until a staff void, which keeps the original outcome |
| Sign vs. record edit of terms | source lines/header `FOR SHARE` vs writers | edit first ⇒ `document_generated_allowed` false, zero signatures |
| Sign vs. consent revision (release activation) | release pointer `FOR SHARE`, fence | activation first ⇒ grant dead, zero signatures |
| Sign vs. revoke / recover contact | account `FOR UPDATE` | revoke first ⇒ zero; sign first ⇒ outcome kept |
| Void vs. sign | obligation lock | void needs an existing outcome; no void of a non-signature |
| Two seals | `(outcome, kid)` PK | one seal per kid |
| Key rotation mid-seal | active-key row `FOR SHARE` in `signature_seal` | seal by retired key refused; sealer retries with new key |

## 7. Customize and drafter

Closed members `declareConsentText`, `addDocumentField{type:'signature'}`,
`declareCustomerLink{purpose:'sign'}` in the strict patch parser, split apply modules, the
target catalog (only templates on the slot's entity, active consent revisions, stored contact
relations) and the two-stage drafter registry, in the same slice. Visual Customize: *Documents
and reports → Ask a customer to sign*: pick the template, the recipient link, write or pick
consent text (shows "revision N"), preview with a synthetic signer and a sample receipt.
The assistant drafts declarations; it never signs, voids or requests signatures on its own
(signing is reserved to a human principal; requesting is a confirmation-class operation).
Eval: five businesses with unfamiliar labels (e.g. "Hire docket", "Bill of lading",
"Change order") in held-out cases.

## 8. Slices

**4a — one slot, one contact signer, generated PDF (rental owner usable).**
Consent text, `signature` field (4a subset), `sign` purpose, obligation pointer, challenge +
passkey ceremony, sign/decline, staff void, canonical receipt, isolated sealer with key
history and rotation statement, bundle download, offline verifier script, Record
*Signatures* section, Customize + drafter, restore re-verify, migration + rung.
Depends on S3 merged (same files: `contact-http.ts`, `customer-link.ts`,
`compiler/src/documents.ts`, `0116`'s recipient function); runs after it, not beside it.

**4b — the rest.** Staff signers and counter-sign, multiple signers and order, upload-category
sources, drawn mark, completion guard (X3) and completion move, compromise re-seal, receipt
import after older restore, translations, signer-facing receipt list across grants.

## 9. Slice 4a acceptance

| Checkpoint | Tests | Expected-red control (single check weakened → observation that must fail) |
| --- | --- | --- |
| Morgan signs RA-1042 v3; office sees *Signed*; bundle verifies offline | PG journey + phone browser (contact + staff authenticators); verifier unit tests over golden bundles | **R1 `x14-sign-seal-verify`:** skip Ed25519 verification in the verifier — "Edited signing time fails offline verification" accepts an altered `occurredAt` beside the original PDF |
| Live challenge against another PDF or consent | PG: challenge for v3, obligation repointed to v4 at equal record revision; consent revision changed by activation; intent with a different `pdfSha256`/`consentDigest` | **R2 `x14-sign-pointer`:** drop the `pointer_revision` comparison — "Replacement at the same revision yields zero signatures" observes one. **R3 `x14-sign-intent-digest`:** drop the PDF/consent digest from the recomputed intent — "Challenge for another PDF yields zero signatures" observes one |
| Double sign, sign vs decline | PG race, two connections | **R4 `x14-sign-one-outcome`:** drop the partial unique — two outcomes observed |
| Passkey is fresh and bound | PG + identity unit: redeem ceremony replayed as sign proof; sign ceremony for another grant; ceremony older than 5 min; credential of an old generation | **R5 `x14-sign-ceremony-purpose`:** drop the purpose check — redeem ceremony produces a signature |
| Terms changed after generation | PG: edit rate on the record after v3 | **R6 `x14-sign-source-current`:** drop `document_generated_allowed` — signature recorded over stale terms |
| Key rotation and compromise boundary | verifier: bundle sealed by k1, verified after k2 and k3 with anchor k3; forged key set without rotation statement | **R7 `x14-sign-anchor`:** accept the bundle's own key set as anchor — forged key set verifies |
| Altered bytes | verifier: one byte of PDF, consent text, typed name, kind | covered by R1 and the digest checks (unit cases, no extra control) |
| Only the sealer can seal | grant inventory test; web/contact/worker logins call `signature_seal` | **R8 `x14-sign-seal-grant`:** grant EXECUTE to `north_star_contact` — "Contact login cannot mint a seal" observes a seal |
| Decline and void each have a receipt; original preserved | PG: decline receipt; staff void receipt references original SHA-256; second void refused | **R9 `x14-sign-void-preserve`:** make void update the original row — original receipt bytes changed |
| Reissue | PG: reissue twice concurrently; reissue after signature | covered by S1 reissue controls + obligation status (one line) |
| Retention and restore | PG: delete of referenced blob/version refused; restore generation kills open challenge; restored seals re-verified; corrupted seal refuses serving | **R10 `x14-sign-restore-challenge`:** keep challenges across restore generation — old challenge signs after restore |
| Unsigned photo | PG: a photo upload on the same record never changes slot status | test only |
| Wrong contact / role | PG: grant for a contact not equal to the slot signer relation; position 2 on a 1-signer slot | test only (compiler + writer refusal) |
| Customize | unit + drafter eval across the five businesses; absence parity; older reader refuses | test only |

"Test it yourself" (≤ 10 min): declare consent + slot + sign link in Customize, generate the
agreement, request the signature, sign on the phone, download the bundle, run the verifier,
edit `occurredAt` and run again, rotate the key (`pnpm sealer:rotate`), run again: valid.

## 10. Open questions (recommended answers)

1. **Is decline subject to a passkey proof?** Yes — same ceremony, receipt sealed. *No ruling needed.*
2. **Who may void, and must the signer be told?** Staff with the void permission plus passkey
   confirmation; 4a shows the void on the contact's receipt page if they still hold a grant;
   outward notice goes through governed communications later. **Owner ruling needed**
   (product-visible: a customer's signature can be voided by the shop).
3. **Trust anchor for offline verification.** Publish the key set at the contact origin's
   `/.well-known` path and print the current kid's fingerprint in `VERIFY.txt`; rotation
   statements chain new keys to old. **Owner ruling needed** on whether the operator also
   anchors keys externally (e.g. a transparency log) — recommended *not in 4a*.
4. **Consent text locales.** One locale per revision in 4a; the signer sees the slot's
   revision only. 4b: per-locale revisions, signer picks, receipt records the one shown. *No ruling.*
5. **Typed name vs. drawn mark.** Typed name only in 4a (exact, small, verifiable); drawn
   mark as SVG path in 4b. *No ruling.*
6. **Does a signature move the record?** Not in 4a (status on the slot only). 4b's
   `completion: move` reuses S3's edge rules. **Owner ruling needed** with 4b, since a
   customer action then changes business state beyond the Decide amendment.
7. **Older-snapshot restore losing a signature the customer holds.** 4b receipt import.
   *No ruling.*
8. **Key scope: deployment-global vs. per tenant.** Deployment-global (one sealer, simpler
   rotation); tenant export carries the referenced history. **Owner ruling needed** —
   it survives a lineage reset (one-way door, AGENTS §3 STOP (a)).

## Appendix — ADR-0078 amendment draft (needs owner acceptance with Q2, Q3, Q8)

> ### Amendment (draft): signature slot v1 and sealed receipts
> A `signature` document field declares one exact-version source, ordered signers (contact
> via a stored relation, or staff via a permission), and a consent text `(id, revision)`.
> Consent revisions are immutable release declarations, copied on first use into a retained
> store keyed by digest. A signature obligation stores and locks its current version pointer;
> replacing the document or re-requesting increments it and revokes live requests, so an
> earlier challenge cannot complete at an equal record revision. The challenge is the
> WebAuthn challenge of a fresh user-verified passkey assertion over the canonical intent
> (pointer, version digest, consent digest, outcome, capture). At most one signed-or-declined
> outcome exists per obligation pointer and signer position. Void is a separate staff
> outcome referencing the original; both remain. A receipt is canonical JSON built from
> stored columns, sealed by an isolated platform Ed25519 key whose history (activation,
> retirement, revocation, predecessor rotation statements) is retained permanently and
> exported with the receipts that reference it. Only the sealer's database login can store
> a seal. A compromised key's later seals are replaced by re-sealing, never by editing a
> receipt. No IP address or user agent is stored. This is attribution and tamper evidence,
> not a jurisdictional certification.

ADR-0081 needs no amendment: Sign is already admitted; the `purpose='sign'` ceremony is the
"separate fresh challenge over the displayed PDF and consent" it requires.
