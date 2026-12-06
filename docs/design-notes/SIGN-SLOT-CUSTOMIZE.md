# SIGN-SLOT-CUSTOMIZE · Set up contract e-signing through Customize (X14-SIGN-4A1 D2)

**Design only, no product code, no migration written.** Drafted 2026-12-06 on
`packet/SIGN-SLOT-CUSTOMIZE-DESIGN`, cut from `origin/packet/X14-SIGN-4A1` at `4ad08b8e4`
(confirming review MERGE). Every `file:line` below is on that tip unless it says `main`.
Closes on paper: review D2 (`docs/execution/reviews/X14-SIGN-4A1-review.md`), the two items in
`-confirm.md` §5, and `RENTAL-CUSTOMIZE-GAPS.md` rows S28 and S29 on `main`
(`docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md:55-56`).

Owner rulings this note works inside: a **building block** (any record type that has a
document template, not rental-only); **plain sentences**; the **AI drafter may propose** a slot
and a consent change; **real e-signing is required** for the rental walkthrough.

## 1. Problem — the rental agreement

Hilltop Hire has a record type *Rental agreement* with a generated PDF template *Rental
agreement* and a stored link *Customer contact* to a Contact. The owner wants the customer to
sign each agreement.

1. **Adding the slot.** Customize offers *A new files field* only
   (`apps/web/src/customize-screen.ts:1024`). The customer-link form already offers *Ask the
   recipient to sign* — but only once a slot exists (`customize-screen.ts:787-788`, fed by
   `packages/customization/src/targets.ts:1097-1110`). The only way to get a slot today is a
   hand-written `addDocumentField{type:'signature'}` JSON patch. The owner cannot do that.
2. **Changing the words.** In March the owner's lawyer adds a damage-waiver sentence. There is
   no operation for it. Editing the slot's consent under the same revision is refused at
   publish (`packages/customization/src/upgrade-diagnostics.ts:162`). That check compares
   only with the immediate parent (`packages/customization/src/candidate.ts:114-124`).
3. **The silent trap.** Suppose the slot is removed and added again, or a revision goes back
   to a lower number. Then a revision number can return with new words, and publishing
   accepts it. The database stores consent bytes once per `(consent_id, revision, locale)`
   (`db/migrations/0128_contract_signatures.sql:42-53`, `ON CONFLICT DO NOTHING` at
   `:569-572`). Every later Request signature under that number is then refused, with the
   generic refusal. The release looked fine. The owner finds out at the counter.
4. **The approver sees nothing.** The release summary describes only added and removed slots
   (`packages/customization/src/render.ts:642-664`). A changed consent on an existing slot
   produces no sentence.

## 2. What exists (on `packet/X14-SIGN-4A1`)

| Piece | Where | What it does |
| --- | --- | --- |
| Slot schema | `packages/canonical-model/src/schemas.ts:3337-3378` | `type:'signature'`, `source.kind:'template'`, inline `consent{consentId,revision,locale,title,text}`, 1-4 signers, `completion.kind:'none'` |
| Consent text rule | `schemas.ts:3324-3336` | 20-4000 **code points** (`[...text].length`), NFC only, no `<` or `>` |
| Consent title rule | `schemas.ts:3351-3358` | 1-120, NFC, no `<` or `>`; **no message**, so a refusal reads as the generic zod text |
| Patch arm | `packages/customization/src/patch.ts:526-536` | `addDocumentField` split by `type`; signature arm strict |
| Apply | `packages/customization/src/apply/document.ts:109-142` | appends; a repeated `fieldId` is "This document declaration already exists." |
| Compile rules | `packages/compiler/src/documents.ts:465-534` | one signer at position 1 (`:475`); same namespace (`:482`); not on a line table (`:490`); an **active** template of its own type (`:504`); signer is a stored contact link (`:521`); one wording per `(consentId, revision)` **in a release, locale counted as wording** (`:522-530`); not referenced elsewhere (`:532`) |
| Sign link check | `documents.ts:547-...`, link template must be the **active revision** `documents.ts:32-56` | a sign link points at an existing slot whose template matches |
| Cross-release check | `upgrade-diagnostics.ts:129-165`, called from `candidate.ts:114-124` | same `(consentId, revision)` as the **parent** must keep `(locale,title,text)` |
| Approver summary | `render.ts:642-664` | "Adds the signature slot … with consent … revision N." / "Removes the signature slot …" |
| Customize targets | `targets.ts:350-352` (signature slots are not file targets), `:1097-1110` (slots offered to the link form) | |
| Link form | `packages/customization/src/customer-link.ts:65-104`, `customize-screen.ts:787-788` | *Ask the recipient to sign* → `purpose.kind:'sign'`, `position:1` |
| Drafter | `packages/customization/src/ai-draft-kinds.ts:151-158, 342-346`, `field-member-draft.ts:88-120` | `addDocumentField` drafts **files fields only** |
| Request signature terms | `0128_contract_signatures.sql:440` (`signature_staff_terms`), consent taken from the **active** slot `:519` | |
| Commit | `0128:521` (`signature_staff_commit`); consent bytes compared and stored `:566-572`; terms re-derived and compared `:695-697` | a changed consent between the page and the confirm refuses |
| Live invitation | `contact_live_grant` `0128:263-286`, release fence `:279-280` | **any** release activation ends every live invitation |
| Sign | `contact_sign` `0128:843`; consent from the **grant's** release vs stored bytes `:885-896` | |
| Record section | `packages/postgres-provider/src/document-attachments.ts:254-259`, `:273-275`; `apps/web/src/surface-runtime.ts:6444-6524`; buttons `:6409-6440` | section shown only if the **current** release has a slot on the type; labels from the current release |
| Contact page | `apps/api/src/contact-http.ts:72-73, 405` | shows title, text, "Consent revision N"; page `lang="en"` |

