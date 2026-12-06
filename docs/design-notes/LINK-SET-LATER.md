# LINK-SET-LATER — set, change or clear a link on a record that already exists

Design only (no product code, no migration). Written 2026-12-06 on `origin/main` `79fdcdac3` merged with
`origin/packet/CUSTOMIZE-LINK-LATER` (PR #205). Owner rulings: a building block for any record type; plain sentences;
each business decides its rules. Packet record: `docs/execution/packets/LINK-SET-LATER-DESIGN.md`.

## 0. In plain language

Today a link (a "Billing contact" on a Site) is chosen once, when the record is created. After CUSTOMIZE-LINK-LATER an owner
can add an *optional* link to a record type that already has records, but those records keep it empty and nobody can fill
it. This design adds **one generic action on the record page: "Set <link>" / "Change <link>" / "Clear <link>"**, offered for
every optional link on every tenant record type. It is a separate, audited, permissioned move, not a hole in the edit form.

Four things the owner should know:
- **Who:** only people who may edit that record type (the record type's update permission), plus the company rule the record
  already has. A business can add a stricter "may set links" permission in Customize; the default is "whoever can edit".
- **Everything is recorded:** old target, new target, who, when, and an optional reason, in the same audit trail edits use.
- **Sign links, bookings and bills never keep a stale copy.** They read the link when they act (§4), and a few are refused
  while they are in flight (a sent sign link, a posted or approved document).
- **Required links stay create-only.** You cannot clear or change a required link (§3.4); that remains cancel-and-recreate.

## 1. What exists today (cited)

- **Relations are create-only by declaration.** ADR-0052 §4 (`docs/decisions/ADR-0052-the-relation-input-reaches-the-form.md:202-224`):
  relation inputs are admitted only on create effects; update effects must not carry them. The catalog parser enforces it:
  `packages/runtime/src/semantic-operation-gateway.ts:2671-2673` (relation inputs on a non-create effect refused),
  `:2712-2715` (`relations` key must agree with the effect), and the provider's update branch hardcodes empty relations
  (ADR-0052 §4, citing `module-runtime-interpreter.ts:3369`). The update form discloses the freeze
  (ADR-0052 §4 "the update form states it"). Cancel-and-recreate is the stated workaround.
- **The update writer cannot touch a link column.** `updateRecord` (`packages/postgres-provider/src/module-runtime-interpreter.ts:5959-5984`)
  assigns only `entity.columns` named in the patch (`columnAssignments`, `:5934-5957`); relation columns are not field columns
  (`relationColumn.origin !== 'field'`, `module-storage-materializer.ts:1526`). It pins `expectedRevision`, requires the
  record to be unarchived and applies `editCompanyClause` (`:5959-5984`).
- **Create validates the target server-side.** `requireRelationTarget` (`module-runtime-interpreter.ts:5861-5935`) looks the
  target id up in the *target* table under the caller's trusted tenant/environment (RLS), scopes it to the writer's company when
  the foreign key carries the company (`companyScopedTargetColumn`, `:3955-3967`; `:5882-5892`), refuses another company's id
  with the same failure as an unknown id (`:5902-5908`, no existence oracle), and refuses an archived target for a `restrict`
  relation (`:5909-5914`). The create loop calling it is `:5669-5690`. The client supplies only an id (`:12238`, `uuidRecord`).
- **The column and key are already there.** A later link is an additive nullable uuid column plus a tenant/environment-scoped
  foreign key, `ON DELETE/UPDATE RESTRICT` (`module-storage-materializer.ts:1512-1515`, `:1534-1542`); the apply path
  adds the relation and re-seats arranged layouts (`packages/customization/src/apply/link.ts:219-267`); required later links
  are refused: "existing records keep it empty and cannot be given it yet" (`link.ts:46-52`, `:106-107`).
- **Audit of field edits exists, link changes do not use it.** `updateChanges` writes `oldState`/`newState` per field
  (`module-runtime-interpreter.ts:13002-13020`); `createChanges` (`:12953`) already records a created link as an INTERNAL change with
  `auditFieldId(relationId)` (`:12987-12998`; used at `:4137`); `auditFieldId` is `:13055-13060`. Company-owned state moves also write
  `recordTransitions` (`:6055`).
- **Archive of a target is blocked while a record points at it** (`assertNoActiveDependents`, `:6113`), so a set link also
  blocks archiving the target: a consequence the picker must say (§3.5).
- **Change approvals exist** for fields that need a second person (`packages/customization/src/apply/approval.ts`, and the
  writer path `module-runtime-interpreter.ts:5095-5135`). A business that wants approval for a link change uses it; this design
  does not build a second approval mechanism.

## 2. The building block: `setLink` (one operation per optional link)

Customize `addLink` (and a one-time `enableLinkSetting` for links that already exist) emits, per optional link, **one
operation `operation.<type>_set_<link>`** with a new effect kind `setRelationEffect` (not `updateRecordEffect`).
Rationale: ADR-0052 §4's invariant ("update effects carry no relations") stays literally true; the new effect has exactly
two inputs, `recordId`, `expectedRevision`, and `target` (a record id or null to clear); nothing else can be patched through it.

Writer sequence, in one transaction (all server-side; the client sends ids only):
1. Lock the record (`lockLifecycleRecord`, `:6099`, `FOR NO KEY UPDATE`), read the prior value and company
   (`readRecordCompany`, `:3982`).
2. Check the actor's grant for the operation, then the company rule (`editCompanyClause`).
3. If target non-null: `requireRelationTarget(…, writerCompany)` unchanged (§3.3). If null: only if the relation is optional.
4. Run the **dependents guard** (§4) and the business's own conditions (precondition on the record, e.g. "only while Draft").
5. `UPDATE … SET <relation column> = $target, revision = revision + 1 WHERE id AND revision = expected AND archived IS NULL`
   with `requireMutation(rowCount)` (same shape as `:5959-5984`; a stale revision refuses).
6. Write the audit change: field `auditFieldId(relationId)`, old state VALUE/CLEARED, new state VALUE/CLEARED, classification
   INTERNAL (as `createChanges` `:12987-12998`), plus the reason text when the business asks for one.

The record page shows, per link, a **picker** (reusing the create form's picker contract, ADR-0052 §5: refuses to render if
the target cannot be listed completely, `hasMore`) and the sentence "Set / Change / Clear <Billing contact>". The picker's
choices come from the target's list under the viewer's own read grant, for the record's company; the writer re-checks (§3.3).

## 3. Answers to the brief

### 3.1 Who may change it
Default grant = the record type's `_update` permission (as Customize already derives it). Optional: a business adds
`permission.<type>_set_<link>` to restrict to a role (plain-sentence option "Only these roles can change Billing contact").
Tier: `o1`, confirmation per the business: *none* by default; "a person confirms" or "needs a second person's approval"
(existing change-approval) are options. Each business decides (owner ruling); the platform ships the three choices, no policy.

### 3.2 History and audit
Every set/change/clear writes one business-field-change row (old, new, actor, time, operation id) via the existing audit path
(`:13002`, `:12987`). The record page's history shows "Billing contact: (empty) → Acme Ltd, by <person>, <date>" and, for a
clear, "→ (empty)". A record's *created-without-link* state is the legitimate starting point; no backfill. Replay by idempotency
key returns the first result (existing gateway behaviour); a second concurrent change loses on `expectedRevision`.

### 3.3 Tenant and company scoping (never client-trusted)
Identical to create: the client sends only a record id. The writer (a) resolves the target under RLS in the trusted
tenant/environment, (b) applies the *record's stored company* (not a client company) when the relation's key carries it, via
`companyScopedTargetColumn` (`:3955`), (c) refuses cross-company and unknown ids with the same sentence, (d) refuses an
archived target. The record's company is read from the row (`readRecordCompany`, `:3982`), never from the request, so a user
with two companies cannot move a Site's link to another company's customer by switching context. The database foreign key
(tenant, environment, and company when present) is the last defence: a crafted write fails closed.

### 3.4 Required links
Out of scope for set/clear: a *required* link cannot be cleared or re-pointed here (cannot be null; and "requiring after the
fact" is already Owed in CUSTOMIZE-LINK-LATER). Re-pointing a required link is a separate packet because dependents (§4) assume
presence. Optional links only: set, change, clear.

### 3.5 Plain refusals
| Situation | Sentence |
|---|---|
| Not permitted | "You can't change Billing contact on Sites. Ask someone who can edit Sites." |
| Record changed meanwhile | "Someone changed this Site while you were editing. Reload and try again." |
| Target unknown or another company's | "That Customer isn't available for this Site." (same text for both) |
| Target archived | "That Customer is archived. Pick one that is active." |
| Link is required | "Billing contact is required on Sites, so it can't be cleared or changed here." |
| Record archived | "This Site is archived. Restore it before changing its links." |
| Dependent in flight | "Billing contact can't change while a signing link for this Site is open. Withdraw it first." (per §4) |
| Business condition | the business's own sentence ("Only while the Site is Draft.") |
| Side effect disclosed on set | "While Billing contact is set, Customer 'Acme' can't be archived." |

### 3.6 Reader rungs
A new effect kind and operation shape needs a reader rung: **provisional 95** (highest existing is 85,
`CUSTOMER_DECISION_SURFACE_READER`, `packages/canonical-model/src/documents.ts:3`; 86-94 are assumed claimed by parallel
work, `scripts/renumber-rungs.mjs` renumbers at merge). Gated per the "new optional declarations leave existing release bytes
and roots identical when absent" rule (X14 note line 55): a release with no `setRelationEffect` is byte-identical; an older
reader refuses a release carrying one with a plain "this release needs a newer version". No rung for the *picker UI*:
it reuses the create picker contract. Storage rung: none (no new table or column; the column came with the later link).

## 4. Dependents: refuse or re-read?

Principle: **a thing that reads the link at the moment it acts re-reads; a thing that has already committed to a value in the
outside world (sent, posted, approved) refuses a change while in flight.** Never silently keep a stale copy, never rewrite history.

| Dependent | Today | Rule on set / change / clear |
|---|---|---|
| **Customer sign/view/decide links (X14)** | `contact_recipient` re-resolves the recipient's contact from the record's relation column on every use (`db/migrations/0116_customer_link_views.sql`, `0127_customer_link_decisions.sql:56-90`: reads `contactRelationId`'s column, `FOR SHARE`). Compiler admits only a `recipientScope` manyToOne reference (`packages/compiler/src/documents.ts:41-46`). | **Re-read** automatically (the next session resolves the new contact; clearing makes the link unresolvable: it fails closed). **Refuse** a change/clear to a `contactRelationId` link while an unexpired, unconsumed invitation or session exists for that record; the sentence offers "withdraw it first" (existing withdraw path). Required to keep an old invitation from reaching the *previous* contact after a change. |
| **Billing bindings** | Billing demands the customer be a **required** link to the document's counterparty type (`packages/compiler/src/billing.ts:344-361`, `BILLING_DRAFT_TARGET_INVALID`). | A later (optional) link can never be a billing customer; **bindRatePlan on a later link is already refused by the compiler**, so there is no stale case. Rule stays: re-read, no refusal needed. Drafted invoices keep the customer they were drafted with (their own record). |
| **Bookings / slots** | Owner/usage read through the record's queries (`booking-owner-usage.ts`, `booking-window.ts`); an optional link is read live. | **Re-read**. A booking class that names the link as a *rule input* (e.g. eligibility by linked item) refuses a change while a live booking exists on the record: "can't change while a booking is active." |
| **Posted / approved documents, locked states** | Confirmed facts and posted documents are not updatable (`target.confirmedFact`, `:5898-5900`; transitions pin from-state). | The record's own precondition governs: the operation carries the same current-record precondition as `_update`; a posted document refuses. |
| **Lists, maps, reports, layouts** | Read the column live (G16 linked reads). | **Re-read**, no action. |
| **Archive of the target** | `assertNoActiveDependents` (`:6113`). | Set makes the target undeletable-by-archive: disclosed in the picker (§3.5). Clear releases it. |

Generic mechanism for "refuse while in flight": the relation declares **`inFlightGuards`** resolved at compile time from the
release (sign-link purposes naming this relation; booking rules naming it); the writer evaluates them in step 4. A business
adds none by hand: they are derived, which keeps "each business decides" to the permission/confirmation/condition choices.

## 5. Slices

1. **S1 Writer + audit (storage-free).** `setRelationEffect` in catalog parser, gateway, interpreter; audit; refusals; rung 95
   provisional. Hand-authored fixture operation. Surface: none.
2. **S2 Customize member.** `addLink` emits the operation + grant for optional links; `enableLinkSetting` adds it to existing
   optional links; options (role, confirmation, approval, condition). Apply checks + render sentences.
3. **S3 Record-page picker.** Per-link Set/Change/Clear control, history line, side-effect sentence, ADR-0052 §4 disclosure
   amended to "set here" for links with the operation; the create-only freeze text stays for links without it.
4. **S4 Dependents guards.** Derived `inFlightGuards` for sign links and booking rules; billing none.
5. **S5 Drafter + eval.** Drafter may propose "let people set Billing contact later"; five-business eval case.
Each slice ends in a "Test it yourself" under ten minutes.

## 6. Tests and expected-red controls

- Unit: apply emits operation/grant; optional only; required refused; replay equal; render sentences.
- PG (shard TBD, renumbered at merge): set on an old record (null→target), change, clear; stale revision refused; archived
  record refused; each refusal sentence; audit rows with old/new; idempotent replay; rollback of the release keeps data.
- Cross-boundary: another company's target and a random uuid give the *same* failure; another tenant's id refused (RLS).
- Dependents: open sign invitation blocks change and clear; after withdraw it succeeds and the new contact resolves.

| Control (mutation → must go red) | Claim protected (silent harm) |
|---|---|
| Drop the `requireRelationTarget` call in the set writer → "another company's customer is refused" | crossed company boundary |
| Read company from the request instead of `readRecordCompany` → "a user cannot re-point across companies" | crossed company boundary |
| Skip the audit write → "history shows old and new" | missing audit row |
| Drop `inFlightGuards` → "an open sign link blocks a change" | an invitation reaching the wrong person |
| Drop `expectedRevision` from the WHERE → "stale change refused" | lost update |
| Allow `required` relation clear → "a required link cannot be cleared" | invalid record |
| Emit the effect without the rung → "older reader refuses" | release read wrongly |

## 7. One-way doors (recommendations)

1. **New effect kind `setRelationEffect` vs. widening `updateRecordEffect`.** Survives a lineage reset once released.
   *Recommend the new effect:* keeps ADR-0052's invariant, closed two-input contract, no accepted-and-ignored state.
2. **Rung number.** Provisional 95; the renumber script settles it. Never down once released. Recommend 95.
3. **Audit field id for a link change** (`auditFieldId(relationId)`, same as create): history readers key on it. Recommend
   exactly this id, no separate "link changed" kind.
4. **Default permission = the type's update grant**, not a new global role. Recommend yes; stricter is a Customize option.
5. **Required-link re-pointing excluded.** Recommend deferring (own packet, needs dependents re-check).
6. **Withdraw-before-change for sign links** (refuse vs. auto-withdraw). Auto-withdraw would silently cancel what a customer was
   sent: *recommend refuse*; the business may later choose auto-withdraw as an explicit option.
7. **ADR amendment:** ADR-0052 §4 needs a dated amendment ("create-only except links with a set operation"). Needs the owner's
   nod before S1, since doctrine says conflicts with an accepted ADR stop; this design amends rather than contradicts it.

## 8. Not decided here / owed
Live-eval re-baseline for the drafter; bulk-setting a link across many records (import path, `record-import-mapping.ts`
exists); line-table links (still refused by CUSTOMIZE-LINK-LATER); the "who changed a link" report.
