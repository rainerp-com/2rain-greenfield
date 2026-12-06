# LINK-SET-LATER — set, change or clear a link on a record that already exists

Design only (no product code, no migration). Written 2026-12-06; citations re-verified on `origin/main` `064a24fb0`, with the
later-link code read from `origin/packet/CUSTOMIZE-LINK-LATER` (PR #205, not on main). Amended 2026-12-06 to fold the binding read
`docs/execution/reviews/LINK-SET-LATER-design-read.md` (P1-P9, W1-W8; closures in §9). Owner rulings: a building block for any
record type; each business decides its rules; plain sentences; a person confirms anything that changes money or signed documents.
Packet record: `docs/execution/packets/LINK-SET-LATER-DESIGN.md`. `I` = `packages/postgres-provider/src/module-runtime-interpreter.ts`.

## 0. In plain language

Today a link (a "Billing contact" on a Site) is chosen once, when the record is created. After CUSTOMIZE-LINK-LATER an owner
can add an *optional* link to a record type that already has records, but those records keep it empty and nobody can fill
it. This design adds **one generic action on the record page: "Set <link>" / "Change <link>" / "Clear <link>"**, offered for
every optional link on every tenant record type. It is a separate, audited, permissioned move, not a hole in the edit form.

Four things the owner should know:
- **Who:** only people who may edit that record type (the record type's update permission), plus the company rule the record
  already has. A business can add a stricter "may set links" permission in Customize; the default is "whoever can edit".
- **Everything is recorded:** old target, new target, who and when, in the same audit trail edits use.
- **Nothing stale is hidden.** Lists and reports read the link live. A sent signing link stops working for the customer, so a
  person confirms first; posted custody, conversions and system-written links refuse; rules and an approval rule are checked (§4).
- **Required links stay create-only.** You cannot clear or change a required link (§3.4); that remains cancel-and-recreate.

## 1. What exists today (cited)

- **Relations are create-only by declaration.** ADR-0052 §4 (`docs/decisions/ADR-0052-the-relation-input-reaches-the-form.md:202-224`):
  relation inputs only on create effects. The parser enforces it: `packages/runtime/src/semantic-operation-gateway.ts:2672-2679`
  (relation inputs and targets on a non-create effect refused), `:2690` (`relations` bound to the effect). The ADR's own
  citation of `I:3369` is stale and is fixed in the amendment. Cancel-and-recreate is the stated workaround.
- **The update writer cannot touch a link column.** `updateRecord` (`packages/postgres-provider/src/module-runtime-interpreter.ts:5959-5984`)
  assigns only `entity.columns` named in the patch (`columnAssignments`, `:5934-5957`); relation columns are not field columns
  (`relationColumn.origin !== 'field'`, `module-storage-materializer.ts:1526`). It pins `expectedRevision`, requires the
  record to be unarchived and applies `editCompanyClause` (`:5959-5984`).
- **Create validates the target server-side.** `requireRelationTarget` (`I:5861-5923`) looks the id up in the *target* table under
  RLS, scopes it to the writer's company when the foreign key carries it (`companyScopedTargetColumn`, `I:3955`; `:5878-5886`),
  gives the same failure for another company's id and an unknown id (`:5902-5908`), and refuses an archived target for a
  `restrict` relation (`:5909-5914`). It has **no read-grant check**. The create loop is `I:5669-5690`; the client sends only an id.
- **The column and key come with the later link** *(PR #205, not on main: main `link.ts:38-43` says "coming soon")*: an additive
  nullable uuid column plus a tenant/environment-scoped foreign key, `ON DELETE/UPDATE RESTRICT`
  (`module-storage-materializer.ts:1509-1515`). Required later links are refused: "existing records keep it empty and cannot be
  given it yet" (`link.ts:64-69` on main-side numbering; `:67` on PR #205).
- **Audit of field edits exists, link changes do not use it.** `updateChanges` writes `oldState`/`newState` per field
  (`I:13002-13020`); `createChanges` (`I:12953`) already records a created link as an INTERNAL change with
  `auditFieldId(relationId)` (`I:12987-12998`); `auditFieldId` is `I:13055-13060` (hashes past 120 characters).
- **Archive of a target is blocked while a record points at it** (`assertNoActiveDependents`, `I:6113-6139`, `restrict` links only),
  so a set link blocks archiving the target; the picker says so (§3.5).
- **Change approvals exist** for *fields* of the update operation, only in the type's `whileIn` states
  (`approval.ts:159-164`, `:233-241`); the gate runs only for `updateRecordEffect` (`I:4203-4208`) and the approved writer can
  write only declared fields (`I:5095-5126`). A link change is **not** covered: this design refuses it in those states (P1).

## 2. The building block: `setLink` (one operation per optional link)

Customize `addLink` (and a per-link, reversible `enableLinkSetting` for links that already exist; `disableLinkSetting` turns it
off) emits, per optional link that is fully classified (§4), **one operation `operation.<type>_set_<link>`** with a new effect
kind `setRelationEffect` (not `updateRecordEffect`). ADR-0052 §4's invariant ("update effects carry no relations") stays true;
the new effect has exactly three inputs, `recordId`, `expectedRevision` and `target` (a record id or null to clear).

Writer sequence, in one transaction (server-side; the client sends ids only):
1. Lock the record (`lockLifecycleRecord`, `I:6099`), read the prior value and company (`readRecordCompany`, `I:3982`;
   a shared type has no company and no company predicate).
2. Check the actor's grant for the operation, then the company rule (`editCompanyClause`, `I:5926`). Refuse in the type's
   `changeApproval` states (P1).
3. Check the actor may read the target type and company (P3). If target non-null: refuse target = the record (P7), then
   `requireRelationTarget(..., writerCompany)` unchanged. If null: only if the relation is optional.
4. Run the dependents rules (§4), the type's validation rules crossing the link (P4), and the business's own condition
   (the operation's precondition on the record, as `I:4239` does for update).
5. `UPDATE ... SET <relation column> = $target, revision = revision + 1 WHERE id AND revision = expected AND archived IS NULL
   <editCompanyClause>` with `requireMutation(rowCount)` (same shape as `I:5959-5984`).
6. Write the audit change: `auditFieldId(relationId)`, old and new state VALUE/CLEARED, INTERNAL (as `I:12987-12998`).
   No reason text (the change shape has none, `trust/contracts.ts:118-123`).

The record page shows, per link, a picker (the create picker contract, ADR-0052 §5, refuses to render if the target list is
incomplete) and "Set / Change / Clear <Billing contact>". The picker lists the target under the viewer's read grant for the
record's company; the writer re-checks (§3.3). Where a link past the fourth appears is settled in S4 (per the read, stored but
not shown by default, `link.ts:216-225` *(PR #205)*, not re-verified).

## 3. Answers to the brief

### 3.1 Who may change it
Default grant = the record type's `_update` permission. Optional: a business adds `permission.<type>_set_<link>` to restrict to
a role. Confirmation: *none* by default, or "a person confirms". **Second-person approval is not offered**: change approval is
patch-of-fields on the update operation (`approval.ts:159-164`) and cannot carry a link; in a type's approval states the set
writer refuses (P1) until a later slice routes it. Each business decides; the platform ships choices, not policy.

### 3.2 History and audit
Every set/change/clear writes one business-field-change row (old, new, actor, time, operation id) via the existing audit path
(`I:13002`, `I:12987`), classified INTERNAL: visible to people who may edit the type. There is **no record-history reader on
main**; S4 builds the line "Billing contact: (empty) to Acme Ltd, by <person>, <date>" from that row, reading the label under
the viewer's grant ("(a record you can't see)" when archived or unreadable). No backfill. Replay by idempotency key returns the
first result and writes no second row (C7); a second concurrent change loses on `expectedRevision`.

### 3.3 Tenant, company and grant scoping (never client-trusted)
Identical to create, plus a read check create lacks. The client sends only a record id. The writer (a) checks the actor can read
the target type and the actor's company read scope, before the lookup (P3); (b) resolves the target under RLS in the trusted
tenant and environment; (c) applies the record's *stored* company (`readRecordCompany`, `I:3982`, guarded for shared types,
`I:3993`) when the relation's key carries it (`companyScopedTargetColumn`, `I:5878-5886`), so switching context cannot move
a Site's link to another company's customer; (d) gives one sentence for no-grant, unknown, other-company and archived. The
database foreign key (`module-storage-materializer.ts:1509-1515`) is the last defence. Create has the same read-grant gap
today; not closed here (§8).

### 3.4 Required links
Out of scope for set/clear: a *required* link cannot be cleared or re-pointed here (cannot be null; and "requiring after the
fact" is already Owed in CUSTOMIZE-LINK-LATER). Re-pointing a required link is a separate packet because dependents (§4) assume
presence. Optional links only: set, change, clear.

### 3.5 Plain refusals
| Situation | Sentence |
|---|---|
| Not permitted | "You can't change Billing contact on Sites. Ask someone who can edit Sites." |
| Record changed meanwhile | "Someone changed this Site while you were editing. Reload and try again." |
| Target unknown, other company's, archived, or not readable by you | "That Customer isn't available for this Site." (one sentence for all) |
| Link is required | "Billing contact is required on Sites, so it can't be cleared or changed here." |
| Record archived | "This Site is archived. Restore it before changing its links, or ask someone who can restore it." |
| Target is the record itself | "A Site can't be linked to itself." |
| Approval rule in force | "Changes to this Site need approval right now, and links can't be sent for approval yet." |
| Open sign link | "1 open signing link for this Site stops working if you change this. Continue?" (a person confirms) |
| Posted or produced rows | "Holder can't change after custody has been posted." |
| Business condition | the business's own sentence ("Only while the Site is Draft.") |
| Disclosed on set (restrict links only) | "While Billing contact is set, Customer 'Acme' can't be archived." |

### 3.6 Reader rungs
A new effect kind needs an **operation-ladder** rung (`OPERATION_READER_RUNGS`, `canonical-model/src/reader-rungs.ts:251`; the
highest is 44, `booking.ts:61`; the surface ladder at `:186` is a different table). **Provisional 95**, settled by
`scripts/renumber-rungs.mjs` at merge; "86-94 are claimed" is an assumption. A release with no `setRelationEffect` is
byte-identical; an older reader refuses one carrying it ("this release needs a newer version"). A surface rung is added only
if S4 adds a new record-page control kind. Storage: **a platform migration in S2** (sign-link count function, P5); the module
column came with the later link *(PR #205)*, so the set operation itself needs no module storage.

## 4. Dependents: refuse, confirm or re-read?

Principle: **a thing that reads the link when it acts re-reads; a thing that has committed a value outside (posted, produced)
refuses; a thing a person has already sent asks a person to confirm.** Deny by default: a compile-time collector lists every
declaration that names the relation, each is classified, and an unclassified one means no set operation is emitted.

| Dependent | Today | Rule on set / change / clear |
|---|---|---|
| **Customer sign/view/decide links (X14)** | A grant is bound to the contact it was issued to; every use re-resolves the record's contact and fails when it differs (`0116:187-190`, called by decide `0127`). Link lives at most 24 hours (`0116:55`). Compiler admits only a `recipientScope` reference (`compiler/src/documents.ts:41`). | An old link stops working and works again only if the contact is changed back. No wrong-person delivery. The harm is a silent refusal for the customer, so a person **confirms** "1 open signing link stops working" (P5). |
| **Billing bindings** | Customer must be a *required* link (`compiler/src/billing.ts:354-361`). | An optional link can never be the billing customer; no stale case. Drafted invoices keep their customer. Supplied draft lines refuse issue once the source revision moves (`open-item-capability-executor.ts:1388`, `:1424`): disclosed on set (P6). |
| **Bookings** | Only `booking.ts:264-292` (a "related" condition) names a relation. | Classified "refuse" for a link that a booking rule names; other booking reads are live. |
| **Unit conversions, custody holder and kind** | `quantity-entry.ts:162-166` (owner link optional); `custody.ts:165-171`, written at posting `custody-capability-executor.ts:278-284`. | "Refuse" once converted or posted rows exist: "Holder can't change after custody has been posted." |
| **Validation rules** | Read through a link (`formula-validation-bindings.ts:171-205`). | The new target is checked by every rule crossing the link (P4). Values copied at create (line fill, templates) are **not** recomputed. |
| **Gathering (X5, not on main)** | Optional invoice-header link written by the system (`X5-DOCGEN.md:164`, `:185`). | System-written: "refuse", no Set control. Second lander registers it. Stored document versions keep the old contact. |
| **Posted / approved documents** | Update precondition checked at `I:4239`. | The new effect must emit the same precondition (build requirement); a posted document refuses. |
| **Lists, maps, reports** | Read the column live. | Re-read, no action. |
| **Archive of the target** | `assertNoActiveDependents` (`I:6113-6139`), `restrict` links only. | Set blocks archiving the target for `restrict` links; the picker says so. |

Unclassified kinds (workflow conditions, declared reports naming a relation) are classified by the collector before S3.

## 5. Slices (reordered, P8)

1. **S1 Writer and refusals (storage-free).** `setRelationEffect` in catalog parser, gateway, interpreter: audit, read grant (P3),
   change-approval refusal (P1), validation (P4), self-link refusal (P7), company predicate (P9a), rung 95 provisional.
   Hand-authored fixture operation. Surface: none.
2. **S2 Closed dependents registry and sign-link count.** Collector and architecture test (P2); the new non-locking SQL
   function and grant, a platform migration (P5); gathering classification (W5).
3. **S3 Customize member.** `addLink` and `enableLinkSetting` / `disableLinkSetting` emit the operation and grant only for
   optional links with nothing classified "refuse" and nothing unclassified; options (role, confirmation, condition).
4. **S4 Record-page picker.** Set/Change/Clear control, history line (W4), disclosure sentences (P6, §3.5); ADR-0052 §4
   disclosure amended for links with the operation.
5. **S5 Drafter and eval.** "Let people set Billing contact later"; five-business eval case.
The ADR-0052 amendment precedes S1. Each slice ends in a "Test it yourself" under ten minutes.

## 6. Tests and expected-red controls

- Unit: apply emits operation and grant only for optional, fully classified links; required refused; replay equal; sentences.
- PG (shard TBD, renumbered at merge): set on an old record (null to target), change, clear; stale revision; archived record;
  each refusal sentence and code; stored audit row; idempotent replay; release rollback keeps data.
- Dependents: open sign invitation gives the confirm sentence; after confirm the old grant stops working (`0116:187-190`).

| # | Control (mutation, must go red) | Claim protected (silent harm) |
|---|---|---|
| C1 | Drop `requireRelationTarget` in the writer: assert code `MODULE_RELATION_TARGET_NOT_FOUND`, the plain sentence, and byte-identical failures for an unknown id and another company's id (the foreign key alone would still refuse, `storage.ts:1346-1361`) | crossed company boundary, existence oracle |
| C2 | Read company from the request, not `readRecordCompany`: two-company actor case | crossed company boundary |
| C3 | Skip the audit write: assert the stored row (old id, new id, actor, operation id), not a page | missing audit row |
| C4 | Drop `expectedRevision` from the WHERE: stale change refused | lost update |
| C5 | Allow required relation clear: assert the sentence, and that no operation exists for a required link (NOT NULL alone would refuse) | invalid record |
| C6 | Emit the effect without the operation-ladder rung: older reader refuses (names `OPERATION_READER_RUNGS`) | release read wrongly |
| C7 | Idempotent replay: a second write adds no second audit row | repeated audit |
| C8 | Remove the change-approval refusal (P1): set on an Approved order under an "edits need approval" rule goes red | approval bypass |
| C9 | Add a declaration kind naming a relation without classifying it: architecture test red | unlisted dependent |
| C10 | Unclassified reference still emits the operation: no operation emitted | unlisted dependent |
| C11 | Remove the read-grant check: "a person who can't read Customers can't set one" | read grant bypass |
| C12 | Skip validation rules: a rule over the linked Customer's limit refuses | business rule broken |
| C13 | Drop the open-link count: confirm sentence absent; and a person without issue permission still sees the count | customer link fails unnoticed |
| C14 | Drafted invoice from the record: picker and result say it must be re-drafted | invoice blocked unseen |
| C15 | Pending approval on the record: same disclosure | approval lost unseen |
| C16 | Remove the self-link refusal: A to A refused with the sentence | undeletable record |
| C17 | Drop the company predicate in step 5: actor for company 1 only cannot set a link on company 2's record | crossed company boundary |

## 7. One-way doors (recommendations; closures in §9)

1. **New effect kind `setRelationEffect` vs. widening `updateRecordEffect`.** Survives a lineage reset once released.
   *Recommend the new effect:* keeps ADR-0052's invariant, closed three-input contract, no accepted-and-ignored state.
2. **Rung number.** Provisional 95 on the *operation* ladder (W1); the renumber script settles it. Never down once released.
3. **Audit field id for a link change** (`auditFieldId(relationId)`, same as create, `I:13055-13060`): history readers key on it.
   Relation and field ids that sanitize to the same string (or hash past 120 characters) would collide: S1 adds an apply check
   that a relation id and a field id of one type never share an audit id.
4. **Default permission = the type's update grant**, acceptable only with the P1 refusal in place. Stricter is a Customize option.
5. **Required-link re-pointing excluded.** Recommend deferring (own packet, needs dependents re-check).
6. **Open sign link on change** (P5): recommend *change after a person confirms* "N open signing links stop working";
   not refuse, not auto-withdraw (auto-withdraw silently cancels what a customer was sent). Owner to confirm.
7. **ADR amendment:** ADR-0052 §4 needs a dated amendment ("create-only except links with a set operation") and a fixed
   `:3369` citation. Needs the owner's nod before S1 (STOP); this design amends rather than contradicts it.
8. **Operation id shape and the meaning of null.** `operation.<type>_set_<link>` is kept when the link is renamed; null means
   "clear" in the released contract. Neither can change once released.

## 8. Not decided here / owed
Live-eval re-baseline for the drafter; bulk-setting a link across many records (import path, `record-import-mapping.ts`
exists); line-table links (still refused by CUSTOMIZE-LINK-LATER); the "who changed a link" report; routing a link change
through change approval (P1, a later slice); fixing the same read-grant gap on create (P3).

## 9. Closure of the design read (`docs/execution/reviews/LINK-SET-LATER-design-read.md`)

Every amendment is folded into the body above. Citations were re-verified on `origin/main` `064a24fb0` (2026-12-06;
interpreter lines unchanged since the read). One fact the whole note rests on: **PR #205 (CUSTOMIZE-LINK-LATER) is not on
main**; main's `link.ts:38-43` still says adding a link later is "coming soon". Claims about the later-link apply path cite
`origin/packet/CUSTOMIZE-LINK-LATER` (`link.ts:45-67`) and are marked *(PR #205)*. `I` = `packages/postgres-provider/src/module-runtime-interpreter.ts`.

**Production**
- **P1 closed.** The set writer reads the type's `changeApproval`; in its `whileIn` states it refuses with "Changes to this
  Order need approval right now, and links can't be sent for approval yet." The gate exists only for the update effect
  (`I:4203-4208`); change approval is patch-of-fields (`approval.ts:159-164`, `:233-241`; writer `I:5095-5126`), so a link is
  not routable through it today. §0, §3.1 and §7.4 no longer offer "second person's approval". Routing is owed (§8). Control C8.
- **P2 closed.** §4 now derives dependents deny-by-default: one compile-time collector lists every declaration naming the
  relation, each classified "reads live" or "refuse", and an architecture test fails on an unclassified declaration kind.
  Unclassified means no set operation is emitted (plain Customize sentence). Added rows: unit-conversion owner
  (`quantity-entry.ts:162-166`), custody holder and kind (`custody.ts:165-171`; written at posting
  `custody-capability-executor.ts:278-284`), validation paths (`formula-validation-bindings.ts:171-205`), progress and line
  fill, gathering (W5). Custody requires company-owned types and does not exclude tenant ones (`custody.ts:118-121`), so a
  tenant type can reach it. Classifications of custody and conversion owner: **refuse** once posted rows exist. Controls C9, C10.
- **P3 closed.** Writer step 3 now checks the actor's read permission on the target type (the list query's permission the
  picker uses) and the actor's company read scope *before* the lookup, and answers no-grant, unknown, other-company and
  archived with the one sentence. `requireRelationTarget` has no grant check (`I:5861-5923`); the gateway validates relation
  shape only (`semantic-operation-gateway.ts:2672-2690`). **Create has the same gap today; this packet does not close it**
  (owed, §8); set-later closes it for set only, because there probes are free and repeatable. Control C11.
- **P4 closed.** Writer step 4 runs every validation rule of the type whose path crosses the changed relation
  (`formula-validation-bindings.ts:171-205`, required flag `:199`) against the new target and refuses with the rule's own
  sentence. Values copied at create (line fill, templates) are **not** recomputed: said in §4 and in the picker. Control C12.
- **P5 closed.** §4 row rewritten from the true behaviour: an old grant stops working once the contact differs
  (`0116:187-190`) and works again only if reverted within 24 hours (`:55`); there is no wrong-person delivery. Real harm: the
  customer gets a refusal and staff are not told. Decision (owner, §7.6): **change after a person confirms** "1 open signing
  link for Acme stops working. Continue?" (a signed document is involved), not a hard refusal and not auto-withdraw. The count
  comes from a **new non-locking runtime SQL function** that does not depend on the caller's issue permission (the existing
  `contact_outstanding_grants` returns rows only to people who may issue, `0116:500-517`; table SELECT is `north_star_identity`
  only, `:90-100`). It is a platform migration in S4; §3.6 "Storage rung: none" is corrected. Lock order: decide takes contact
  account, grant, then record (`0127:200-221`); the count takes no lock, so no inversion. Control C13.
- **P6 closed.** The revision bump stays (lost-update protection). §4 and the picker disclose it: a drafted invoice built from
  the record can no longer be issued until re-drafted (`open-item-capability-executor.ts:1388`, `:1424`); pending move and
  change approvals pin the record (`0119_record_move_approvals.sql`, *pin mechanism not read; S1 verifies*). PG cases: C14, C15.
- **P7 closed.** Target = the record itself is refused: "A Site can't be linked to itself." Cycles (A to B to A) are allowed;
  the archive refusal (`I:6113-6139`, `MODULE_ARCHIVE_RESTRICTED`) will name the record that points at the target (S3 wording).
  Clear undoes either, so no one-way door. Control C16.
- **P8 closed.** §5 reordered: S1 writer with audit, read grant, approval refusal, validation, self-link refusal; S2 the closed
  dependents registry and the sign-link function; S3 Customize emission (only for links with nothing classified "refuse" and
  nothing unclassified); S4 record page; S5 drafter. The ADR-0052 amendment stays before S1. No slice exposes the operation
  before its guards exist.
- **P9 closed.** (a) Step 5's WHERE now carries `editCompanyClause` like `updateRecord` (`I:5980`); control C17. (b)
  `readRecordCompany` dereferences `entity.legalEntity!` (`I:3993`) and callers guard it (`I:4068`, `I:5073`); the writer does
  the same. For a shared tenant type there is no company predicate and its targets are tenant-shared (`conformance.ts:2911-2915`).
  (c) "Reason text" is **dropped** from §0 and step 6: the audit change shape is classification, fieldId, oldState, newState
  only (`trust/contracts.ts:118-123`); a reason would be storage and is owed (§8).

**Wording**
- **W1 closed.** §3.6 names the **operation ladder** (`OPERATION_READER_RUNGS`, `reader-rungs.ts:251`; highest is 44,
  `booking.ts:61`), not the surface ladder (`:186`). **Rung 95 is kept** as the provisional number (owner direction);
  `scripts/renumber-rungs.mjs` settles it at merge; "86-94 claimed" is an assumption, stated as one. A surface rung is added
  only if S4 introduces a new control kind; the record-page control that submits a non-update operation is treated as new.
- **W2 closed.** Fixed in §1/§2/§4: `requireRelationTarget` `I:5861-5923`; company scoping `:5878-5886`; foreign key
  `module-storage-materializer.ts:1509-1515`; sentence `link.ts:64-69` *(PR #205 numbering `:67`)*; the update precondition
  is emitted at `I:4239` and the new effect must emit its own (a build requirement, not an existing property); `confirmedFact`
  is the *target's* lock mode (`I:5891-5894`). Bookings row rewritten from `booking.ts:264-292` ("related" condition); "live
  booking" has no defined test, so booking rules naming a link are classified "refuse" unless the rule is a plain read. The
  ADR-0052 amendment re-points its stale `:3369` citation (re-verify at amendment).
- **W3 closed.** §2 says three inputs (`recordId`, `expectedRevision`, `target`); §7.1 says "closed three-input contract".
- **W4 closed.** No record-history reader exists on main (searched `recordHistory`, `changeHistory`, `fieldChanges` in apps
  and packages). S4 builds the history line from the audit change (classified INTERNAL, `I:12987-12998`): visible to people
  who may edit the type. The target label is read under the viewer's grant; an archived or unreadable old target shows
  "(a record you can't see)".
- **W5 closed.** §4 has a gathering row. X5 is not on main (design on `origin/packet/X5-DOCGEN-DESIGN`,
  `X5-DOCGEN.md:164`, `:185`); a link a gathering declaration names is system-written and classified "refuse" (no Set control).
  Whichever of X5 and LINK-SET-LATER lands second registers it. Stored document versions keep the contact they were
  produced for; the picker says so.
- **W6 closed.** §6 controls rewritten (C1-C17): they assert the sentence and code, byte-identical failures for unknown and
  other-company ids (the foreign key `storage.ts:1346-1361` masks a missing check), the stored audit row, the replay case, and
  that no operation is emitted for a required link.
- **W7 closed.** §3.5: one "isn't available" sentence for archived; the archive-block sentence applies only to
  `archiveBehavior restrict` (`I:6119-6123`); Restore is offered only to people who may restore, else the sentence says
  "Ask someone who can restore it."
- **W8 closed.** The business's own condition is a **new** Customize member ("only while Draft"), so it is slice S3, not
  existing. A business that wants no setting on a link turns the operation off per link (`disableLinkSetting`, S3);
  `enableLinkSetting` is per link and reversible. Operation id `operation.<type>_set_<link>` is kept on rename; meaning of
  null (clear) is fixed in the released contract (new one-way door, §7.8).