## 3. Patch kinds

Three members. One exists; two are new. Each new member has a strict arm in `patch.ts`, an
apply branch in `apply/document.ts` and a summary sentence in `render.ts`.

### 3.1 `addDocumentField{type:'signature'}` — exists; the form drafts it

No schema change. The form fills the 4a-1 subset: `source:{kind:'template'}`, one signer at
position 1, `party.kind:'contact'`, `order:'sequential'`, `completion:{kind:'none'}`.
Minted IDs, all in the record type's own namespace (required by `documents.ts:482`), with
`<t>` = the record type's local name:

- `fieldId` = `<ns>:field.custom_<t>_<slug(slot name)>` (same stem as files fields,
  `field-member-draft.ts:100`)
- `consentId` = `<ns>:consent.custom_<t>_<slug(slot name)>`
- `roleId` = `<ns>:signer.custom_<t>_<slug(signer label)>`
- `consent.revision` = the **next free revision** (§4.3), which is 1 on a fresh tenant

### 3.2 `amendSignatureConsent` — new

```json
{ "kind": "amendSignatureConsent",
  "schemaVersion": "northstar.signature-consent-amend/v1",
  "fieldId": "hilltop:field.custom_rental_agreement_customer_signature",
  "fromRevision": 2, "revision": 3, "locale": "en-CA",
  "title": "Rental agreement consent",
  "text": "By typing my name and pressing Sign I agree to the attached agreement, including the damage waiver ..." }
```

`title` and `text` use the slot's own schema rules (`ConsentTextSchema`, title rule). Apply
replaces `consent.{revision,locale,title,text}` on the slot. It keeps `consentId`, and it
refuses in this order (sentences in §4.4):

1. the slot is missing or not a signature slot;
2. the slot is retired;
3. `fromRevision` ≠ the slot's current revision (the form was opened before another change);
4. `revision` ≤ `fromRevision`;
5. `(locale,title,text)` equals the current consent (nothing to save).

### 3.3 `retireSignatureSlot` — new

```json
{ "kind": "retireSignatureSlot", "schemaVersion": "northstar.signature-slot-retire/v1",
  "fieldId": "…", "retireCustomerLinks": ["…"] }
```

Sets `lifecycle:'retired'` on the slot. The signature arm gains an optional
`lifecycle: z.literal('retired')`, and absent means active, so the bytes of existing
releases do not change (one-way door 3). The slot is **never removed** from the package (§4.1,
rule L4). `retireCustomerLinks` removes the sign links that ask for this slot, in the same way
`addDocumentTemplateRevision` does (`apply/document.ts:42-62`). It is required when such links
exist.

**Not offered:** reactivating a retired slot, renaming a slot, changing its template or
signer. Each of those is a new slot. The "Change consent wording" form changes the wording
only.

