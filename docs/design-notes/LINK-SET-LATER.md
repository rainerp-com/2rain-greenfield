# LINK-SET-LATER — set, change or clear a link on a record that already exists

Design only (no product code, no migration). Written 2026-12-06; amended twice the same day. Round 1 folded
`docs/execution/reviews/LINK-SET-LATER-design-read.md` (P1-P9, W1-W8). **Round 2 folds the binding confirming read
`docs/execution/reviews/LINK-SET-LATER-design-confirm.md` (A1-A9) and the orchestrator rulings R1-R4; closures are §9.**
All citations are re-verified on current `origin/main` `5cae85a40`; CUSTOMIZE-LINK-LATER (#205) is merged, so its code is cited
as main code. Owner rulings: a building block for any record type; each business decides its rules; plain sentences; a person
confirms anything that changes money or signed documents. Decisions marked "orchestrator ruling" were made by the
orchestrator, not the owner. Packet record: `docs/execution/packets/LINK-SET-LATER-DESIGN.md`.
`I` = `packages/postgres-provider/src/module-runtime-interpreter.ts`.

## 0. In plain language

Today a link (a "Billing contact" on a Site) is chosen once, when the record is created. Since CUSTOMIZE-LINK-LATER an owner
can add an *optional* link to a record type that already has records, but those records keep it empty and nobody can fill
it. This design adds **one generic action on the record page: "Set <link>" / "Change <link>" / "Clear <link>"**, offered for
every optional link on every *tenant* record type that is not a line table (§8). It is a separate, audited, permissioned
move, not a hole in the edit form.

Four things the owner should know:
- **Who:** only people who may edit that record type (its update permission), plus the company rule the record already has.
  A business can add a stricter "may set links" permission; the default is "whoever can edit".
- **A person always confirms.** Every set is compiled "a person must confirm" and nothing can lower that. In v1 no workflow,
  import or AI can set a link without a person confirming it (§3.1).
- **Everything is recorded:** old target, new target, who and when, in the same audit trail edits use.
- **Required links stay create-only** (§3.4). Links that custody, conversions, bookings or the system own are never offered (§4).

## 1. What exists today (cited, `origin/main` `5cae85a40`)

- **Relations are create-only by declaration.** ADR-0052 §4 (`docs/decisions/ADR-0052-the-relation-input-reaches-the-form.md`):
  relation inputs only on create effects. The parser enforces it: `packages/runtime/src/semantic-operation-gateway.ts:2672-2679`
  (relation inputs and targets on a non-create effect refused); the key-agreement check is `:2712-2714` (`:2690-2692` is its
  comment). The provider hardcodes `relations: Object.freeze({})` on the update branch (`I:12244-12252`); the ADR's
  `I:3369` citation was stale and the amendment (R1) fixes it. Cancel-and-recreate was the stated workaround.
- **The update writer cannot touch a link column.** `updateRecord` (`I:5959-5984`) assigns only `entity.columns` named in the
  patch (`columnAssignments`, `I:5934-5957`); relation columns are kept apart from field columns (`relation.relationColumn.origin
  !== 'field'`, `I:5647-5651`). It pins `expectedRevision`, requires the record unarchived and applies `editCompanyClause`
  (`I:5926`, used at `:5980`).
- **Create validates the target server-side.** `requireRelationTarget` (`I:5861-5923`) looks the id up in the *target* table under
  RLS, scopes it to the writer's company when the foreign key carries it (`companyScopedTargetColumn`, `I:3955`; `:5878-5886`),
  answers another company's id and an unknown id with one failure (`MODULE_RELATION_TARGET_NOT_FOUND`, `:5899-5908`), and answers an
  archived target for a `restrict` relation with a *different* code (`MODULE_RELATION_VIOLATION`, `:5909-5914`). It has **no
  read-grant check**. The create loop is `I:5669-5690`; the client sends only an id.
- **The later link exists on main (#205).** An additive nullable uuid column plus a tenant/environment-scoped foreign key,
  `ON DELETE/UPDATE RESTRICT` (`module-storage-materializer.ts:1509-1515`). Required later links are refused: "existing records
  keep it empty and cannot be given it yet" (`packages/customization/src/apply/link.ts:67`). A link past the fourth on a record page
  is stored, picked on the form and not added to the page's default view (`link.ts:217-225`).
- **Audit of field edits exists; link changes do not use it.** `updateChanges` writes `oldState`/`newState` per field
  (`I:13002-13020`); `createChanges` (`I:12953`) already records a created link as an INTERNAL change with `auditFieldId(relationId)`
  (`I:12987-12998`); `auditFieldId` is `I:13055-13060` (hashes past 120 characters).
- **Archive of a target is blocked while a record points at it** (`assertNoActiveDependents`, `I:6113-6139`, `restrict` links only).
- **Change approvals exist for *fields*** of the update operation, only in the type's `whileIn` states (`approval.ts:159-164`,
  `:233-241`); the gate runs only for `updateRecordEffect` (`I:4203-4208`) and the approved writer writes only declared fields
  (`I:5095-5126`). A link change is not covered: the set writer refuses in those states (P1).
- **Confirmation is a fixed property of an operation**, `'none' | 'humanRequired'` (`packages/canonical-model/src/schemas.ts:2839`).
  The gateway enforces it for every caller: `'none'` takes no confirmation (`semantic-operation-gateway.ts:727-733`),
  `'humanRequired'` refuses a call without a signed confirmation (`:735-738`), and the grant is bound to `expectedRevision`
  (`:693`). UI, agent, workflow and import all enter through that gateway (`I:4175-4177`). Archive is already `humanRequired`
  (`packages/customization/src/apply/record-type.ts:365`).

## 2. The building block: `setLink` (one operation per optional link)

Customize `addLink` (and a per-link, reversible `enableLinkSetting` for links that already exist; `disableLinkSetting` turns it
off) emits, per optional link that is fully classified "emit" or "confirm" (§4), **one operation `operation.<type>_set_<link>`**
with a new effect kind `setRelationEffect` (not `updateRecordEffect`). ADR-0052 §4's invariant ("update effects carry no
relations") stays true; the new effect has exactly three inputs, `recordId`, `expectedRevision` and `target` (a record id or
null to clear). **Every set operation is compiled `humanRequired`** (R2, §3.1).

