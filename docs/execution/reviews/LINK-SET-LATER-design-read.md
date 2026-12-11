VERDICT: BUILD WITH AMENDMENTS  (9 production amendments P1-P9, 8 wording amendments W1-W8; no REDESIGN)

Packet LINK-SET-LATER-DESIGN, branch origin/packet/LINK-SET-LATER-DESIGN, tip
a4bd0eb4ec425f6f75255e751895a45f0cdb7adb (verified with rev-parse).
Read: docs/design-notes/LINK-SET-LATER.md ("the note") and
docs/execution/packets/LINK-SET-LATER-DESIGN.md ("the record").
Method: read-only, from a git archive in /tmp/claude-1000/mythos-work/link-set-later.
NOTHING WAS EXECUTED (no pnpm, no tests, no database). Every finding is by
reading code; each names lines so a short test can confirm it. Paths are
relative to the repo root; "interp" = packages/postgres-provider/src/
module-runtime-interpreter.ts.

The core is sound and should be kept: a separate effect kind rather than a
wider update; the client sends ids only; the company comes from the stored
row; requireRelationTarget is reused; old and new value are audited; required
links stay out. The amendments are about what the note leaves out or states
wrongly around that core. The largest three are P1 (an existing "edits need
approval" rule is bypassed), P2 (the list of dependents is not closed) and
P3 (the target read grant is not checked by the writer).

------------------------------------------------------------------------
WHAT I CONFIRMED (the tenant and company boundary holds)
------------------------------------------------------------------------
- Relations are create-only at the parser: packages/runtime/src/
  semantic-operation-gateway.ts:2671-2673 and :2712-2714. Correct as cited.
- updateRecord writes only entity.columns named in the patch (interp
  :5934-5957, :5959-5984), pins the revision, requires unarchived and applies
  editCompanyClause. Correct as cited.
- requireRelationTarget looks the id up in the target table, adds the company
  predicate when the foreign key carries it, gives one failure for unknown
  and other-company ids (interp :5861-5923, :5878-5886, :5899-5908).
- Company-owned to company-owned links always carry the company in the
  foreign key: packages/compiler/src/storage.ts:1346-1361 (entityScoped) with
  packages/compiler/src/conformance.ts:1068-1091 (sameEntity). So even with
  the application check removed, another company's id fails at the database
  (ON DELETE/UPDATE RESTRICT, module-storage-materializer.ts:1509-1515).
  A shared source pointing at a company-owned target resolves to no
  semantics (conformance.ts:1092) and that is refused at compile for tenant
  record types (conformance.ts:2890-2905), so the unscoped case does not
  reach storage. A link to another tenant's or company's record is not
  reachable by this design. Good.
- Sign/view/decide links already fail closed after a change. A grant is bound
  to the contact account it was issued to; every use re-resolves the record's
  contact and refuses when it differs: db/migrations/
  0116_customer_link_views.sql:187-190 (contact_live_grant), called on read
  (:228), task (:468), enrolment (:423-427) and decide
  (0127_customer_link_decisions.sql:195, :222). An old link can not reach the
  new contact and the new contact is never handed the old contact's link.
- Billing customer must be a required link (packages/compiler/src/
  billing.ts:354-361; packages/canonical-model/src/
  billing-role-sources.ts:136-141); open-item counterparty, source and
  target must be required (packages/canonical-model/src/
  open-item.ts:740-745, :1024-1040). Those can not be optional, so they are
  out of reach of this design. I did not read the bindRatePlan apply path,
  so the note's "bindRatePlan on a later link is already refused" is
  confirmed at the compiler only.
- Change approval is enforced only for the update effect: interp
  :4205-4208 (kind === 'updateRecordEffect'). This is the basis of P1.
- scripts/renumber-rungs.mjs exists; the highest SURFACE rung is 85
  (canonical-model/src/documents.ts:3). See W1 for why that is the wrong
  ladder.

------------------------------------------------------------------------
PRODUCTION AMENDMENTS (the design must change what gets built)
------------------------------------------------------------------------

P1. An existing "edits need an approval" rule is bypassed. Silent harm and a
    false claim.
    Where: note §1 lines 49-51, §3.1 lines 78-81. Code:
    packages/customization/src/apply/approval.ts:159-164 and :233-241 attach
    changeApproval to the type's updateRecordEffect operation only, with
    whileIn states. The gate runs only for that effect kind (interp
    :4205-4208). The approved-change writer checks the patch against
    writer.fieldIds and writes through updateRecord (interp :5093-5126),
    which can not write a link column.
    Scenario: a business set "edits to an Order need approval while
    Approved". A person who may edit Orders opens an Approved order and
    presses Change Customer contact. The new operation is a different
    operation, default grant = update permission, default confirmation =
    none. The link changes with no approval. The business believes edits are
    controlled.
    Also false: "a business that wants approval for a link change uses
    [change approval]". It can not: that mechanism is patch-of-fields on the
    update operation; a link is not a field there.
    Amend: in S1 the set writer must read the type's changeApproval and
    refuse in its whileIn states with a plain sentence ("Changes to this
    Order need approval right now, and links can't be sent for approval
    yet."), until a later slice routes a link change through the approval.
    Remove "second person's approval" from the three shipped options in §3.1
    or name the slice that builds it. Add an expected-red control.

P2. The dependents list is not closed, and named kinds of optional link are
    missing. Silent harm, and a control that can not turn red.
    Where: note §4 lines 128-139 derive inFlightGuards from sign-link
    purposes and booking rules only.
    Found by reading (declarations that name a relation and are not in §4):
    - Unit conversions: the conversion's owner link must be OPTIONAL
      (packages/canonical-model/src/quantity-entry.ts:162-166, required ===
      false). It says which record a conversion belongs to.
    - Custody: the holder and kind links on the input record or its header
      carry no required check (packages/canonical-model/src/
      custody.ts:165-171); the executor writes holder and kind onto position
      rows at posting (packages/postgres-provider/src/
      custody-capability-executor.ts:278-284).
    - Validation rules read through a link
      (packages/canonical-model/src/formula-validation-bindings.ts:171-205).
    - Progress links name relations (interp :5655-5667); line fill reads
      links (packages/canonical-model/src/line-fill.ts:87).
    - X5 draft gathering (not in this tree, see W5): the gathering link is by
      design an optional link on the invoice header, written by the system.
    Scenario (as I read custody; not run): a record with an optional Holder
    link has posted custody positions for Customer A. Someone changes Holder
    to Customer B. The posted positions keep A, the record page now says B,
    and the next event posts against B. Nothing refuses and nothing is
    flagged. Same shape for a conversion's owner: quantities already
    converted stay, later ones use a conversion that now belongs elsewhere.
    Whether these links sit on tenant record types a business can reach, or
    only on built-in types, decides how soon this bites; custody.ts:118-121
    requires company-owned types and does not exclude tenant ones. The note
    must say which (see GENERICITY).
    Why the control would not turn red: "Drop inFlightGuards" only proves the
    sign-link guard. A dependent nobody listed has no test.
    Amend: replace the two-item derivation with deny by default. At compile
    time, collect every declaration in the release that names the relation
    (one exhaustive collector, with an architecture test that fails when a
    new declaration kind names a relationId and is not classified). Each kind
    is classified "reads live, safe" or "refuse". An unclassified reference
    means no set operation is emitted for that link, with a plain sentence in
    Customize. S2 must not emit the operation before this exists (see P8).

P3. The writer does not check that the person may read the chosen target.
    Against the owner ruling (tenant, company, read grant).
    Where: note §2 lines 72-73 say the picker lists under the viewer's read
    grant and "the writer re-checks (§3.3)". §3.3 lines 90-95 list tenant,
    company and archived only. requireRelationTarget has no grant or read
    scope check (interp :5861-5923). The gateway carries the target type on
    the contract but only validates its shape (semantic-operation-gateway.ts
    :2604-2800; every use of targetEntityId is at :304, :2608, :2756-2795),
    and the provider's input check only matches relation ids and
    requiredness (interp :12398-12422). I found no permission check on the
    target in the create path.
    Scenario: a clerk may edit Sites but may not read Customers. The clerk
    posts a Customer id straight to the operation. It is accepted. If the
    Site page's linked-label read does not itself check the viewer's grant
    on Customers (not read), the clerk also sees that Customer's label. With
    repeated tries on one Site the clerk also learns which ids exist and
    which are archived: unknown gives MODULE_RELATION_TARGET_NOT_FOUND
    (:5903-5907), archived gives MODULE_RELATION_VIOLATION (:5909-5914).
    Create has the same gap today, but there each probe costs a new record;
    here it is free and repeatable on one record.
    Amend: step 3 must check the actor's read permission on the target type
    (the target list query's permission, the one the picker uses) and the
    actor's company read scope, before the lookup, and give the single "isn't
    available" sentence for no-grant, unknown, other-company and archived
    alike. Add a control: remove the grant check, "a person who can't read
    Customers can't set one" goes red. Say in the note that create has the
    same gap and whether this packet closes it.

P4. The business's own validation rules are not run. Silent harm.
    Where: note §2 writer sequence lines 61-69 has no validation step. Rules
    can read fields through a link (formula-validation-bindings.ts:171-205;
    the path records the link's required flag at :198, which suggests
    optional links are admitted). I did not read where rules run, so treat
    the scenario as likely, not proven.
    Scenario: rule "Order total must not exceed the linked Customer's credit
    limit" passed at create for Customer A. The link is changed to Customer B
    with a lower limit. No rule runs; the order now breaks the business's own
    rule and nothing says so.
    Amend: step 4 runs every validation rule of the record type whose path
    crosses the changed relation (or all of them) against the new target, and
    refuses with the rule's own sentence. Control: skip it, goes red.
    Also state plainly what is NOT recomputed: values copied at create from
    the old target (line fill, record templates) stay as they were.

P5. The sign-link rule is argued from a wrong reading, and its guard as
    written needs storage and risks deadlock.
    Where: note §4 line 130 and §7.6.
    (a) False: "the next session resolves the new contact" and "Required to
    keep an old invitation from reaching the previous contact". Per 0116
    :187-190 the old grant simply stops working after a change, and works
    again only if the link is changed back to the same contact before it
    expires (at most 24 hours, :55). There is no wrong-person delivery to
    prevent.
    (b) What really happens without a guard: the customer who was sent a
    link gets a refusal and staff are not told. That is the harm to design
    for, and it is a product choice (refuse, or change and tell staff "1 open
    link for A stops working"), not a safety requirement.
    (c) Reach: SELECT on contact_grants is granted to north_star_identity
    only (0116:90-100). The module runtime works on a north_star_runtime
    session and assumes north_star_module_runtime for reads (interp
    :12093-12099); I did not read which role the write path holds, but
    neither is granted the table. The one existing function runtime may
    execute, contact_outstanding_grants (0116:500-517), returns rows only
    when the caller may issue links (:513). A person who may edit Sites but
    not issue links would see zero open grants and the guard would pass
    silently. So S4 needs a new SQL function and grant: a platform migration
    the slice plan (§5) does not list, and §3.6 says "Storage rung: none".
    (d) Lock order: decide takes contact account, then grant, then the record
    FOR UPDATE (0127:200-221). The set writer takes the record first (step 1)
    and would then look at grants. If the guard locks grant rows this is a
    lock-order inversion with decide.
    Amend: rewrite the row with the true behaviour; decide refuse vs
    change-and-tell on the real harm; specify the guard as a non-locking read
    through a new runtime function that does not depend on the caller's issue
    permission; record the migration in S4; state the lock order.

P6. The revision bump has side effects the note does not disclose.
    Where: step 5, note line 66. Supplied invoice lines refuse issue when the
    source revision moved (openItem.lineSourceChanged, packages/
    postgres-provider/src/open-item-capability-executor.ts:1388, :1424).
    Pending move and change approvals are stored against the record
    (db/migrations/0119_record_move_approvals.sql); I did not read how they
    pin the revision, so the approval half is likely, not verified.
    Scenario: an order has a drafted invoice built from it. Someone sets an
    unrelated optional link on the order. The draft can no longer be issued
    until it is re-drafted. It fails closed, so this is not data harm, but
    the person is not told.
    Amend: keep the bump (lost-update protection needs it). Add the
    consequence to §4 and to the picker sentence when a draft or pending
    approval exists, and add a PG case for each.

P7. Self links and cycles become possible and lock records against archive.
    Where: addLink allows an optional link to the same type
    (packages/customization/src/apply/link.ts:148-152). Archive is refused
    while any active record points at the target (interp :6119-6139).
    Scenario: on create a record can not name itself or a later record. With
    set-later, Site A is set to point at Site A, or A to B and B to A. None
    can be archived; the refusal names "active dependent records" and the
    person can not see why.
    Amend: refuse target = the record itself with a plain sentence. For
    cycles, either refuse or make the archive refusal name the record that
    points at it. Not a one-way door (Clear undoes it), so wording is enough
    for cycles; the self link should be refused.

P8. Slice order ships the harm before its guard.
    Where: note §5 lines 143-149. S2 emits the operation and S3 puts the
    button on every record page; S4 adds the dependents guards afterwards.
    Scenario: after S3 and before S4, every case in P2 and P5 is live.
    Amend: order is S1 writer, audit, read grant (P3), approval refusal (P1),
    validation (P4), self-link refusal (P7); then the closed dependents
    registry (P2) with the sign-link function (P5); only then Customize
    emission; then the record page. Or S2 emits only for links with no
    classified-refuse and no unclassified reference. The ADR-0052 amendment
    stays before S1.

P9. One genericity crash, one missing home, one missing control.
    (a) Wording plus a missing control. Step 5's SQL (note line 66) omits
    the company predicate that updateRecord carries (interp :5980). Step 2
    names editCompanyClause and step 5 says "same shape", so the intent is
    there; write it into the WHERE. No control covers it: add "a person
    authorized for company 1 only can not set a link on company 2's record".
    (b) readRecordCompany dereferences entity.legalEntity! (interp :3993).
    The callers I read guard it (:4068, :5073-5078). A shared (not
    company-owned) tenant record type would throw. The note says "any record
    type". State the guard and what scoping applies to a shared type (its
    target is then tenant-shared, conformance.ts:1086; no company predicate).
    (c) "Reason text" has no place to live: the audit change shape has only
    classification, fieldId, oldState, newState (packages/platform-runtime/
    src/trust/contracts.ts:118-123). Either drop the reason from §0 and §2
    step 6, or name where it is stored. If it needs a column, that is storage.

------------------------------------------------------------------------
WORDING AMENDMENTS (the note or record is wrong or unclear; build unchanged)
------------------------------------------------------------------------

W1. Reader rung (§3.6, §7.2, record line 13). "Provisional 95, highest
    existing is 85" compares against the SURFACE ladder. There are separate
    ladders (packages/canonical-model/src/reader-rungs.ts:186, :245, :251,
    :295, :314). A new effect kind belongs on the operation ladder
    (OPERATION_READER_RUNGS, reader-rungs.ts:251-292), whose highest number
    I found is 44 (BOOKING_EXACT_SET_OPERATION_READER,
    canonical-model/src/booking.ts:61). "86-94 are assumed claimed" is an
    assumption, not a finding. Say: next free operation rung, plus a surface
    rung if the record page gains a new control kind. "No rung for the picker
    UI" is unproven: the create picker contract is for a create form, and a
    record-page control that submits a non-update operation is new to an
    older reader.

W2. Wrong or drifted citations.
    - §4 "posted documents are not updatable (target.confirmedFact,
      :5898-5900)": those lines are the not-found check. confirmedFact is at
      interp :5891-5894 and is about the TARGET's lock mode, not about the
      source record being posted. The claim "a posted document refuses" rests
      on "the operation carries the same precondition as _update", which the
      note does not cite. Cite where the update precondition is emitted, or
      mark it unverified.
    - requireRelationTarget is :5861-5923, not :5861-5935; company scoping is
      :5878-5886, not :5882-5892.
    - "module-storage-materializer.ts:1534-1542" is the relax-not-null
      branch, not the later-link column. The foreign key is :1509-1515.
    - link.ts ":46-52" is the capability constants; the quoted sentence is
      :64-69.
    - Bookings: booking-owner-usage.ts and booking-window.ts contain no
      relation reads. The only booking rule naming a relation that I found is
      packages/canonical-model/src/booking.ts:264-292 (a "related"
      condition). Rewrite the row from that code; "a booking class that names
      the link as a rule input refuses a change while a live booking exists"
      has no defined test for "live booking on the record".
    - ADR-0052's own citation of interp :3369 is stale (now :12252-12291).
      The amendment to the ADR should fix it.

W3. "Exactly two inputs" (§2 lines 57-58) then lists three (recordId,
    expectedRevision, target). §7.1 says "closed two-input contract". Fix.

W4. History (§3.2). "The record page's history shows ..." reads as existing.
    I found no record-history reader in apps or packages (searched by name:
    record history, change history, field changes). Say that S3 builds the
    history line and from which read, with its permission. The change is
    classified INTERNAL (interp :12992); say who may see it.
    Also: oldState VALUE stores a record id. The history line needs the
    target's label, read under the viewer's grant; say what shows when the
    old target is archived or not readable by the viewer.

W5. Documents and X5 gathering anchors. The note is silent on both. X5 is
    not in this tree. I read its design on
    origin/packet/X5-DOCGEN-DESIGN:docs/design-notes/X5-DOCGEN.md (the
    origin/packet/X5-DOC-GENERATE tip is an unrelated merge; I did not look
    further there). What that design says:
    - Gathering "by link" uses an OPTIONAL link on the invoice header as the
      anchor (X5-DOCGEN.md:176, :184-186) and says it depends on
      CUSTOMIZE-LINK-LATER. The system writes the anchor into that link when
      it creates the draft (:243). So this is exactly a link set-later would
      offer a Set/Change/Clear control for.
    - It fails closed at issue: a drafted row whose anchor differs from the
      invoice's gathering link refuses, and the source's gathering link and
      counterparty link are header-fence values (:163-166, :233, :253-254).
    Scenario: a person changes or clears the gathering link on an open draft
    invoice for RO-3. Issue then refuses; the next "Bill" press withdraws and
    re-drafts, opening a second draft for RO-3 beside the re-pointed one, or
    refuses with "two open invoices" on the order it was pointed at
    (:242-245). No money is posted wrongly, but the person is not told why,
    and X5's check of the anchor's customer runs only before the FIRST draft
    (:246-248), which a hand re-point skips.
    Amend: add a row to §4. A link that a gathering declaration names is
    system-written: classify it "refuse" in the P2 collector (no Set control,
    or refuse while the draft holds supplied rows). State that whichever of
    X5 and LINK-SET-LATER lands second registers this. Add the row for stored
    document versions too (a PDF already produced keeps the old contact; say
    so in the picker).

W6. Controls that would not turn red as written (§6 table).
    - "Drop requireRelationTarget -> another company's customer is refused":
      the foreign key still refuses it (storage.ts:1346-1361). The test must
      assert the plain sentence and code, and that an unknown id and another
      company's id give byte-identical failures.
    - "Read company from the request": same; the foreign key masks it. Assert
      the failure code, and add the two-company actor case from P9(a).
    - "Allow required relation clear": NOT NULL still refuses. Assert the
      sentence, and assert that no operation is emitted for a required link.
    - "Skip the audit write -> history shows old and new": assert the stored
      row (old id, new id, actor, operation), not a page.
    - "Emit the effect without the rung": name the ladder (W1).
    Missing controls: P1, P2 (unclassified reference emits no operation),
    P3, P4, P7, P9(a), and "idempotent replay does not write a second audit
    row".

W7. §3.5 sentences.
    - "Target archived: That Customer is archived" tells a person who may
      not read Customers that the record exists (P3). Use the one sentence.
    - "While Billing contact is set, Customer 'Acme' can't be archived" is
      true only for archiveBehavior restrict (interp :6119-6123);
      retainReference links exist (gateway :2773-2774). Condition it.
    - Archived record: confirm Restore is offered to the same person, else
      the sentence sends them nowhere.

W8. "Each business decides" (§3.1, §4 line 139). The note says a business
    adds no guard by hand and also promises "the business's own conditions
    (only while Draft)". Name the Customize member that states such a
    condition and whether it exists today; if it is new, it is a slice. Also
    say what a business that wants NO setting on a link does (turn the
    operation off per link), since enableLinkSetting is described as
    one-time.

------------------------------------------------------------------------
ONE-WAY DOORS (the note's §7, my read)
------------------------------------------------------------------------
1. New effect kind: agree. It is the safer door.
2. Rung number: not decidable as written (W1). Decide ladder first.
3. Audit field id = auditFieldId(relationId): agree, but a relation id longer
   than 120 characters is hashed (interp :13055-13060) and a link and a
   field with the same sanitized id would collide. State that relation and
   field ids can not collide after sanitizing, or prefix.
4. Default permission = update grant: acceptable ONLY with P1. Without P1
   this default is what bypasses the approval rule, and it reaches every
   existing optional link the moment enableLinkSetting runs.
5. Required links excluded: agree.
6. Refuse vs auto-withdraw: re-decide on the true behaviour (P5).
7. ADR-0052 amendment before S1: agree; it is a STOP until the owner nods.
Not listed in the note and also one-way once released: the operation id
shape operation.<type>_set_<link> (a renamed link keeps its id; say so), and
the meaning of null (clear) in a released contract.

------------------------------------------------------------------------
GENERICITY
------------------------------------------------------------------------
Holds for company-owned tenant record types with a list and record page.
Not shown to hold for:
- shared (not company-owned) types (P9b);
- built-in record types. CUSTOMIZE-LINK-LATER refuses adding links there
  (link.ts:50-55). The note's enableLinkSetting covers "links that already
  exist": say whether that includes built-in optional links. If it does,
  the capability-named links in P2 are in reach on day one; if it does not,
  say so and P2 still applies to tenant types those capabilities can bind;
- links past the fourth on a page, which are stored but not shown by default
  (link.ts:216-225): say where their Set control appears;
- line-table links (correctly excluded).

------------------------------------------------------------------------
NOT VERIFIED (limits of this read)
------------------------------------------------------------------------
- Nothing was run. P1, P3, P4 and P9(a) are each confirmable with one short
  PG test once S1 exists.
- I did not read how the record page's linked-label read enforces the
  viewer's grant on the target (affects how much P3 discloses).
- I did not read the update operation's emitted precondition (W2).
- X5 was read as a design note on its branch only; no X5 code exists in
  this tree to check against (W5).
- Custody, unit-conversion and validation-path findings in P2 and P4 come
  from the declaration validators, not from running a posting.
- The search for a record-history reader (W4) was by name; a reader under a
  name I did not search for would change W4 from "build it" to "cite it".
- Workflow conditions and declared reports that name a relation were not
  traced; they must be classified by the P2 collector.