## 4. Consent revision rules

### 4.1 Lineage rules (candidate check, beside `consentRevisionChange`)

The cross-release check compares with the **immediate parent** only. That check is enough if
every step keeps four invariants, because then they hold along the whole lineage by
induction:

- **L1 (exists):** the same `(consentId, revision)` keeps the same `(locale,title,text)`.
- **L2 (new):** a slot's `consentId` never changes.
- **L3 (new):** a slot's `consent.revision` never goes down.
- **L4 (new):** every signature `fieldId` in the parent is still in the next release, active
  or retired.

Plus one rule inside a release (compiler, `documents.ts`):

- **L5 (new):** a `consentId` belongs to one slot only.

**Why this is enough.** L4 and L5 tie each `consentId` to one slot for the life of the
lineage. L3 means that slot's revisions only rise. So a number that has been left behind can
never come back, and only the current number can repeat — which is exactly what L1 checks
against the parent. The immediate-parent check therefore sees every possible collision
within the lineage. Collisions from **outside** the lineage — a pre-tenant re-baseline
(ADR-0066) that keeps a database with stored consent rows — are covered by §4.3.

### 4.2 Two locales

Today a release cannot carry two wordings under one `(consentId, revision)`, and the locale
counts as wording (`documents.ts:522-530`). The design keeps that.

- **One consent, one language, per slot.** An English and a French agreement are **two
  slots** ("Customer signature", "Signature du client"). Each has its own `consentId`, and
  each has its own sign link that staff choose between. Translations under one `consentId`
  wait for the standalone `declareConsentText` member in 4b (`X14-CONTRACT-SIGNING.md` §1a).
- **An amend may change the locale**, for example to fix `en-US` to `en-CA`. It still moves to
  a new revision, so L1 to L3 hold and the database key `(consent_id,revision,locale)` stays
  fresh.
- The contact page marks the consent section with `lang="<locale>"` (it is
  `lang="en"` for the whole page today, `contact-http.ts:405`), so screen readers read French
  consent as French.

### 4.3 The next free revision

The form and the drafter never ask for a number. The Customize server computes
**next = max(current slot revision, highest stored revision for this `consentId` in this
tenant and environment) + 1**. On add, the current revision counts as 0. It reads the stored
maximum with a new read function, `platform.consent_revision_floor(t, e, consent_id)` (§7).
Gaps are allowed: a receipt can say "revision 5" after "revision 2".

If the stored maximum cannot be read, the form refuses rather than guessing (sentence C10).
The compiler cannot see the database. If a stored collision gets through anyway (a
hand-written patch), the last line of defence is the database unique key, and Request
signature then refuses with sentence C12 instead of the generic refusal.

### 4.4 Refusals — exact sentences

Each is one sentence. Where a slot is named, it is named by its label, never its ID.

| # | Where | Cause | Sentence |
| --- | --- | --- | --- |
| C1 | candidate (L1, replaces `upgrade-diagnostics.ts:162`) | published revision reworded | `Consent revision 2 of “Rental agreement consent” is already published; change the wording with Change consent wording, which saves it as revision 3.` |
| C2 | candidate (L2) | `consentId` changed | `The signature slot “Customer signature” keeps its consent; add a new signature slot for a different consent.` |
| C3 | candidate (L3) | revision went down | `Consent revision 1 is lower than the published revision 2 of “Rental agreement consent”; save the change as revision 3.` |
| C4 | candidate (L4) | slot removed | `The signature slot “Customer signature” cannot be deleted because signatures may refer to it; retire it instead.` |
| C5 | compiler (L5) | shared `consentId` | `Each signature slot has its own consent; “Rental agreement consent” is already used by the signature slot “Customer signature”.` |
| C6 | apply (§3.2 step 3) | stale form | `The consent of “Customer signature” changed while this form was open (it is now revision 3); open Change consent wording again.` |
| C7 | apply (§3.2 step 5) | unchanged | `The consent wording is unchanged, so there is nothing to save.` |
| C8 | apply (§3.2 step 2) | retired | `The signature slot “Customer signature” is retired, so its consent cannot change.` |
| C9 | compiler | sign link on a retired slot | `The customer link “Send for signature” asks for the retired signature slot “Customer signature”; retire the link in the same change.` |
| C10 | form | stored maximum unreadable | `The next consent revision could not be checked, so nothing was drafted; try again.` |
| C11 | apply (add) | name taken, also by a retired slot | `A signature slot named “Customer signature” already exists on Rental agreement, retired or active; choose another name.` |
| C12 | Request signature (§7) | stored collision | `Consent revision 3 of “Rental agreement consent” was stored earlier with different words, so no signature can be requested under it; in Customize, use Change consent wording to save it as a new revision.` |
| C13 | Request signature confirm | consent changed while the page was open (`0128:695-697`) | `The consent changed while this page was open; open Request signature again.` |
| C14 | retire template | a slot signs it (`documents.ts:504`) | `The signature slot “Customer signature” signs this template; retire the slot in the same change.` |
| — | title rule | `<`, `>` or not NFC (`schemas.ts:3351-3358` gains the message) | `The consent title is plain text without < or >.` |

