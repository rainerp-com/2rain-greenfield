# SIGN-SLOT-CUSTOMIZE · Set up contract e-signing through Customize (X14-SIGN-4A1 D2)

**Design only, no product code, no migration written.** Drafted 2026-12-06 on
`packet/SIGN-SLOT-CUSTOMIZE-DESIGN`, cut from `origin/packet/X14-SIGN-4A1` at `4ad08b8e4`
(confirming review MERGE). Every `file:line` below is on that tip unless it says `main`.
Closes on paper: review D2 (`docs/execution/reviews/X14-SIGN-4A1-review.md`), the two items in
`-confirm.md` §5, and `RENTAL-CUSTOMIZE-GAPS.md` rows S28 and S29 on `main`
(`docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md:55-56`).

**Amended 2026-12-06** to answer the design read
(`docs/execution/reviews/SIGN-SLOT-CUSTOMIZE-design-read.md`, BUILD WITH AMENDMENTS, items
1-11). Each item is marked inline as **[A*n*]**; the packet record has the item-by-item table.
Where the read offered options, the note takes the recommended or safest one, marked
*orchestrator ruling (owner accepts recommendations)*. Items 1-7 (production harm) are all in
this note before slice S1 starts.

**Amended again 2026-12-06** to fold in the design confirm
(`docs/execution/reviews/SIGN-SLOT-CUSTOMIZE-design-confirm.md`, BUILD WITH AMENDMENTS, items
1-11), marked inline as **[K*n*]**. K4, K8 and K9 are S1 wording; K1, K2, K5, K6, K7, K10 and K11
gate S2 (§8, §4.3, §4.4, §11); K3 gates S3 (§6). Written by the S1 builder before any S1 code.

Owner rulings this note works inside: a **building block** (any record type that has a
document template and a stored contact link, not rental-only); **real e-signing is required**
for the rental walkthrough; **a person confirms** (the AI drafter may propose a slot and a
consent change, a person publishes); **plain sentences**; **never trust a caller-supplied
tenant** (every new SQL reader derives tenant and environment from the session, [A6]).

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
3. **The silent trap.** No patch member can remove a slot or lower a revision today (apply only
   appends, `apply/document.ts:137-140`; the only retire kind is `patch.ts:520`). But **Roll
   back** can (`packages/postgres-provider/src/customization-service.ts:2504-2555` swaps to the
   predecessor with no candidate compile), and so can a pre-tenant re-baseline or a base
   change. Then a revision number can return with new words, and publishing accepts it. The
   database stores consent bytes once per `(consent_id, revision, locale)`
   (`db/migrations/0130_contract_signatures.sql:42-53`, `ON CONFLICT DO NOTHING` at
   `:569-572`). Every later Request signature under that number is then refused, with the
   generic refusal. The release looked fine. The owner finds out at the counter. [A1]
4. **The approver sees nothing.** The release summary describes only added and removed slots
   (`packages/customization/src/render.ts:642-664`). A changed consent on an existing slot
   produces no sentence.

## 2. What exists (on `packet/X14-SIGN-4A1`)

| Piece | Where | What it does |
| --- | --- | --- |
| Slot schema | `packages/canonical-model/src/schemas.ts:3337-3378` | `type:'signature'`, `source.kind:'template'`, inline `consent{consentId,revision,locale,title,text}`, 1-4 signers, `completion.kind:'none'`; signer is contact-only (`:3369-3372`) |
| Consent text rule | `schemas.ts:3324-3336` | 20-4000 **code points** (`[...text].length`), NFC only, no `<` or `>` |
| Consent title rule | `schemas.ts:3351-3358` | 1-120, NFC, no `<` or `>`; **no message**, so a refusal reads as the generic zod text |
| Revision bound | `schemas.ts:3348` | `revision` 1 to 1,000,000 |
| Patch arm | `packages/customization/src/patch.ts:526-536` | `addDocumentField` split by `type`; signature arm strict; `changeSet` admits both slot and link members (`:644-650`) |
| Apply | `packages/customization/src/apply/document.ts:109-142` | appends; a repeated `fieldId` is "This document declaration already exists." |
| Compile rules | `packages/compiler/src/documents.ts:465-534` | one signer at position 1 (`:475`); same namespace (`:482`); not on a line table (`:490`); an **active** record type and template of its own type (`:497-504`); signer is an active stored contact link and contact type (`:508-521`); one wording per `(consentId, revision)` **in a release, locale counted as wording** (`:522-530`); not referenced elsewhere (`:532`) |
| Sign link check | `documents.ts:547-...`, link template must be the **active revision** `documents.ts:32-56`; header query company-scoped `:59` | a sign link points at an existing slot whose template matches |
| Customer-link targets | `targets.ts:463-476` | the conditions a template must meet to be offered to the link form |
| Cross-release check | `upgrade-diagnostics.ts:129-165`, called from `candidate.ts:114-124`; only caller `sandbox-worker.ts:74` | same `(consentId, revision)` as the **parent** must keep `(locale,title,text)` |
| Roll back | `customization-service.ts:2504-2555`; only guard `assertOpenItemRolesKept` `:2534`; drafts then chain from the restored release (`customization-lineage.ts:27-29`) | swaps to the predecessor, **no candidate compile** |
| Lineage replay | `customization-service.ts:2786-2870` | re-runs candidate and apply rules on every recorded step |
| Upgrade admission | `upgrade-diagnostics.ts:4-44` (`UPGRADE_PATCH_KINDS`), `:100-121` | a chain member of an unlisted kind blocks every first-party upgrade |
| Drafter coverage | `ai-draft-kinds.ts:41, :392 (DRAFTER_EXCEPTIONS), :724-732` | fails closed on a patch kind neither drafted nor excepted |
| Approver summary | `render.ts:642-664` | "Adds the signature slot … with consent … revision N." / "Removes the signature slot …" |
| Customize targets | `targets.ts:350-352` (signature slots are not file targets), `:1097-1110` (slots offered to the link form, **no lifecycle filter**) | |
| Link form | `packages/customization/src/customer-link.ts:65-104`, `customize-screen.ts:787-788` | *Ask the recipient to sign* → `purpose.kind:'sign'`, `position:1` |
| Drafter | `ai-draft-kinds.ts:151-158, 342-346`, `field-member-draft.ts:88-120` | `addDocumentField` drafts **files fields only** |
| Request signature terms | `0128:440` (`signature_staff_terms`), staff session proven first `:447-451`, slot read by `platform.signature_slot` `:212-215` (**ignores lifecycle**), consent taken from the **active** slot `:519`; storage predicates (legal entity, own table) `:245-246`, `:322-323` | |
| Commit | `0128:521` (`signature_staff_commit`); terms re-derived and compared `:528-531`; consent bytes stored `:566-572`. Before it the API compares the reviewed digest (`apps/api/src/contact-identity.ts:238-239`) | **any** changed term refuses: recipient, version, release, fence, pointer, record label, session, consent [A7] |
| Live invitation | `contact_live_grant` `0128:263-286`, release fence `:279-280`; obligation keeps `release_id`, `fence` `:64`; Replace needs a live predecessor `:672` | **any** release activation ends every live invitation |
| Sign | `contact_sign` `0128:843`; consent from the **grant's** release vs stored bytes `:885-896` | |
| Record lines | `platform.signature_record_lines` `0128:968-989` | returns status, pointer, outcomes; **no** consent digest, revision, release or fence |
| Record section | `packages/postgres-provider/src/document-attachments.ts:254-259`, `:273-275`; `apps/web/src/surface-runtime.ts:6444-6524` ("Awaiting signature - vN" from status alone `:6457-6458`); buttons `:6409-6440` | section shown only if the **current** release has a slot on the type; labels from the current release |
| Contact page | `apps/api/src/contact-http.ts:72-73, 405` | shows slot label, title, text, "Consent revision N"; page `lang="en"` |
| Template locale | `packages/canonical-model/src/document-template-schema.ts:44` | `format.locale` ∈ `en-CA`, `en-US`, `fr-CA`. There is no tenant or company locale. |