Writer sequence, in one transaction (server-side; the client sends ids only):
1. Lock the record (`lockLifecycleRecord`, `I:6099`, which locks by id only). Read the prior value and the owner company with
   `readRecordCompany` in the **pinned** mode `update` uses (`pinnedCompany` = the request's record company, `I:3982-3990`, callers
   `I:4068`, `:5074`), the actor still authorised for the returned owner. A shared type has no company and no company predicate (A3).
2. Check the actor's grant for the operation, then the company rule (`editCompanyClause`, `I:5926`). Refuse in the type's
   `changeApproval` states (P1), **read at run time from the type's active update operation in the pinned release**, not from a copy
   made when the operation was emitted (A6).
3. Check the actor may read the target type and company (P3). If target non-null: refuse target = the record (P7), then find the
   target through `requireRelationTarget(..., writerCompany)`, **mapping every failure it gives, and a missing read grant, to one
   code, subject and message** (archived is `MODULE_RELATION_VIOLATION` today, `I:5909-5914`: it is mapped, not passed through)
   (A5). If null: only if the relation is optional.
4. Run the dependents rules (§4); the type's validation rules crossing the link (P4); and the operation's precondition on the
   record as `I:4239` does. The validation rules and approval rule are read at run time from the active update operation (the way
   a move with arguments pulls in the update operation's rules, `I:4375-4389`; rules are bound per operation,
   `boundOperationIds`, `I:4390-4403`; the relation watch list `watchedRelationIds` `I:4400-4401` is consulted only for
   `input.relations`, empty here), so a rule added in a later release than the set operation applies without re-enabling (A6).
   **The set operation's precondition must contain the update operation's precondition** (apply refuses to emit otherwise);
   the business's own condition ("only while Draft") is added on top of it, never instead of it (A4).
5. `UPDATE ... SET <relation column> = $target, revision = revision + 1 WHERE id AND revision = expected AND archived IS NULL
   <editCompanyClause>` with `requireMutation(rowCount)` (same shape as `I:5959-5984`).
6. Write the audit change: `auditFieldId(relationId)`, old and new state VALUE/CLEARED, INTERNAL (as `I:12987-12998`).
   No reason text (the change shape has none, `packages/platform-runtime/src/trust/contracts.ts:118-123`).