The text rules keep their existing messages (`schemas.ts:3328-3335`). The within-release
message at `documents.ts:529` stays: inside one release, revision + 1 is correct.

## 5. The Customize forms

All three live in **Customize → Documents and reports → Ask a customer to sign**, beside *A
new files field*. They are plain HTML forms with the same posture as
`customize-screen.ts:1024`, and each drafts a change that a person publishes.

### 5.1 New signature slot

Offered when `targets` lists a **signature target**: an active record type, not a line table,
that has at least one active non-statement template and at least one stored contact link
(the same predicates as `documents.ts:490-521`). The new `targets.signatureTargets` entry is
`{entityId, label, templates:[{templateId,label}], signers:[{relationId,label}], locales,
defaultLocale}`. If there are none, the panel says: *Signing needs a record type with a
document template and a link to a contact. Add a document template first.*

| Label | Control | Default |
| --- | --- | --- |
| On | record type | first listed |
| Document to sign | template of that type | the only one, if one |
| Who signs | contact link of that type | the only one, if one |
| Slot name | text, max 80 | "Customer signature" |
| Signer is shown as | text, max 80 | "Customer" |
| Signs as | text, max 80 | "Authorized representative" |
| Consent title | text, max 120 | "<template label> consent" |
| Consent text | textarea | empty; live counter "N of 4000 characters, at least 20", counted with `[...text].length` |
| Language | select | the company's locale |

- A line under the form says: *This will be consent revision N. Words saved under a revision
  never change; to change them later, use Change consent wording.*
- The server normalizes title and text to NFC before drafting (decision; NFC looks identical,
  and the schema refuses anything else). It then validates with the same schema and shows the
  schema's sentence on failure. The counter counts the NFC text.
- Button: **Draft signature slot**. The draft is one `addDocumentField{type:'signature'}`.
- After publish, the existing link form lists the slot under *Ask the recipient to sign*.
  The slot and its link are **two publishes**; a combined change set would need the link
  target catalogue to see an unpublished slot, so that waits (decision).

### 5.2 Change consent wording

Each active slot shows: *Customer signature on Rental agreement — “Rental agreement consent”,
revision 2, en-CA.* There is a **Change consent wording** link. The form is pre-filled with the
current title, text and language, and carries hidden `fromRevision`. It shows *Saved as revision
N* (§4.3) and *Invitations already sent stop working when this is published; signatures already
given keep the words they were signed under.* The button is **Draft consent change**, and it
drafts one `amendSignatureConsent`.

### 5.3 Retire signature slot

A **Retire** link sits beside the slot. The confirm page lists the sign links that will be
retired with it and says *Signatures already given stay on each record and can still be
downloaded and voided. No new signature can be requested for this slot.* It drafts one
`retireSignatureSlot` with `retireCustomerLinks` filled in.

### 5.4 Approver sentences (`render.ts`)

- Add: unchanged ("Adds the signature slot … revision N."), with **the full consent text**
  added below it as a quoted block, because the approver approves words.
- Amend: `Changes the consent of the signature slot “Customer signature” on Rental agreement from revision 2 to revision 3. Invitations already sent stop working; signatures already given keep revision 2.` It is followed by both texts, old and new.
- Retire: `Retires the signature slot “Customer signature” on Rental agreement and the customer link “Send for signature”. Signatures already given stay on each record.`
- The current "Removes the signature slot …" line (`render.ts:660-664`) can no longer happen
  for a signature slot (L4). It stays for files fields.