## 3. Patch kinds

Three members. One exists; two are new. Each new member has a strict arm in `patch.ts`, an
apply branch in `apply/document.ts`, a summary sentence in `render.ts`, an entry in
`UPGRADE_PATCH_KINDS` (`upgrade-diagnostics.ts:4-44`) and, until S4 drafts them, a dated
`DRAFTER_EXCEPTIONS` entry (`ai-draft-kinds.ts:392`) that S4 deletes. [A8]

### 3.1 `addDocumentField{type:'signature'}` — exists; the form drafts it

No schema change. The form fills the 4a-1 subset: `source:{kind:'template'}`, one signer at
position 1, `party.kind:'contact'`, `order:'sequential'`, `completion:{kind:'none'}`.
Minted IDs, all in the record type's own namespace (required by `documents.ts:482`), with
`<t>` = the record type's local name:

- `fieldId` = `<ns>:field.custom_<t>_<slug(slot name)>` (same stem as files fields,
  `field-member-draft.ts:100`). If a **retired** slot already holds that stem, the server adds
  `_2`, `_3`, … to the stem (fieldId, consentId and roleId alike). [A10] An **active** slot
  never shares a stem with the new one, because C11 compares the slug of the name, not the
  name: "Customer signature" and "Customer-signature" are the same name for C11 (`slug()` at
  `apply/shared.ts:100-107` treats any non-alphanumeric run as one separator), so the owner
  gets C11, never "This document declaration already exists." [K8]
- `consentId` = `<ns>:consent.custom_<t>_<slug(slot name)>[_n]`
- `roleId` = `<ns>:signer.custom_<t>_<slug(signer label)>[_n]`
- `consent.revision` = the **next free revision** (§4.3), which is 1 on a fresh tenant

The form drafts the slot **and its sign link in one `changeSet`** (`patch.ts:644-650` admits
both). The server mints the `fieldId`, so the link member names it directly and the link
catalogue never has to list an unpublished slot. [A3]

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
refuses in this order (each step has its sentence in §4.4) [A9]:

1. the slot is missing or not a signature slot (C18);
2. the slot is retired (C8);
3. `fromRevision` ≠ the slot's current revision (C6, the form was opened before another change);
4. `revision` ≤ `fromRevision` (C19);
5. `revision` − `fromRevision` > 1,000 (C17, a hand-written jump that would freeze the slot near
   the schema maximum; the server's own proposal never needs more, §4.3) [A10];
6. `(locale,title,text)` equals the current consent (C7, nothing to save) — except a step-up
   continuation, where the member applied just before **in the same change set** amended the
   same slot to the same words at this `fromRevision` (§4.3, K11; S1 decision while folding
   K11). Apply replays the whole chain, so an amend in an earlier release is never a
   continuation (S1 fix round 1, F2).

**Upgrade replay** (`upgrade-replay.ts:59`, `documentFields` keyed by `fieldId`): an amend is an
edit of an existing declaration. A tenant slot lives in the tenant namespace, so no first-party
base carries it and replay re-applies the amend onto the tenant's own slot unchanged. If a
future first-party base ships a signature slot that a tenant amended, replay applies the base
first and then the amend; step 3 refuses when the base moved the revision, and the upgrade
diagnostic names the edit. S1 adds one replay test for each case. [A8]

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

**Files fields are not given the key in this vertical** (*orchestrator ruling*). `targets.ts:352`
already tolerates a `lifecycle` value on any document field, but there is no member that retires
a files field, so a key on the files arm would be canonical surface with no writer. The schema
defines the literal once (`DocumentFieldLifecycleSchema`) so a later files-retire member reuses
it without a second spelling. [A11]

**Retiring the template with its slots** [A8]: the retire-template form drafts one `changeSet`
of `retireSignatureSlot` (for each active slot that signs the template, with its links) followed
by `retireDocumentTemplate`. No new key on `retireDocumentTemplate` (`patch.ts:519-525`).

**Not offered:** reactivating a retired slot, renaming a slot, changing its template or
signer. The one way a retired slot becomes active again is **Roll back of the release that
retired it** [K4]: L2-L4 do not look at lifecycle, so the guard lets it through, and the slot
returns with the same consent and the same revision and its sign links come back. That is
harmless (no number moves, no words change) and is the owner undoing their own retire. Each of those is a new slot; because only **active** slots hold a name (C11, [A10]), the
new slot may reuse the old name. The "Change consent wording" form changes the wording only.

### 3.4 Compile rules for a retired slot [A4]

A retired slot is history, kept so its receipts keep a label and its consent number cannot come
back. It is **exempt** from the rules that only matter for new requests:
`documents.ts:497-504` (active record type and template), `:508-521` (active signer link and
contact type) and `:532` (not referenced elsewhere). It still obeys `:475`, `:482`, `:490`,
`:522-530`, L2-L5 and C9.

The other direction is a new refusal: retiring a record type, a template or a signer link while
an **active** slot depends on it is refused (C14, C15, C16). The read fences:

- `targets.ts:1097-1110` filters out retired slots, so the link form never offers one (S1).
- `platform.signature_staff_terms` refuses a retired slot in SQL (S2 migration), so
  `sign-slot-retired-no-link` no longer rests on the compiler alone.

## 4. Consent revision rules

### 4.1 Lineage rules (candidate check beside `consentRevisionChange`, and the Roll back guard)

The cross-release check compares with the **immediate parent** only. That check is enough if
**every edge the live pointer can take** keeps four invariants, because then they hold along
the whole lineage by induction:

- **L1 (exists):** the same `(consentId, revision)` keeps the same `(locale,title,text)`.
- **L2 (new):** a slot's `consentId` never changes.
- **L3 (new):** a slot's `consent.revision` never goes down.
- **L4 (new):** every signature `fieldId` in the parent is still in the next release, active
  or retired.

Plus one rule inside a release (compiler, `documents.ts`):

- **L5 (new):** a `consentId` belongs to one slot only.

**The edges** [K4]. The live pointer can take **five** edges. Three are guarded and run the same
pure function `signatureLineageRefusal(from, to)`; two are unguarded on purpose:

1. *Publish* — `compileCustomizationCandidate` (`candidate.ts:114`), parent → candidate; and
   again at activation, live release → candidate, beside the existing
   `assertOpenItemRolesKept` at `customization-service.ts:2399` (S1 decision: a candidate is
   compiled against its parent at draft time; the activation check costs one call and keeps
   the edge guarded even if the live release is not that parent).
2. *Roll back* [A1] — a new guard beside `assertOpenItemRolesKept`
   (`customization-service.ts:2534`), live release → predecessor. *Orchestrator ruling (owner
   accepts recommendations): option (a), the guard*, because it keeps the induction true instead
   of making a broken lineage harmless after the fact. A rollback that would remove a signature
   slot or lower a consent revision is refused with R1 or R2 (§4.4); the owner retires the slot
   or uses Change consent wording instead, which are ordinary forward publishes.
   **Plus option (b)'s record half as a second fence**: the Signatures section is shown whenever
   the record has obligations (§6), so a lineage broken some other way (re-baseline, base change)
   still shows signed receipts with download and void.
3. *Recover after a failed activation* (`recover('revert')`, `customization-service.ts:1017-1066`,
   reached from Customize at `customize-screen.ts:584-590`) — **unguarded on purpose**. A failed
   activation must stay recoverable, or a tenant is stuck on a broken release. The kernel commits
   the swap before it verifies (`:2637-2641`) and `signature_staff_terms` reads the pointer
   directly (`0128:490`), so a signature can be requested under the unverified release before
   the revert; that collision is covered by the stored floor (§4.3: the next proposal is the
   stored maximum + 1), C12 at Request signature, and the obligations-driven section (§6).
4. *Boot-time rollback* (`NORTH_STAR_ROLLBACK_RELEASE_ROOT`, `apps/api/src/main.ts:74`,
   `composition-root.ts:501-505`, `composed-application-runtime.ts:809`) — an operator edge,
   **unguarded on purpose** for the same reason, covered by the same three fences.
5. *Staff decision* (S1 fix round 1, F1) — the verifier (`apps/api/src/staff-decisions.ts`,
   entry `staff-main.ts`) records approvals from a passkey decision and activates them through
   the kernel, not through `CustomizationService.activate`. It runs the same
   `assertActivationLineageKept` (open-item roles and the lineage rules, live release →
   target) when it records each approval and again before `kernel.activate`; the kernel's
   compare-and-swap keeps the live release the one checked. Customize `approve` already refuses a
   draft whose parent is not live (`CUSTOMIZE_DRAFT_STALE`) and a staff decision only picks a
   preparation at the live fence, but other preparation writers exist, so the edge is guarded
   rather than argued (control `sign-slot-staff-activation`).

S1 pins edges 1, 2 and 5 with the guard (control `sign-slot-rollback`, guard half) and pins edge 3
as not refused (a revert after a failed amend activation succeeds). The revert's fence half
(the next proposal is 4 and the receipt is still listed) needs S2's floor and S3's section and is
written into `sign-slot-rollback` for those slices.

**Why this is enough.** L4 and L5 tie each `consentId` to one slot for the life of the
lineage. L3 means that slot's revisions only rise. So a number that has been left behind can
never come back, and only the current number can repeat — which is exactly what L1 checks
against the parent. Because Roll back and the staff decision run the same check, the three
guarded edges keep the induction. The two unguarded edges (revert, boot rollback) and collisions from **outside** the
lineage — a pre-tenant re-baseline (ADR-0066) that keeps a database with stored consent rows —
are covered by §4.3, C12 and §6. [K4]

**Reproducing an existing chain** (`customization-service.ts:2786-2870`) re-runs the new rules on
every recorded step. A chain recorded before S1 with two same-named active slots becomes
`CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE`. (Rollback edges are not replayed — `#reproduce` replays
patches only, and the guard is not a candidate rule — so a recorded rollback is unaffected. [K4]) That is
accepted pre-tenant (ADR-0066): the lineage is re-baselined, not migrated. [A8]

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
- **Where the default language comes from** [A11]: the chosen template's `format.locale`
  (`document-template-schema.ts:44`). There is no tenant or company locale today, and the note
  does not invent one. The select offers the three template locales.
- The contact page marks the consent section with `lang="<locale>"` (it is
  `lang="en"` for the whole page today, `contact-http.ts:405`), so screen readers read French
  consent as French.

### 4.3 The next free revision

The form and the drafter never ask for a number. The Customize server computes
**next = max(current slot revision, highest stored revision for this `consentId` in the
session's tenant and environment) + 1**. On add, the current revision counts as 0. It reads the
stored maximum with a new read function, `platform.consent_revision_floor(consent_id)` (§8),
which takes **no tenant or environment argument** [A6]. Gaps are allowed: a receipt can say
"revision 5" after "revision 2".

**The floor ships before any form** [A2]: the S2 migration lands before the S3 forms, so no form
ever proposes "package revision + 1". If the stored maximum cannot be read, the form refuses
rather than guessing (C10); "cannot be read" includes a session with no tenant or environment
identity, where the floor returns NULL, never 0 (§8, [K10]). The compiler cannot see the database. If a stored collision gets
through anyway (a hand-written patch), the last line of defence is the database unique key, and
Request signature then refuses with C12 instead of the generic refusal.

**The floor and C17** [K11]. Apply cannot see the database, so C17 (an amend rises by at most
1,000) is measured against `fromRevision` for every amend. After a re-baseline the stored maximum
can be more than 1,000 above the package revision. The server then does **not** propose a draft
that C17 would refuse: it drafts a `changeSet` of amends, each rising by at most 1,000, the last
one landing on stored maximum + 1, with the new words in every step (C7 lets a step-up
continuation through, §3.2 step 6; at most 16 members,
`patch.ts:649-656`, so up to 16,000 in one draft; beyond that C10's sentence). A change set
is one release, so the intermediate revisions are never published; only the last one is, and no
number is ever published with two wordings. §7.7 has the case.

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
| C7 | apply (§3.2 step 6) | unchanged | `The consent wording is unchanged, so there is nothing to save.` |
| C8 | apply (§3.2 step 2) | retired | `The signature slot “Customer signature” is retired, so its consent cannot change.` |
| C9 | compiler | sign link on a retired slot | `The contact link “Send for signature” asks for the retired signature slot “Customer signature”; retire the link in the same change.` |
| C10 | form | stored maximum unreadable | `The next consent revision could not be checked, so nothing was drafted; try again.` |
| C11 | apply (add) | name taken by an **active** slot [A10] | `An active signature slot named “Customer signature” already exists on Rental agreement; choose another name or retire that slot first.` |
| C12 | Request signature (§8); fires when **any** stored row has the same `(consent_id, revision)` and different canonical bytes, whatever its locale [K6] | stored collision | `Consent revision 3 of “Rental agreement consent” was stored earlier with different words, so no signature can be requested under it; in Customize, use Change consent wording to save it as a new revision.` |
| C13 | Request signature confirm, **only when the fresh terms' consent differs from the reviewed one** [A7]. Source [K5]: the confirm request carries the reviewed `consentId` and `revision`; they only choose between C13 and C13g, shown to the same staff member, and are never trusted for anything else (the digest compare still decides). NULL fresh terms ⇒ C13g; a C12 object ⇒ C12 | consent changed while the page was open (`0128:528-531`, `contact-identity.ts:238-239`) | `The consent changed while this page was open; open Request signature again.` |
| C13g | Request signature confirm, any other changed term [A7] | recipient, version, release, fence, pointer, record label or session changed | `Something on this request changed while this page was open; open Request signature again.` |
| C14 | retire template (`documents.ts:504`) | an active slot signs it | `The signature slot “Customer signature” signs this template; retire the slot in the same change.` |
| C15 | retire record type [A4] | an active slot is on it | `The signature slot “Customer signature” is on this record type; retire the slot in the same change.` |
| C16 | retire contact link [A4] | an active slot's signer is that link | `The signature slot “Customer signature” is signed by the contact named in this link; retire the slot in the same change.` |
| C17 | apply (§3.2 step 5) [A10] | revision jump > 1,000 | `A consent revision can rise by at most 1,000 at a time; save it as revision 3.` |
| C18 | apply (§3.2 step 1) [A9] | slot missing or not a signature slot | `There is no signature slot “Customer signature” on Rental agreement to change.` |
| C19 | apply (§3.2 step 4) [A9] | revision not above `fromRevision` | `The new consent revision must be higher than revision 2; save it as revision 3.` |
| R1 | Roll back guard [A1] | rollback removes a slot | `Rolling back would delete the signature slot “Customer signature”, which signatures may refer to; retire the slot instead.` |
| R2 | Roll back guard [A1] | rollback lowers a revision | `Rolling back would return “Rental agreement consent” to revision 2 after revision 3 was published; use Change consent wording to save the words you want as a new revision.` |
| — | title rule | `<`, `>` or not NFC (`schemas.ts:3351-3358` gains the message) | `The consent title is plain text without < or >.` |

The text rules keep their existing messages (`schemas.ts:3328-3335`). The within-release
message at `documents.ts:529` stays: inside one release, revision + 1 is correct. C12 also needs
its own branch in `contact-identity.ts:207-214`, which today reads `terms.hours` from any
non-null terms; the refusal object is checked first and never reaches the lifetime arithmetic.
[A7]

## 5. The Customize forms

All three live in **Customize → Documents and reports → Ask a contact to sign** [A11], beside *A
new files field*. They are plain HTML forms with the same posture as
`customize-screen.ts:1024`, and each drafts a change that a person publishes.

### 5.1 New signature slot

Offered when `targets` lists a **signature target** [A3]. A signature target is a record type and
template that pass **all three** sets of predicates, so that every published slot can be signed:

- the slot's compile rules (`documents.ts:490-521`): active record type, not a line table, active
  non-statement template of that type, active stored contact link;
- the customer-link target conditions (`targets.ts:463-476`), including a company-scoped header
  query (`documents.ts:59`);
- the 0128 storage predicates: the record type has a legal entity and its own table
  (`0128:245-246`, `:322-323`).

The new `targets.signatureTargets` entry is `{entityId, label, templates:[{templateId,
revisionId,label,locale}], signers:[{relationId,label}]}`. If there are none, the panel says:
*Signing needs a record type with a document template and a link to a contact. Add a document
template first.*

The signer is **a contact named on the record** (`schemas.ts:3369-3372`). Staff or technician
sign-off is not in 4a; it is 4b scope (`X14-CONTRACT-SIGNING.md`). [A11]

| Label | Control | Default |
| --- | --- | --- |
| On | record type | first listed |
| Document to sign | template of that type | the only one, if one |
| Who signs | contact link of that type | the only one, if one |
| Slot name | text, max 80 | "Signature" |
| Signer is shown as | text, max 80 | the chosen contact link's label (e.g. "Customer contact") |
| Signs as | text, max 80 | "Authorized representative" |
| Consent title | text, max 120 | "<template label> consent" |
| Consent text | textarea | empty; live counter "N of 4000 characters, at least 20", counted with `[...text].length` |
| Language | select (`en-CA`, `en-US`, `fr-CA`) | the chosen template's `format.locale` [A11] |
| Link name | text, max 80 | "Send for signature" |

- A line under the form says: *This will be consent revision N. Words saved under a revision
  never change; to change them later, use Change consent wording.*
- The server normalizes title and text to NFC before drafting (decision; NFC looks identical,
  and the schema refuses anything else). It then validates with the same schema and shows the
  schema's sentence on failure. The counter counts the NFC text.
- Button: **Draft signature slot**. The draft is **one `changeSet`**: the
  `addDocumentField{type:'signature'}` and the sign link on the template's active revision
  (`customer-link.ts:65-104`, `purpose.kind:'sign'`, `position:1`). One publish; the owner can
  request a signature as soon as it is live. [A3]

### 5.2 Change consent wording

Each active slot shows: *Customer signature on Rental agreement — “Rental agreement consent”,
revision 2, en-CA.* There is a **Change consent wording** link. The form is pre-filled with the
current title, text and language, and carries hidden `fromRevision`. It shows *Saved as revision
N* (§4.3). The button is **Draft consent change**, and it drafts one `amendSignatureConsent`.
The invitations warning is the publish-wide one in §5.4, not a sentence special to this form [A5].

### 5.3 Retire signature slot

A **Retire** link sits beside the slot. The confirm page lists the sign links that will be
retired with it and says *Signatures already given stay on each record and can still be
downloaded and voided. No new signature can be requested for this slot.* It drafts one
`retireSignatureSlot` with `retireCustomerLinks` filled in.

### 5.4 Approver sentences (`render.ts`) and the publish warning

- Add: unchanged ("Adds the signature slot … revision N."), with **the full consent text**
  added below it as a quoted block, because the approver approves words (control
  `sign-slot-add-summary`, [A9]).
- Amend: `Changes the consent of the signature slot “Customer signature” on Rental agreement from revision 2 to revision 3. Signatures already given keep revision 2.` It is followed by both texts, old and new.
- Retire: `Retires the signature slot “Customer signature” on Rental agreement and the contact link “Send for signature”. Signatures already given stay on each record.`
- The current "Removes the signature slot …" line (`render.ts:660-664`) can no longer happen
  for a signature slot on a guarded edge (L4 on publish, R1 on Roll back); the unguarded revert
  and boot rollback show no summary sentence at all (§4.1, [K4]). It stays for files fields.
- **Every publish and every Roll back warns about live invitations** [A5]. Any activation ends
  every live invitation (`0128:279-280`), whatever the change is. The Customize publish and Roll
  back confirmations read the count with `platform.live_sign_invitation_count()` (§8, session
  tenant) and, when it is above 0, add: *3 signature invitations are waiting for a contact;
  publishing ends them, and staff will need to request those signatures again.* `render.ts`
  stays pure; the sentence is added by the server page that already shows the summary.

### 5.5 The drafter

New selection kinds, each expanded by a pure member builder next to
`documentFieldMembers` (`field-member-draft.ts:88`):

- `addSignatureSlot {entity, template?, signer?, label?, signerLabel?, capacityLabel?,
  consentTitle?, consentText, locale?, linkLabel?}`. It expands to the same slot + sign link
  `changeSet` as §5.1. The optional fields default as in §5.1, and an ambiguous template or
  signer link is refused rather than guessed.
- `amendSignatureConsent {slot (ID or label), consentTitle?, consentText, locale?}`, with
  `fromRevision` taken from the base.
- Both read `next revision` from the targets catalogue (§4.3). **The model never chooses a
  number.**
- Guidance (one sentence each): *A signature slot on a record type listed under signature
  targets: the contact named on the record signs one generated document by typing their name
  and confirming with a passkey. consentText is the plain-text agreement the signer accepts;
  write it for the business, at least 20 characters.* / *Change the consent wording of a listed
  signature slot; the platform picks the next revision.* [A11]
- S4 deletes the two dated `DRAFTER_EXCEPTIONS` entries S1 added. [A8]
- The assistant drafts only. A person publishes, and the approver sees the full text
  (§5.4). The assistant never requests, signs or voids (unchanged, `X14-CONTRACT-SIGNING.md`
  §7). Eval cases must include unfamiliar labels and non-customer signers: rental "Hire docket"
  signed by a guarantor, handyman "Change order", fabrication "Job sign-off" signed by a
  subcontractor, logistics "Bill of lading".

## 6. On the record and in Request signature

- **Signatures section, driven by slots and obligations** [A1 (b)]. Today the section is shown only
  if the current release has a slot on the type (`document-attachments.ts:254-259`), and it
  lists only obligations. New behaviour:
  - It is shown when the type has any signature slot, active or retired, **or the record has any
    obligation**. An obligation whose slot is not in the current release (a lineage broken
    outside the guard) is labelled from the obligation's own release, falling back to *Signature
    (slot no longer in this application)*, and keeps download and void.
  - "The record has any obligation" is a **plain existence check without the record lock**
    [K9]: today a type with no slot reads nothing and takes no lock
    (`document-attachments.ts:237-238`, `:254-259`); the new check is one indexed `EXISTS`
    read, and the record lock is still taken only when a slot or an obligation is found, so pages
    of unrelated record types do not start locking.
  - Each active slot with no obligation yet gets a line: *Customer signature — not requested
    yet. Consent “Rental agreement consent”, revision 2.*
  - If no contact link asks for the slot, staff with Customize access also see: *No contact
    link asks for this signature yet. In Customize, add a contact link and choose “Ask the
    recipient to sign”.*
- **Consent on each line.** "Awaiting signature" and "Signed …" lines gain *under consent
  revision N*. The S2 migration adds `consent_digest`, `consent_revision`, `release_id`, `fence`
  and `invitation_live` to `signature_record_lines` (§8) [A2].
- **The open line tells the truth** [A5]. `surface-runtime.ts:6457-6458` stops printing
  "Awaiting signature" from status alone:
  - open, invitation live: *Awaiting signature — v2, under consent revision 2.*
  - open, the obligation's `release_id`/`fence` (`0128:64`) no longer match the live pointer:
    *The invitation ended when the application changed. Request the signature again.*
  - open, and the active slot's consent digest also differs: *The invitation ended when the
    consent changed to revision 3. Request the signature again.*
  - open, same release and fence, but no live invitation (the link ran out,
    `maximumLifetimeHours`, `0128:285`, or the contact's account was re-issued, `0128:274`):
    *The invitation has ended. Request the signature again.* [K3] Control
    `sign-slot-invitation-ended` gains this expiry case.
  - open on a **retired** slot: *Not signed; this slot is retired.*
- **Request signature** buttons stay the link's buttons (`surface-runtime.ts:6409-6420`). The
  staff confirmation page adds one line: *The contact will be asked to accept “Rental agreement
  consent”, revision 3 (en-CA).*
- **Retired slot.** Its lines stay, with download and void unchanged. The heading says
  *Customer signature (retired)*. No Request signature button appears, because the slot has no
  sign link (C9) and SQL refuses it (§3.4). The label comes from the slot itself, which is still
  in the release (L4), so `labels.get(...) ?? null` at `document-attachments.ts:273-275` no
  longer goes null.

## 7. Edge cases

1. **Amend while a signature request is live.** Publishing any release ends every live
   invitation through the release fence (`0128:279-280`). This is existing behaviour, not
   special to signing. The publish page warned (§5.4). The obligation stays `open`, pointing at
   the revision 2 digest. The contact's link shows the existing ended-link page. Staff see the
   §6 line and press Request signature again. Terms take the **active** slot's consent
   (`0128:519`), the commit stores revision 3 bytes (`:569-572`), and the pointer moves (+1). A
   contact who loaded the page before the activation and presses Sign afterwards is refused,
   because the grant is no longer live (`:879-884`).
2. **Amend while staff are on the confirmation page.** The commit re-derives terms under the
   release lock and refuses changed terms (`0128:528-531`; before that the API digest compare,
   `contact-identity.ts:238-239`). Today that is the generic refusal. S2 makes the API derive the
   fresh terms, compare their consent with the reviewed consent, and say C13 only when it
   differs; otherwise C13g. [A7]
3. **Amend after a signature.** The completed obligation keeps revision 2. Its receipt carries
   the revision 2 consent bytes (`0128:427`) and still verifies. A new request needs a void
   first (`0128:503`) and then uses revision 3.
4. **Two locales.** These are two slots (§4.2). Both lines show on the record. Signing one
   leaves the other *not requested yet*, which is honest, because completion is `none` in 4a.
   The 4b completion guard will need an "either of" predicate; that is filed there, not here.
5. **Removing a slot.** It can only be retired (§3.3). Deleting it is refused on publish (C4) and
   on Roll back (R1). The name is free again for a new active slot (C11, [A10]); the new slot gets
   a suffixed ID, so its consent never shares the retired one's numbers. Consent rows stay stored
   forever (`0128:53`, immutable trigger).
6. **Template revision change.** The slot binds `templateId`, not a revision, so it survives a
   new template revision. Sign links bind the **revision** and must be on the active one
   (`documents.ts:32-56`). The template revision form already offers to retire them
   (`apply/document.ts:42-62`). The owner then adds the sign link again on the new revision
   with the existing link form, so the slot itself does not change. Signed records whose PDF
   is regenerated show *record changed since* (unchanged, O7). **Retiring the template** while
   an active slot signs it is refused (C14); the retire-template form drafts the `changeSet` in
   §3.3.
7. **Re-baseline (pre-tenant).** A new lineage can start from 1 against a database that already
   stores revision 1 under that `consentId`. §4.3 makes the form propose the stored maximum + 1.
   A hand-written patch that ignores it meets C12 at Request signature. If the stored maximum is
   more than 1,000 above the package revision (say package 1, stored 2,400), the server drafts
   amends 1 → 1,001 → 2,001 → 2,401 in one `changeSet` with the new words in each step, so C17
   never refuses the server's own proposal (§4.3, [K11]).
8. **Concurrent Customize drafts.** Two drafts both amend from revision 2. The first publish
   wins. The second is refused by C6 at apply on rebase, or at the latest by C1 at candidate.
9. **Roll back** [A1]. *Scenario A* — the owner publishes the damage-waiver amend (2 → 3), a
   signature is requested (rev 3 bytes stored), the owner clicks Roll back: refused with R2; the
   owner uses Change consent wording, which proposes 4 (stored floor 3 + 1). *Scenario B* — the
   owner adds the slot, a customer signs, the owner clicks Roll back: refused with R1; the owner
   retires the slot, and the signed receipt stays on the record. A Roll back that touches no
   signature slot is unaffected.
10. **Unrelated publish while an invitation is live** [A5]. The owner publishes a new field on
   Friday. The publish page said invitations would end. The record line says *The invitation
   ended when the application changed. Request the signature again.*, not "Awaiting signature".
11. **Retiring the signer link or the record type a year later** [A4]. With the slot already
   retired, compile accepts (§3.4). With the slot active, C16 or C15 asks to retire it in the
   same change.

## 8. Migrations and rungs

**One forward migration, in slice S2** [A2]. Slices S1, S3 and S4 have none. If X14-SIGN-4A1 has
**not** merged when S2 builds, these are edits inside its unmerged 0128 (pre-tenant, ADR-0066).
After it merges, they go in a new migration, provisional number **0129 — next free at build
time** (renumbered at merge by `scripts/renumber-migrations.mjs`). Either way this is
`db/migrations/**` plus GRANTs, so it is **Critical** (AGENTS.md §4) and counts toward the next
read.

- `platform.consent_revision_floor(consent text) RETURNS integer` [A6]: the maximum `revision` in
  `consent_text_revisions` for the `consent_id`, across locales, in the tenant and environment
  taken from `platform.document_identity()` (the 0128 runtime-reader posture, `0128:981`,
  `:996`); 0 when there is none, and **NULL when there is no identity** [K10] (NULL ⇒ C10).
  **No tenant or environment parameter.** `STABLE`,
  `SECURITY DEFINER`, `search_path` pinned. EXECUTE is granted only to the login that serves
  Customize drafting (verify the name at S2), never to the contact login.
- `platform.live_sign_invitation_count() RETURNS integer` [A5]: live sign grants in the session's
  tenant and environment whose obligation has status `'open'` [K2] (a signed grant stays live for
  its receipt page by design, `0128:261-262`, and must not be counted as waiting). Computed
  **from columns only** [K1]: the grant for the obligation at its current `pointer_revision`,
  `revoked_at IS NULL`, `expires_at > staff_observed_time()`, account generation equal, and
  `(release_id, fence)` equal to the live pointer. It **never calls `contact_live_grant` or
  `contact_recipient`** (they lock the contact account `FOR UPDATE`, `0128:271-273`, and
  `contact_recipient` runs `set_config('north_star.principal_id', <issuer>)`, `0128:238-239`,
  which would make the rest of the transaction run under the issuer's authority). NULL when there
  is no identity [K10]; the page then prints the warning without a number. Same posture and
  grant as the floor.
- `platform.signature_record_lines` (`0128:968-989`) [A2, A5]: `DROP` and `CREATE` with five more
  columns — `consent_digest`, `consent_revision` (from the stored consent row),
  `release_id`, `fence`, and `invitation_live boolean` (the obligation's `release_id`/`fence`
  equal the live pointer and a live grant exists, computed from columns as for the count, [K1]).
  Columns alone miss one dead case — the record's contact was changed, so the grant is dead
  (`0128:279-280`) — so the line also compares `platform.signature_recipient_peek(...)`
  (`0128:334-349`; `STABLE`, no locks, no `set_config`) with the grant account's contact. It
  never calls `contact_live_grant` or `contact_recipient`. Same grants as today. A PG control
  pins it: a viewer without the void permission opens a record whose line was issued by someone
  who has it ⇒ `can_void` stays false (mutation: call `contact_live_grant` ⇒ "a record line was
  read under the issuer's authority").
- `platform.signature_staff_terms` (`0128:440`):
  - returns `{"refusal":"consent-revision-taken","revision":N,"title":…}` when any stored row
    with the slot's `(consentId, revision)` — **any locale** [K6] — has different canonical
    bytes, instead of NULL (C12). The table key keeps the locale (`0128:50`), so without this
    a slot at `(id, 3, en-CA)` with new words after `(id, 3, en-US)` was stored would insert
    cleanly: two wordings under "revision 3";
  - returns NULL when the slot is retired [A4] — `platform.signature_slot` (`0128:212-215`)
    gains the lifecycle read, or the terms function checks it after the read.

**C13 source** [K5]: the API's `confirm()` holds only the reviewed digest
(`contact-identity.ts:225-228`, `:238-239`; the intent row stores the digest only,
`staff-identity.ts:775-789`). S2 adds the reviewed `consentId` and `revision` to the confirm
request; they pick between C13 and C13g and nothing else. `review()` throws at
`contact-identity.ts:207` on NULL terms today; S2 checks a C12 object first (C12), then NULL
(C13g on confirm), before any arithmetic.

**Rung.** S1 adds `lifecycle:'retired'` to the signature arm. An older runtime would read a
retired slot as active, so S1 needs a new surface reader rung for retired slots (beside
`SIGNATURE_SURFACE_READER`, `reader-rungs.ts:100`), provisional **98 — next free at build time**
(86-97 are reserved; renumbered at merge by `scripts/renumber-rungs.mjs`). The two new patch
kinds are customization-patch kinds, not release-reader constants; S1 verifies that no
operation-family rung is needed and, if one is, takes the next free number at build time.

## 9. One-way doors — recommendations (owner accepts recommendations)

Each door, in plain words, with the recommendation for the owner report.

1. **Consent revisions only rise, and a signature slot is never deleted (L2-L4).** Once a
   tenant exists, this survives forever. *Recommend accept, together with the Roll back guard
   (door 6), the signable-only targets (§5.1) and the retired-slot exemptions (§3.4)*: without
   those, "never deleted" turns three ordinary mistakes into permanent ones. With them, every
   mistake has a forward fix (retire, or change the wording).
2. **One consent per slot; a language is a slot (L5, §4.2).** *Recommend accept*. 4b's
   standalone `declareConsentText` can add shared, translated consents as a new member without
   reinterpreting inline ones.
3. **Optional `lifecycle:'retired'` on the v6 signature arm.** An addition to the canonical
   language: absent means active, existing bytes are unchanged, no language version bump, one
   reader rung (§8). *Recommend accept*. Files fields do not get the key yet (§3.3).
4. **Revision numbers may skip (§4.3).** A receipt can show revision 5 after revision 2.
   *Recommend accept*. Reusing a number is the harm; a gap is harmless.
5. **The server stores the NFC form of what the owner typed.** Frozen bytes are the NFC bytes.
   *Recommend accept*: they look identical, and the schema already refuses non-NFC text.
6. **Roll back cannot undo a signature slot or a consent change** [A1]. *Recommend accept*: the
   owner retires the slot or changes the wording again instead, both forward. The alternative
   (allow and make harmless) lets a number come back with new words.
7. **A slot's name is unique among active slots only; a retired slot's ID stem is never reused**
   [A10]. The slot label is shown to the customer (`contact-http.ts:73`) and written into the
   receipt (`0128:423`). *Recommend accept*: a wrong pick is fixed by retiring and re-adding
   under the same name; the new slot gets a suffixed ID so its consent numbers stay separate.
   Renaming a slot in place is not offered (the receipt label would change meaning).
8. **An amend's revision may rise by at most 1,000 at a time** (C17) [A10]. *Recommend accept*:
   it stops a hand-written patch from freezing a slot's wording at the schema maximum.
9. **Two new patch kinds and their `schemaVersion` strings** (`northstar.signature-consent-amend/v1`,
   `northstar.signature-slot-retire/v1`) live in every chain that uses them, forever [A8].
   *Recommend accept*: they are listed in `UPGRADE_PATCH_KINDS`, so upgrades replay them.

## 10. Test plan

Silent-harm controls: each mutation must turn a named test red with the quoted reason, and
restoring the code must turn it green again. Ordinary tests follow the table. [A9]

| Id | Claim (silent harm) | Test | Mutation → red reason |
| --- | --- | --- | --- |
| `sign-slot-rollback` | Roll back brings a revision back with new words, or hides signed receipts | service-level PG: publish rev 3, request (bytes stored), Roll back ⇒ R2; add slot, sign, Roll back ⇒ R1; then a lineage with the slot missing (hand-built) still lists the obligation with download and void | drop the guard ⇒ "a rollback lowered a published consent revision"; drop the obligations-driven section ⇒ "a broken lineage hid its signed receipts". **Revert case** [K4]: failed activation of rev 3, request, `recover('revert')` ⇒ not refused, the next proposal is 4 (S2) and the receipt is still listed (S3); S1 pins "not refused" |
| `sign-slot-consent-rises` | a left-behind revision returns with new words (unit check on a hand-built package; the live path is `sign-slot-rollback`) | unit, `signatureLineageRefusal`: from rev 3, to rev 2 with new words ⇒ C3 | drop L3 ⇒ "a lower consent revision was published" |
| `sign-slot-never-deleted` | a slot is deleted from the release (unit check) | unit: from has slot, to lacks it ⇒ C4 | drop L4 ⇒ "a signature slot was deleted from the release" |
| `sign-slot-consent-owner` | one consentId under two slots lets one slot's revisions reuse another's | unit, compiler ⇒ C5 | drop L5 ⇒ "two slots shared a consent" |
| `sign-slot-consent-id-fixed` | consentId swap on a slot (unit check) | unit ⇒ C2 | drop L2 ⇒ "a slot's consent ID changed" |
| `sign-slot-amend-stale` | an amend overwrites a newer consent | unit, apply: fromRevision 2 against slot rev 3 ⇒ C6 | drop step 3 ⇒ "an amend overwrote a newer consent" |
| `sign-slot-amend-summary` | an approver publishes changed words without seeing them | unit, render: amend ⇒ the sentence and both texts | skip the amend branch ⇒ "a consent change published without a sentence" |
| `sign-slot-add-summary` | an approver publishes a new consent without seeing its words | unit, render: add ⇒ the sentence and the full text | drop the quoted block ⇒ "a new consent published without its words" |
| `sign-slot-retired-history` | retiring a slot hides signed receipts and their void | PG + unit: retire after a signed outcome; the section lists it with download and void | **add** a retired filter at `document-attachments.ts:256` ⇒ "a retired slot hid its signed receipts" |
| `sign-slot-retired-no-link` | a request is still possible on a retired slot | unit, compiler ⇒ C9; PG: `signature_staff_terms` on a retired slot ⇒ NULL | drop either fence ⇒ "a request was possible on a retired signature slot" |
| `sign-slot-signable-target` | a published slot can never be signed | unit, targets: a template whose header query is not company-scoped is **not** a signature target | use the compile predicates only ⇒ "an unsignable template was offered for a signature slot" |
| `sign-slot-retired-exempt` | a retired slot blocks retiring its type, template or link forever | unit, compiler: retired slot, its signer link retired ⇒ accepted; active slot ⇒ C16 | drop the exemption ⇒ "a retired slot blocked a retire" |
| `sign-slot-invitation-ended` | staff see "Awaiting signature" on a dead invitation | PG + unit: request, publish an unrelated field, record line ⇒ the ended sentence; request, let the link expire (injected clock), record line ⇒ "The invitation has ended." [K3] | print from status alone ⇒ "a dead invitation read Awaiting signature" |
| `sign-slot-issuer-authority` [K1] | a record line is read under the issuer's authority | PG: viewer without void permission, line issued by someone with it ⇒ `can_void` false | call `contact_live_grant` ⇒ "a record line was read under the issuer's authority" |
| `sign-slot-count-open` [K2] | the publish warning counts signed invitations | PG: one signed, one open grant ⇒ count 1 | drop the status filter ⇒ "a signed invitation was counted as waiting" |
| `sign-slot-floor` | the server proposes a stored revision after a re-baseline | PG: rows stored for rev 1-4, package rev 1 ⇒ the server's next consent revision is 5 (S2); the form shows 5 (S3) [K7] | ignore the floor ⇒ "the form proposed a stored revision" |
| `sign-slot-floor-tenant` | the floor reads another tenant's consent IDs | PG: tenant A's session asks for tenant B's consent ID ⇒ 0; no identity ⇒ NULL, not 0 [K10] | derive from a parameter ⇒ "the floor read another tenant's consent" |
| `sign-slot-floor-grant` | a wider grant | PG catalog: EXECUTE on the floor and invitation-count functions for the Customize login only | add the contact login ⇒ "the contact login may read consent revisions" |
| `sign-slot-c12` | a stored collision reads as the generic refusal or a NULL | PG: stored rev 3 with other words ⇒ terms return the C12 object; API shows C12 | return NULL ⇒ "a stored consent collision was not named" |
| `sign-slot-rerequest-new-consent` | after an amend, a re-request signs the old words | PG: sign link live at rev 2, publish rev 3, old link refused, Request signature again ⇒ **the new obligation's consent digest is the rev 3 digest**; sign ⇒ receipt rev 3 | take terms consent from the obligation instead of the slot (`0128:519`) ⇒ "a new request carried the old consent digest" |

Dropped from the first draft: the "then re-add ⇒ refused" half of `never-deleted` (once deletion
is refused there is no release to re-add against).

Ordinary tests (failures announce themselves):

- The form counter and admission agree on 20 and 4000 code points with astral characters.
- NFC normalization happens before validation.
- Every sentence C1-C19, C13g, R1 and R2 is asserted verbatim at its layer; C13 vs C13g by
  changing the consent vs changing the recipient.
- The drafter expansion produces a schema-valid member and refuses an ambiguous signer link.
- Drafter eval: five businesses, held-out labels, a non-customer signer.
- `UPGRADE_PATCH_KINDS` lists both kinds: a chain with one amend replays through an upgrade.
- Upgrade replay of an amend on a tenant slot and on a base slot (§3.2).
- The Playwright browser walkthrough (S3) runs New slot (slot + link, one publish) → Request
  signature → sign with a passkey → Change consent wording → publish (warning shown) → line says
  the invitation ended → request again → sign → the receipts say revision 1 and then revision 2.
  Real e-signing end to end; no paper stand-in.
- `RENTAL-CUSTOMIZE-GAPS` test rows S28/S29 flip to *yes* (`test/unit/rental-customize-discovery.test.ts` on `main`).

## 11. Slices

Depends on X14-SIGN-4A1 merged. That merge carries X14-S3; the merge after X14-S2 has its own
care list in `-confirm.md` §4. These slices touch `compiler/src/documents.ts`,
`customization/*`, `customization-service.ts` (Roll back guard) and, in S2, `db/migrations/**`;
not `builder.ts` or the posting kernel, so they run in parallel with anything outside X14.
**Order [A2]: S1 → S2 → S3 → S4, strictly.** (The first draft's S2 and S3 are swapped: the
floor and the record-line columns land before any form.)

1. **S1 — Rules, members and the Roll back guard. No migration; one reader rung (provisional
   98).** L2-L5 as `signatureLineageRefusal`, run on publish and on Roll back (R1, R2); C1-C9,
   C11, C14-C19; `amendSignatureConsent` and `retireSignatureSlot` (patch, apply, render), the
   optional `lifecycle` key, the retired-slot exemptions, the targets lifecycle filter, the
   title message; `UPGRADE_PATCH_KINDS` and dated `DRAFTER_EXCEPTIONS`; the add summary's
   quoted text. Controls: rollback (guard half), consent-rises, never-deleted, consent-owner,
   consent-id-fixed, amend-stale, amend-summary, add-summary, retired-no-link (compiler half),
   retired-exempt; plus the revert pin (edge 3 not refused, [K4]). *Test it yourself:* paste the amend patch from §3.2 in Customize → JSON;
   publishing shows the amend sentence and both texts; click Roll back and see R2.
2. **S2 — Stored revisions and record lines (Critical). One migration (provisional 0129, next
   free at build time).** §8 functions and the server's *next consent revision* function (§4.3,
   with the K11 step-up); C12, C13/C13g and the `contact-identity.ts:207-214` branch. C10 and
   the form's "proposes N" assertions move to S3, where the form exists [K7]. Controls: floor
   (server half), floor-tenant, floor-grant, c12, issuer-authority, count-open, retired-no-link
   (SQL half), rerequest-new-consent. *Test it yourself:* re-baseline the dev tenant without
   wiping the database; the server's next consent revision for the rental consent is 2.
3. **S3 — Forms and the record. No migration.** §5.1-5.4 (`targets.signatureTargets`, the
   slot + link `changeSet`, the publish warning), the §6 record lines and section, the
   confirmation line and the contact page `lang`; C10; the browser walkthrough. Controls:
   signable-target, retired-history, invitation-ended (with the K3 expiry case), floor (form
   half), rollback (record half and revert fence half). S28/S29 flip.
   *Test it yourself:* on the rental fixture, add *Customer signature* (one publish), request,
   sign with the dev passkey, change the wording (the publish page warns), see the ended line,
   request again, and download both receipts.
4. **S4 — Drafter. No migration.** §5.5 kinds, guidance and eval; delete the S1
   `DRAFTER_EXCEPTIONS` entries. *Test it yourself:* ask the assistant "customers should sign
   the hire docket" on the rental fixture; the draft is a signature slot with its sign link and
   consent text, and publishing it is a person's action.