The record page shows, per link, a picker (the create picker contract, ADR-0052 §5, refuses to render if the target list is
incomplete) and "Set / Change / Clear <Billing contact>". The picker lists the target under the viewer's read grant for the
record's company; the writer re-checks (§3.3). A link past the fourth is stored but not shown by default (`link.ts:217-225`);
S4 settles where it appears.

## 3. Answers to the brief

### 3.1 Who may change it, and who must confirm
Default grant = the record type's `_update` permission. Optional: a business adds `permission.<type>_set_<link>` to restrict to a
role, and a business condition ("only while Draft", step 4). **Confirmation is not a business choice** (R2, A1): every set
operation is compiled `humanRequired`; the effect schema refuses `'none'` for `setRelationEffect` **from S1** (a contract, not a later
slice); Customize cannot lower it and the drafter (S5) cannot propose lowering it. **In v1 no workflow, import or AI can set a
link without a person confirming it.** Bulk set on import is therefore not available until a ruling opens it (§8).
**S1 task, with a control (amended by confirm2 B2):** a set runs only after a person's yes. The assistant mints its own grant per
plan step, so what keeps a person in the loop is that a set operation is always classed "needs your OK" (`risk.ts`), whatever its
catalog says; every `issueOrdinaryGrant` and `issueConfirmationGrant` caller is listed and read, and the release verifier mints only
for records it created during verification and operations an assertion or formula probe names; WORKFLOW, IMPORT, AGENT and API
calls without a grant are refused (C24). Second-person approval is not offered: change approval is
patch-of-fields (`approval.ts:159-164`) and cannot carry a link; in a type's approval states the writer refuses (P1).
The count of open customer links and the confirm sentence run for **every** set on a record type that has a customer link
(§3.5, A1b), not only for the contact link.

### 3.2 History and audit
Every set/change/clear writes one business-field-change row (old, new, actor, time, operation id) via the existing audit path
(`I:13002`, `I:12987`), classified INTERNAL: visible to people who may edit the type. There is **no record-history reader on
main**; S4 builds "Billing contact: (empty) to Acme Ltd, by <person>, <date>" from that row, reading the label under the viewer's
grant ("(a record you can't see)" when archived or unreadable). No backfill. Replay by idempotency key returns the first result
and writes no second row (C7); a second concurrent change loses on `expectedRevision`.

### 3.3 Tenant, company and grant scoping (never client-trusted)
Identical to create, plus a read check create lacks. The client sends only a record id. The writer (a) checks the actor can read the
target type and company read scope, before the lookup (P3); (b) resolves the target under RLS in the trusted tenant and
environment; (c) applies the record's *stored* company (`readRecordCompany`, `I:3982`, guarded for shared types, `I:3993`) when
the relation's key carries it (`companyScopedTargetColumn`, `I:5878-5886`); (d) gives **one failure, byte-identical, for no-grant,
unknown, other-company and archived** (A5). A record id can exist in two companies (`I:3969-3981`), which is why step 5 carries the
company predicate (C17). The database foreign key (`module-storage-materializer.ts:1509-1515`) is the last defence. Create has the
same read-grant gap today; not closed here (§8).

### 3.4 Required links (overtaken: slice 3 changes a required link to another record and never clears it, `docs/execution/packets/LINK-SET-LATER-S3.md`)
A *required* link cannot be cleared or re-pointed here (it cannot be null; "requiring after the fact" is Owed in
CUSTOMIZE-LINK-LATER). Optional links only: set, change, clear.