### 5.5 The drafter

New selection kinds, each expanded by a pure member builder next to
`documentFieldMembers` (`field-member-draft.ts:88`):

- `addSignatureSlot {entity, template?, signer?, label?, signerLabel?, capacityLabel?,
  consentTitle?, consentText, locale?}`. The optional fields default as in §5.1, and an
  ambiguous template or signer link is refused rather than guessed.
- `amendSignatureConsent {slot (ID or label), consentTitle?, consentText, locale?}`, with
  `fromRevision` taken from the base.
- Both read `next revision` from the targets catalogue (§4.3). **The model never chooses a
  number.**
- Guidance (one sentence each): *A signature slot on a record type listed under signature
  targets: the customer signs one generated document by typing their name and confirming with
  a passkey. consentText is the plain-text agreement the signer accepts; write it for the
  business, at least 20 characters.* / *Change the consent wording of a listed signature slot;
  the platform picks the next revision.*
- The assistant drafts only. A person publishes, and the approver sees the full text
  (§5.4). The assistant never requests, signs or voids (unchanged, `X14-CONTRACT-SIGNING.md`
  §7). Eval cases must include unfamiliar labels: rental "Hire docket", handyman "Change
  order", logistics "Bill of lading".

## 6. On the record and in Request signature

- **Signatures section, always present for a slot.** Today the section is shown only if the
  current release has a slot on the type (`document-attachments.ts:254-259`), and it lists
  only obligations. New behaviour:
  - It is shown when the type has any signature slot, **active or retired**.
  - Each active slot with no obligation yet gets a line: *Customer signature — not requested
    yet. Consent “Rental agreement consent”, revision 2.*
  - If no customer link asks for the slot, staff with Customize access also see: *No customer
    link asks for this signature yet. In Customize, add a customer link and choose “Ask the
    recipient to sign”.*
- **Consent on each line.** "Awaiting signature" and "Signed …" lines gain *under consent
  revision N*. The API reads N from the receipt it already checks. For the open line, it
  compares the obligation's `consent_digest` with the digest of the active slot's consent,
  using the same `canonicalize`. If they differ, the line reads: *The invitation ended when the
  consent changed to revision 3. Request the signature again.* If the line read lacks
  `consent_digest`, S2 adds it to the read function; check this at S2.
- **Request signature** buttons stay the link's buttons (`surface-runtime.ts:6409-6420`). The
  staff confirmation page adds one line: *The customer will be asked to accept “Rental
  agreement consent”, revision 3 (en-CA).*
- **Retired slot.** Its lines stay, with download and void unchanged. The heading says
  *Customer signature (retired)*. No Request signature button appears, because the slot has no
  sign link (C9). The label comes from the slot itself, which is still in the release (L4), so
  `labels.get(...) ?? null` at `document-attachments.ts:273-275` no longer goes null.

## 7. Edge cases

1. **Amend while a signature request is live.** Publishing any release ends every live
   invitation through the release fence (`0128:279-280`). This is existing behaviour, not
   special to signing. The obligation stays `open`, pointing at the revision 2 digest. The
   contact's link shows the existing ended-link page. Staff see the line from §6 and press
   Request signature again. Terms take the **active** slot's consent (`0128:519`), the commit
   stores revision 3 bytes (`:569-572`), and the pointer moves (+1). A contact who loaded the
   page before the activation and presses Sign afterwards is refused, because the grant is no
   longer live (`:879-884`).
2. **Amend while staff are on the confirmation page.** The commit re-derives terms under the
   release lock and refuses changed terms (`0128:695-697`). Today that is the generic refusal;
   S3 maps it to C13.
3. **Amend after a signature.** The completed obligation keeps revision 2. Its receipt carries
   the revision 2 consent bytes (`0128:427`) and still verifies. A new request needs a void
   first (`0128:503`) and then uses revision 3.
4. **Two locales.** These are two slots (§4.2). Both lines show on the record. Signing one
   leaves the other *not requested yet*, which is honest, because completion is `none` in 4a.
   The 4b completion guard will need an "either of" predicate; that is filed there, not here.
5. **Removing a slot.** It can only be retired (§3.3). Deleting it is refused (C4). The name
   stays taken (C11). Its consent rows stay stored forever (`0128:53`, immutable trigger).
6. **Template revision change.** The slot binds `templateId`, not a revision, so it survives a
   new template revision. Sign links bind the **revision** and must be on the active one
   (`documents.ts:32-56`). The template revision form already offers to retire them
   (`apply/document.ts:42-62`). The owner then adds the sign link again on the new revision
   with the existing link form, so the slot itself does not change. Signed records whose PDF
   is regenerated show *record changed since* (unchanged, O7). **Retiring the template** while
   a slot signs it is refused at compile (`documents.ts:504`); the sentence becomes C14, and
   the retire-template form gains *Also retire the signature slots that sign this template.*
7. **Re-baseline (pre-tenant).** A new lineage can start from 1 against a database that already
   stores revision 1 under that `consentId`. §4.3 makes the form propose the stored maximum + 1.
   A hand-written patch that ignores it meets C12 at Request signature.
8. **Concurrent Customize drafts.** Two drafts both amend from revision 2. The first publish
   wins. The second is refused by C6 at apply on rebase, or at the latest by C1 at candidate.

## 8. Migrations

**One forward migration, in slice 3 only** (number allocated at merge). Slices 1, 2 and 4
have none.

- `platform.consent_revision_floor(t uuid, e uuid, consent text) RETURNS integer`: the maximum
  `revision` in `consent_text_revisions` for the tenant, environment and `consent_id`, across
  locales; 0 when there is none. It is `STABLE`, `SECURITY DEFINER`, with `search_path` pinned,
  like the 0128 readers. EXECUTE is granted only to the login that serves Customize drafting
  (verify the name at slice 3). It is never granted to the contact login.
- `platform.signature_staff_terms` (`0128:440`) returns
  `{"refusal":"consent-revision-taken","revision":N,"title":…}` when a row with the slot's
  `(consentId, revision, locale)` exists with different bytes, instead of NULL. The API maps it
  to C12. This is a function body only, with no table, column or constraint change.
- If X14-SIGN-4A1 has **not** merged when slice 3 builds, these are edits inside its unmerged
  0128 (pre-tenant, ADR-0066). After it merges, they go in a new migration. Either way this is
  `db/migrations/**` plus a GRANT, so it is **Critical** (AGENTS.md §4) and counts toward the
  next read.

## 9. One-way doors — recommendations (owner accepts recommendations)

1. **Consent revisions only rise, and a signature slot is never deleted (L2-L4).** Once a
   tenant exists, this survives forever. *Recommend accept*: it is what makes the
   immediate-parent check sound without scanning history, and "no hard-delete paths" already
   rules out deletion.
2. **One consent per slot; a language is a slot (L5, §4.2).** *Recommend accept*. 4b's
   standalone `declareConsentText` can add shared, translated consents as a new member without
   reinterpreting inline ones.
3. **Optional `lifecycle:'retired'` on the v6 signature arm.** This is an addition to the
   canonical language: absent means active, existing bytes are unchanged, and there is no
   language version bump. *Recommend accept*. The alternative, a separate retired-slots list,
   would split one declaration across two places.
4. **Revision numbers may skip (§4.3).** A receipt can show revision 5 after revision 2.
   *Recommend accept*. Reusing a number is the harm; a gap is harmless.
5. **The server stores the NFC form of what the owner typed.** Frozen bytes are the NFC bytes.
   *Recommend accept*: they look identical, and the schema already refuses non-NFC text.

## 10. Test plan

Silent-harm controls: each mutation must turn a named test red with the quoted reason, and
restoring the code must turn it green again. Ordinary tests follow the table.