### 3.5 Plain refusals and disclosures
| Situation | Sentence |
|---|---|
| Not permitted | "You can't change Billing contact on Sites. Ask someone who can edit Sites." |
| Record changed meanwhile | "Someone changed this Site while you were editing. Reload and try again." |
| Target unknown, other company's, archived, or not readable by you | "That Customer isn't available for this Site." (one sentence, one code) |
| Link is required | "Billing contact is required on Sites, so it can't be cleared or changed here." |
| Record archived | "This Site is archived. Restore it before changing its links, or ask someone who can restore it." |
| Posted or terminal record | "This Site can't be changed in its current state." (the update operation's precondition, A4) |
| Target is the record itself | "A Site can't be linked to itself." |
| Approval rule in force | "Changes to this Site need approval right now, and links can't be sent for approval yet." |
| Open sign link (**any** set on a record type with a customer link) | "1 open signing link for this Site stops working if you change this. Continue?" (a person confirms) |
| Values not recomputed | "Values already copied from the old Customer (line fill, templates) are not updated." |
| Drafted invoice built from the record | "An invoice drafted from this Site must be drafted again before it can be issued." |
| Pending approval on the record | "A pending approval for this Site is lost and must be asked for again." |
| Stored document versions | "Documents already produced keep the contact they were produced for." |
| Link a Customize owner cannot enable (unclassified) | "Billing contact can't be changed after creation yet: the system can't tell what else depends on it." |
| Business condition | the business's own sentence ("Only while the Site is Draft.") |
| Disclosed on set (restrict links only) | "While Billing contact is set, Customer 'Acme' can't be archived." |

The count sentence is a disclosure, not a guard (A1d): the confirmation is bound to `expectedRevision` (`semantic-operation-gateway.ts:693`),
so a record that changed between the picker and the write refuses. A customer link issued after the person read the count does not
change the revision; it is killed by the same revision bump as any open link, and the sentence the person saw may be one short. This
is accepted, as for an ordinary field edit today; reloading the picker recounts.

### 3.6 Reader rungs
A new effect kind needs an **operation-ladder** rung (`OPERATION_READER_RUNGS`, `canonical-model/src/reader-rungs.ts:251`; the
highest is 44, `booking.ts:61`; the surface ladder at `:186` is a different table). **S1 claims the operation-ladder rung**,
provisionally 95, settled by `scripts/renumber-rungs.mjs` at merge; "86-94 are claimed" is an assumption. A release with no
`setRelationEffect` is byte-identical; an older reader refuses one carrying it ("this release needs a newer version"). A
surface rung is added only if S4 adds a new record-page control kind. Storage: **a platform migration in S2** (the open-link count
function, P5); the module column exists on main, so the set operation itself needs no module storage.

## 4. Dependents: emit, confirm or never emit?

Principle: **a thing that reads the link when it acts re-reads (emit); a thing a person has already sent asks a person to confirm
(emit, `humanRequired`); a thing that has committed a value outside, or that the system or a rule owns, means the link has *no
set operation* (never emitted).** There is no runtime "refuse once posted" class: a link is either offered or it is not.
Deny by default: the collector is **structural**. It walks the compiled release for every member whose value is a relation id,
checked against the set of relation ids of the type, not a list of kinds of declaration (the repository names a relation under many
keys: `holderRelationId`, `kindRelationId` `custody.ts:229-230`; `contactRelationId` `db/migrations/0127_customer_link_decisions.sql:77`;
`sourceRelation`, `lineParentRelation` `I:5659-5665`; `ownerRelationId` `quantity-entry.ts:162-166`; `watchedRelationIds` `I:4400`).
Each reference it finds is classified; an unclassified one means no operation is emitted (A2b, C9, C10, C20).

| Dependent | Today | Class and rule |
|---|---|---|
| **Customer sign/view/decide links (X14)** | A grant is bound to the contact it was issued to; every use re-resolves the record's contact and fails when it differs (`0116:187-190`, called by decide `0127`). Link lives at most 24 hours (`0116:55`). Compiler admits only a `recipientScope` reference (`compiler/src/documents.ts:41`). **Decide** also checks the document with revision verification on (`0127:237`) against the single pinned source row (`0060_generated_document_sources.sql:146-150`, `:192-194`), so *any* set that bumps the record's revision kills an open decide link; view checks with verification off (`0116:153`). | **Confirm.** The set operation is `humanRequired` and the picker shows the count for every set on the type (A1b). An old link works again only if the contact is changed back inside 24 hours. No wrong-person delivery; the harm is a silent refusal for the customer, so a person confirms. |
| **Billing bindings** | Customer must be a *required* link (`compiler/src/billing.ts:354-361`). | Emit. An optional link can never be the billing customer. Drafted invoices keep their customer; supplied draft lines refuse issue once the source revision moves (`open-item-capability-executor.ts:1388-1393`, `:1424`): disclosed on set (A8, S4 checks how the picker finds an invoice drafted from a source record; `open_item_supplied_of` is keyed by the invoice header, `:1420`, so a by-source read may be new storage). |
| **Bookings** | Only `booking.ts:264-292` (a "related" condition) names a relation. | **Never emitted** for a link a booking rule names; other booking reads are live. |
| **Unit conversions, custody holder and kind** | `quantity-entry.ts:162-166` (owner link optional); `custody.ts:165-171`, written at posting `custody-capability-executor.ts:278-284`; custody requires company-owned types and does not exclude tenant ones (`custody.ts:118-121`). | **Never emitted** (R3). A link a conversion or custody declaration names has no Set control and no operation; there is no runtime posted-rows guard. |
| **Validation rules** | Read through a link (`formula-validation-bindings.ts:171-205`, required flag `:199`). | Emit; the new target is checked by every rule crossing the link, read at run time (P4, A6). |
| **Progress and line fill, templates** | Values copied at create, not read through the link. *(No cited declaration file: the S2 collector finds and cites each.)* | Emit; copied values are **not** recomputed; the sentence says so (§3.5). |
| **Gathering (X5, not on main)** | Optional invoice-header link written by the system (design on `origin/packet/X5-DOCGEN-DESIGN`, `X5-DOCGEN.md`, lines not re-read here). | **Never emitted** (system-written). Second lander registers it. Stored document versions keep the old contact. |
| **Posted / approved documents** | The update precondition is read from the operation's *own* precondition (`I:4239`). | Emit only with a precondition that contains the update operation's (A4); a posted or terminal record refuses. |
| **Lists, maps, reports** | Read the column live. | Emit, no action. |
| **Archive of the target** | `assertNoActiveDependents` (`I:6113-6139`), `restrict` links only. | Emit; set blocks archiving the target for `restrict` links; the picker says so. |

Workflow conditions and declared reports that name a relation are classified by the collector before S3 (unclassified blocks emission).

## 5. Slices (reordered, P8; amended by A1-A9)

Built as slice 3, with S4 and S5 in it: `docs/execution/packets/LINK-SET-LATER-S3.md` (`declareLinkLater`; what rests on a link is asked of the record; the review runs the write and undoes it). What it says stands before S3 to S5 below.

1. **S1 Writer and refusals (storage-free).** `setRelationEffect` in catalog parser, gateway, interpreter; the effect schema refuses
   confirmation `'none'` (R2); read grant (P3); one failure for four target cases (A5); change-approval refusal and validation rules
   read at run time from the active update operation (P1, P4, A6); the precondition requirement and its refusal on a posted or
   terminal record (A4); self-link refusal (P7); the pinned company mode and company predicate (A3); the audit row; **S1 claims
   the operation-ladder rung, provisional 95**; the `issueConfirmationGrant` caller proof (C24). Hand-authored fixture operation. Surface: none.
   PG shard: **shard 60 if no shard under 480 s has room** (main has 58 and 59, `.github/workflows/ci.yml`; budget:
   `docs/execution/evidence-on-demand.md#postgresql-shard-time-budget-ci-9`).
2. **S2 Closed dependents registry and open-link count.** The structural collector and architecture test (A2); the new
   non-locking SQL function and grant, a platform migration, count keyed for **every** set on a record type that has a customer
   link (A1b); gathering classification (W5).
3. **S3 Customize member.** `addLink` and `enableLinkSetting` / `disableLinkSetting` emit the operation, always `humanRequired`, only
   for optional links on **tenant, non-line-table** types with nothing classified "never emitted" and nothing unclassified; options
   (role, business condition). **Refuses to emit** when the link's source is a line table (A9), or the operation's precondition does
   not contain the update operation's (A4), until a slice adds the header guard.
4. **S4 Record-page picker.** Set/Change/Clear control, history line (W4), disclosure sentences (§3.5), the archive refusal that names
   the blocking record (P7), the by-source drafted-invoice read (P6); ADR-0052 §4 disclosure amended for links with the operation.
5. **S5 Drafter and eval.** "Let people set Billing contact later"; five-business eval case; the drafter passes the same apply checks
   and cannot choose or propose lowering confirmation (A1a).
The ADR-0052 amendment (R1) is written with this packet and precedes S1. Each slice ends in a "Test it yourself" under ten minutes.
**Tier (AGENTS.md §4):** this packet is docs only and touches no Critical pathspec. S2's migration (`db/migrations/**`) is Critical,
as is S1 if it edits `release-verification-service.ts` or `platform-runtime/src/trust/**`; the Critical read follows the §4 rule
(400 changed lines on the Critical diff, or before a stage gate), not this packet.

## 6. Tests and expected-red controls

- Unit: apply emits operation and grant only for optional, tenant, non-line-table, fully classified links; required refused;
  replay equal; sentences; the emitted operation is always `humanRequired`.
- PG (shard 60 if no shard under 480 s has room; renumbered at merge): set on an old record, change, clear; stale revision; archived
  record; each refusal sentence and code; stored audit row; idempotent replay; release rollback keeps data.
- Dependents: open sign invitation gives the confirm sentence; after confirm the old grant stops working (`0116:187-190`).

| # | Control (mutation, must go red) | Claim protected (silent harm) |
|---|---|---|
| C1 | Drop `requireRelationTarget` in the writer: assert the one code, the plain sentence, and byte-identical failures for an unknown id and another company's id (the foreign key alone would still refuse, `storage.ts:1346-1361`) | crossed company boundary, existence oracle |
| C2 | Read company from the request, not the pinned `readRecordCompany`: two-company actor case | crossed company boundary |
| C3 | Skip the audit write: assert the stored row (old id, new id, actor, operation id), not a page | missing audit row |
| C4 | Drop `expectedRevision` from the WHERE: stale change refused | lost update |
| C5 | Allow required relation clear: assert the sentence, and that no operation exists for a required link | invalid record |
| C6 | Emit the effect without the operation-ladder rung: older reader refuses (names `OPERATION_READER_RUNGS`) | release read wrongly |
| C7 | Idempotent replay: a second write adds no second audit row | repeated audit |
| C8 | Remove the change-approval refusal: set on an Approved order under an "edits need approval" rule goes red. **Variant:** the rule added in a later release than the operation (A6) | approval bypass |
| C9 | Add a new declaration that names a relation **under a new key** (not on any list): no operation is emitted (structural collector, A2b) | unlisted dependent |
| C10 | Unclassified reference still emits the operation: no operation emitted | unlisted dependent |
| C11 | Remove the read-grant check: a person who can't read Customers can't set one; assert **all four target cases (unknown, other company, archived, no grant) are byte-identical** (A5) | read grant bypass, existence oracle |
| C12 | Skip validation rules: a rule over the linked Customer's limit refuses. **Variant:** rule added in a later release than the operation (A6) | business rule broken |
| C13 | Drop the open-link count: confirm sentence absent; a person without issue permission still sees the count | customer link fails unnoticed |
| C14 | Drafted invoice from the record: picker and result say it must be drafted again (needs the by-source read, S4) | invoice blocked unseen |
| C15 | Pending approval on the record: same disclosure | approval lost unseen |
| C16 | Remove the self-link refusal: A to A refused with the sentence | undeletable record |
| C17 | **Same record id in company 1 and company 2**, actor for company 1 only, set on it: company 2's row is unchanged (column and revision). Drop the step-5 predicate and it goes red | crossed company boundary |
| C18 | Emit the operation with confirmation `'none'`: the schema/apply refuses it (S1); post a set with no confirmation: refused (A1c) | signed document changed without a person |
| C19 | Open decide link on the record, change an **unrelated** link: the count sentence appears (A1b) | customer link fails unnoticed |
| C20 | New declaration under a new key: no operation emitted (same mutation as C9, asserted at emission) | unlisted dependent |
| C21 | Emit a set operation whose precondition lacks the update operation's: apply refuses; set on a record in a terminal state refuses (S1 fixture); S3 apply test "precondition includes the update precondition" (A4) | posted record changed |
| C22 | Link whose source is a line table, or a built-in type: no operation emitted (A9) | line approved by header bypassed |
| C23 | A link named by a custody or conversion declaration: no operation emitted (R3) | posted value rewritten |
| C24 | Agent, workflow and import entry points cannot obtain a confirmation grant for a set (S1 task, §3.1) | confirmation minted without a person |

## 7. One-way doors (orchestrator rulings; the first six survive a lineage reset once released)

1. **New effect kind `setRelationEffect` vs. widening `updateRecordEffect`.** *Orchestrator ruling: new effect* (keeps ADR-0052's
   invariant, closed three-input contract, no accepted-and-ignored state).
2. **Rung number.** Provisional 95 on the *operation* ladder (W1); the renumber script settles it. Never down once released.
3. **Audit field id for a link change** (`auditFieldId(relationId)`, as create, `I:13055-13060`): history readers key on it. S1 adds an
   apply check that a relation id and a field id of one type never share an audit id (sanitising/hashing collisions).
4. **Default permission = the type's update grant**, acceptable only with the P1 refusal and the always-`humanRequired` rule.
5. **Required-link re-pointing excluded** (own packet, needs dependents re-check).
6. **Confirmation (R2, supersedes the round-1 "business may choose"):** every set is `humanRequired`, contract-enforced from S1;
   open sign links are confirmed, not refused and not auto-withdrawn (auto-withdraw silently cancels what a customer was sent).
7. **ADR amendment (R1) ACCEPTED by the orchestrator** and written into ADR-0052 §4 as a dated 2026-12-06 amendment: update effects still
   carry no relations; a single-purpose `setRelationEffect` (`recordId`, `expectedRevision`, `target`) may change one optional link
   after create, and the ADR lists what that effect must always do (§2 steps 1-6 and the one failure, the precondition, `humanRequired`).
8. **Operation id shape and the meaning of null.** `operation.<type>_set_<link>` is kept when the link is renamed; null means "clear"
   in the released contract. Neither can change once released.

## 8. Not decided here / owed
**Confirm2 B3 (owed, ruled before S3):** which doors may carry a set before they can show the signing-link sentence (the assistant's
plan card and the generic confirmation page show no count). S1 built only B3's S1 line: `target` is a required key. Until the ruling,
nothing binds a door to a set operation; S3 does not emit one before it.
Live-eval re-baseline for the drafter; bulk-setting a link across many records by import (blocked in v1 by `humanRequired`; needs its
own ruling); **line-table links**: never emitted until a slice adds the header guard (a line's approval and editable states are its
header's, `move-approval.ts:377-411`, parent guard `I:5852-5858`, and writer steps 1-6 carry no header check) (A9); **built-in record
types: not covered, tenant types only** (A9). **Lifted for one link** (orchestrator, 26 December 2026, PARTS-BY-SECTION-1): what the
parts of a line are for (`lineStock.host.costFor.setBy`), under the header's lock and revision, from the record's page only; the "who changed a link" report; routing a link change through change approval (P1);
fixing the same read-grant gap on create (P3); "Clear undoes it" is false while set is refused in approval or terminal states.

## 9. Closure

All citations were re-verified on `origin/main` `5cae85a40` (2026-12-06); #205 is merged and cited as main. Items marked *not re-read*
are called out where they appear. `I` = `packages/postgres-provider/src/module-runtime-interpreter.ts`.

### Round 2: the confirming read (`docs/execution/reviews/LINK-SET-LATER-design-confirm.md`) and orchestrator rulings

- **A1 closed (R2).** (a) Every set operation is `humanRequired`; the effect schema refuses `'none'` from S1; Customize and the drafter
  cannot lower it; the per-business confirmation choice is removed from §3.1 and §7.6 (§3.1, §7.6). The note says plainly that in v1 no
  workflow, import or AI can set a link without a person confirming; S1 reads the two `issueConfirmationGrant` callers and proves it (C24).
  (b) The open-link count and confirm sentence run for every set on a record type with a customer link, because decide re-checks the
  revision (`0127:237`, `0060:146-150`, `:192-194`); the S2 function is keyed on the record, not the contact link (§4, §5, C19).
  (c) Controls C18, C19. (d) The count/revision race is stated (§3.5).
- **A2 closed (R3).** (a) Progress and line-fill rows are added to §4. (b) The collector is structural: it walks the compiled release for
  relation-id values (§4, S2); C9 adds a declaration under a new key. (c) Custody and conversion links are "never emitted"; the runtime
  sentence is dropped; classes are emit, confirm, never emitted (§4, §3.5, C23).
- **A3 closed.** C17 is the same record id in two companies; step 1 names the pinned `readRecordCompany` mode, with `lockLifecycleRecord`
  locking by id only (`I:6099`) (§2, §3.3, C17).
- **A4 closed.** Apply refuses to emit a set operation whose precondition does not contain the update operation's; the check reads the
  operation's own precondition (`I:4239`). Controls C21 (S1 fixture and S3 apply test) (§2 step 4, §4, §5).
- **A5 closed.** Step 3 maps archived, unknown, other-company and no-grant to one code, subject and message, not `requireRelationTarget`
  unchanged; C1 and C11 assert byte-identity (§2 step 3, §3.3, C11).
- **A6 closed.** The set writer reads the approval rule and validation rules at run time from the type's active update operation in the
  pinned release (as `I:4375-4389`), not from a copy at emission; C8 and C12 gain the later-release variant (§2 steps 2 and 4).
- **A7 closed.** The packet record is corrected: gateway lines, no second-person approval, confirm not refuse, the current slice order and
  control count, item 6, status AMENDED 2.
- **A8 closed.** Stale pointers fixed (migration in S2; archive wording in S4); "Owner to confirm" and "Decision (owner)" are relabelled
  as orchestrator rulings (§7); the `link.ts` sentence is cited once on main (`:67`); the gateway check is `:2712-2714`; the plain place
  showing relation columns apart from fields is `I:5647-5651`; S1 claims the operation-ladder rung; `link.ts:217-225` is verified on main.
  The sentences the earlier closures claimed are now written in §3.5: values not recomputed, drafted invoice re-draft, pending approval
  lost, stored versions, the unclassified-link sentence, and the count sentence says "for this Site".
- **A9 closed (R4).** S3 refuses to emit for a link whose source is a line table, with a control (C22), until a slice adds the header
  guard; built-in record types are not covered (tenant types only) (§5, §8).

### Round 1: the design read (`docs/execution/reviews/LINK-SET-LATER-design-read.md`), kept with round-2 corrections

- **P1 closed.** The set writer reads the type's `changeApproval` states from the active update operation and refuses with "Changes to this
  Order need approval right now, and links can't be sent for approval yet." Control C8.
- **P2 closed, completed by A2.** Deny by default with a structural collector; rows for conversions owner, custody holder/kind, validation
  paths, progress and line fill, gathering (§4). Controls C9, C10, C20, C23.
- **P3 closed.** Read permission on the target type and company scope are checked before the lookup. Create has the same gap and is not closed
  here (§8). Control C11.
- **P4 closed, completed by A6.** Validation rules crossing the link run against the new target. Values copied at create are not recomputed.
  Control C12.
- **P5 closed, completed by A1.** An old grant stops working once the contact differs (`0116:187-190`) and works again only if reverted within 24
  hours (`:55`). A **new non-locking runtime SQL function** gives the count independent of the caller's issue permission (the existing
  `contact_outstanding_grants` returns rows only to people who may issue, `0116:500-517`; table SELECT is `north_star_identity` only, `:90-100`).
  It is a platform migration in S2. Lock order: decide takes contact account, grant, then record (`0127:200-221`); the count takes no lock.
  A racing decide re-reads and refuses (`0127:222-227`). Control C13.
- **P6 closed, completed by A8.** The revision bump stays. A drafted invoice built from the record must be drafted again
  (`open-item-capability-executor.ts:1388-1393`, `:1424`); pending move and change approvals pin the record
  (`0119_record_move_approvals.sql`, pin mechanism not read; S1 verifies). The same bump kills an open decide link (A1b). Controls C14, C15.
- **P7 closed.** Target = the record itself is refused; cycles allowed, Clear undoes them (not while set is refused in approval/terminal states,
  §8). The archive refusal (`I:6113-6139`) will name the blocking record: **S4**. Control C16.
- **P8 closed.** Order: S1 writer, S2 registry and count, S3 emission, S4 page, S5 drafter. The confirmation now exists at S1 as a contract, so no
  slice exposes the operation before its confirm.
- **P9 closed.** (a) Step 5 carries `editCompanyClause` (`I:5980`); control C17 as corrected by A3. (b) `readRecordCompany` dereferences
  `entity.legalEntity!` (`I:3993`) and callers guard it (`I:4068`, `I:5074`); a shared source links only to a shared target
  (`conformance.ts:2895-2916`). (c) Reason text dropped (`trust/contracts.ts:118-123`).
- **W1-W8 closed.** W1 operation ladder named (`reader-rungs.ts:251`, `booking.ts:61`). W2 citations fixed above. W3 three inputs. W4 no record-history
  reader on main; S4 builds it. W5 gathering row. W6 controls assert sentence, code, byte-identity, stored audit row, replay, no operation for
  required. W7 one "isn't available" sentence; archive-block sentence for `restrict` only (`I:6119-6123`). W8 the business condition is a new
  Customize member in S3; `enableLinkSetting`/`disableLinkSetting` per link; operation id and null meaning are one-way (§7.8).