| Id | Claim (silent harm) | Test | Mutation → red reason |
| --- | --- | --- | --- |
| `sign-slot-consent-rises` | a left-behind revision can return with new words (a release passed that should be refused) | unit, candidate: parent rev 3, next rev 2 with new words ⇒ C3 | drop L3 ⇒ "a lower consent revision was published" |
| `sign-slot-never-deleted` | delete then re-add at rev 1 slips past the parent check | unit, candidate: parent has slot, next lacks it ⇒ C4; then re-add ⇒ refused | drop L4 ⇒ "a signature slot was deleted from the release" |
| `sign-slot-consent-owner` | one consentId under two slots lets one slot's revisions reuse another's | unit, compiler ⇒ C5 | drop L5 ⇒ "two slots shared a consent" |
| `sign-slot-consent-id-fixed` | consentId swap on a slot | unit, candidate ⇒ C2 | drop L2 ⇒ "a slot's consent ID changed" |
| `sign-slot-amend-stale` | an amend overwrites a newer consent | unit, apply: fromRevision 2 against slot rev 3 ⇒ C6 | drop step 3 ⇒ "an amend overwrote a newer consent" |
| `sign-slot-amend-summary` | an approver publishes changed words without seeing them (wider effect than approved) | unit, render: amend ⇒ the sentence and both texts | skip the amend branch ⇒ "a consent change published without a sentence" |
| `sign-slot-retired-history` | retiring a slot hides signed receipts and their void | PG + unit: retire after a signed outcome; section lists it with download and void | keep the active-only filter at `document-attachments.ts:256` ⇒ "a retired slot hid its signed receipts" |
| `sign-slot-retired-no-link` | a request is still possible on a retired slot | unit, compiler ⇒ C9 | drop the check ⇒ "a customer link still asks for a retired signature slot" |
| `sign-slot-floor` | the form proposes a stored revision after a re-baseline | PG: rows stored for rev 1-4, package rev 1 ⇒ form proposes 5 | ignore the floor ⇒ "the form proposed a stored revision" |
| `sign-slot-floor-grant` | a wider grant | PG catalog: EXECUTE on the floor function for the Customize login only | add the contact login ⇒ "the contact login may read consent revisions" |
| `sign-slot-rerequest-new-consent` | after an amend, a re-request signs the old words | PG: sign link live at rev 2, publish rev 3, old link refused, Request signature again, sign ⇒ receipt consent revision 3 and text | take terms consent from the obligation instead of the slot (`0128:519`) ⇒ "a new request signed the old consent" |

Ordinary tests (failures announce themselves):

- The form counter and admission agree on 20 and 4000 code points with astral characters.
- NFC normalization happens before validation.
- Every sentence C1-C14 is asserted verbatim at its layer.
- The drafter expansion produces a schema-valid member and refuses an ambiguous signer link.
- Drafter eval: five businesses, held-out labels.
- The Playwright browser walkthrough (S2) runs New slot → publish → add sign link → Request
  signature → sign → Change consent wording → publish → line says the invitation ended →
  request again → sign → the receipts say revision 1 and then revision 2.
- `RENTAL-CUSTOMIZE-GAPS` test rows S28/S29 flip to *yes* (`test/unit/rental-customize-discovery.test.ts` on `main`).

## 11. Slices

Depends on X14-SIGN-4A1 merged. That merge carries X14-S3; the merge after X14-S2 has its own
care list in `-confirm.md` §4. These slices touch `compiler/src/documents.ts` and
`customization/*`, not `builder.ts` or the posting kernel, so they run in parallel with
anything outside X14.

1. **S1 — Rules and members.** L2-L5 and C1-C5; `amendSignatureConsent` and
   `retireSignatureSlot` (patch, apply, render), the optional `lifecycle` key, the title
   message, C9 and C14. Controls: rises, never-deleted, consent-owner, id-fixed, amend-stale,
   amend-summary, retired-no-link. *Test it yourself:* paste the amend patch from §3.2 in
   Customize → JSON; publishing shows the amend sentence; reverting to revision 2 is refused
   with C3.
2. **S2 — Forms and the record.** §5.1-5.3, `targets.signatureTargets`, the §6 record lines,
   the confirmation line and the contact page `lang`; the browser walkthrough. Control:
   retired-history. S28/S29 flip. *Test it yourself:* on the rental fixture, add *Customer
   signature*, publish, add the sign link, request, sign with the dev passkey, change the
   wording, request again, and download both receipts.
3. **S3 — Stored revisions (Critical).** §8 migration, C10, C12, C13. Controls: floor,
   floor-grant, rerequest-new-consent. *Test it yourself:* re-baseline the dev tenant without
   wiping the database; the add form says revision 2, not revision 1.
4. **S4 — Drafter.** §5.5 kinds, guidance and eval. *Test it yourself:* ask the assistant
   "customers should sign the hire docket" on the rental fixture; the draft is a signature slot
   with consent text, and publishing it is a person's action.

S1 → S2 → S3 run in order (S2's form needs S3's floor only for C10; until S3 it uses the
package revision + 1 and says so in one line). S4 can run beside S2 or S3 after S1.
