VERDICT: BUILD WITH AMENDMENTS  (4 numbered, B1-B4. Slice 1 is buildable now once B1, B2, B4 and the one S1 line
of B3 are written into its scope; each is S1 contract text plus a control, none changes the design. The rest of B3
must be ruled before S3. No REDESIGN.)

Narrow confirming read of origin/packet/LINK-SET-LATER-DESIGN tip ad1877237 (rev-parse verified) against origin/main
37f50ee37 (#224 merged; migrations up to 0133_time_entries). Read-only, from git archive in
/tmp/claude-1000/mythos-work/lsl-confirm2. NOTHING WAS EXECUTED (no pnpm, no tests, no database, no checkout, no edit).
No fetch ran, so both refs are as they stood locally. The amend commit changes three files: the note (487 lines
touched), the packet record and ADR-0052 §4.
"note" = docs/design-notes/LINK-SET-LATER.md at the tip. I = packages/postgres-provider/src/module-runtime-interpreter.ts.
gateway = packages/runtime/src/semantic-operation-gateway.ts. All code lines below are origin/main 37f50ee37.
The note cites 5cae85a40; every I and gateway line has since moved (table at the end).

Short answer: seven of nine amendments are closed and their controls would turn red. A1 and A4 are each closed in
the main part and open in one part. I found no way round 2 lets a link be set without a person's yes, with one
door (the release verifier) not read far enough to rule out.

------------------------------------------------------------------------
A1-A9: CLOSED OR OPEN
------------------------------------------------------------------------
A1  (a) CLOSED in the design, but its proof control C24 is aimed at the wrong function and states a false claim (B2).
        Where: note §2 ("Every set operation is compiled humanRequired"), §3.1, §7.6, ADR-0052 §4 item (8), C18.
        C18 would turn red: the gateway refuses a humanRequired call with no grant (gateway:849-861) and a grant is
        bound to record, revision, input and principal (gateway:870-887).
    (b) CLOSED. Count and sentence for every set on a type with a customer link; S2 function keyed on the record
        (§3.1, §4 row 1, §5 S2, C19). C19 would turn red.
    (c) CLOSED. C18, C19.
    (d) CLOSED. §3.5 last paragraph states the race and accepts it.
    Open part: the sentence reaches only the S4 picker; two other doors take the person's yes without it (B3).

A2  CLOSED.
    (a) §4 has the "Progress and line fill, templates" row.
    (b) §4 says the collector walks the compiled release for relation-id values, not a list of kinds. C9 (new
        declaration under a new key) would turn red. It fails closed for what main added since: a linked step
        names a link at effect.linkedSteps[].relationId (packages/canonical-model/src/linked-step.ts:49, :64) and
        would stop emission until S2 classifies it.
    (c) Three classes; custody and conversion links are never emitted; the runtime sentence is gone (§4, C23).

A3  CLOSED. Note §2 step 1 names the pinned mode; C17 is the same record id in two companies and would turn red.
    Code holds: readRecordCompany pinned branch I:4148-4152; lockLifecycleRecord locks by id only I:6309-6321.

A4  CLOSED at emission, OPEN at run time (B1).
    Where: note §2 step 4, §4 "Posted / approved documents", §5 S3, C21. C21 would turn red for the case it names.
    Gap: A6 moved the approval and validation rules to run time; the precondition stayed a copy checked once at
    emission, and C21 has no later-release variant.

A5  CLOSED, one undefined case (B4).
    Where: note §2 step 3, §3.3 (d), §3.5 row 3, C1, C11. C11 asserts all four cases byte-identical.

A6  CLOSED. Note §2 steps 2 and 4, ADR-0052 §4 item (3); C8 and C12 carry the later-release variant and would
    turn red. Code basis holds: rules bound per operation and pulled in from the type's active update operations
    I:4541-4574; change-approval gate only for updateRecordEffect I:4373-4377.

A7  CLOSED. The packet record now matches the note: gateway lines, no second-person approval, confirm not refuse,
    slice order S1-S5, C1-C24, status AMENDED 2.

A8  CLOSED. S2 migration and S4 archive wording fixed; rulings relabelled as orchestrator rulings; the six
    sentences are in §3.5; link.ts:67 and :217-225 hold on main.

A9  CLOSED. §0, §5 S3, §8, C22: no operation for a line-table source or a built-in type. C22 would turn red.

------------------------------------------------------------------------
AMENDMENTS (only what a build lane cannot settle itself)
------------------------------------------------------------------------
B1. A posted record becomes settable when the lifecycle is added later. In S1.
    Where: note §2 step 4 and §5 S3 ("apply refuses to emit"), C21.
    Customize rewrites an existing type's update precondition when a lifecycle is added to it:
    packages/customization/src/apply/editor.ts:102-116 (update.precondition = ..., :114), called from the
    add-lifecycle path at lifecycle.ts:561 (a type that already has one is refused, :389, so this is the
    "no lifecycle yet" case). The writer checks the operation's OWN precondition (I:4408).
    Scenario: link setting is enabled on Orders while Orders have no lifecycle. Later the owner adds a lifecycle
    with a Posted state. The update operation now refuses on Posted. The set operation still carries the old
    precondition and changes a link on a posted Order.
    Amend: the writer evaluates the precondition of the type's active update operation(s) in the pinned release at
    run time, the same read A6 already uses, and its own on top. If the type has no active update operation the
    writer refuses and apply does not emit (with none there is also no approval rule and no validation rule to
    read). Add to C21: lifecycle added in a later release than the set operation, set on a Posted record refuses.
    Add the same sentence to ADR-0052 §4 item (4).

B2. C24 would prove the wrong thing. In S1.
    Where: note §3.1 "S1 task", §5 S1, C24, §9 A1.
    The note names the two outside callers of issueConfirmationGrant. The doors that mint a grant for an ordinary
    humanRequired operation call issueOrdinaryGrant (gateway:748-756), which the note does not mention. It
    existed at the note's own base. Callers on main: packages/operations-agent/src/session.ts:2409 (the AI,
    channel AGENT), packages/postgres-provider/src/serving-gateways.ts:461 (applying an approved change),
    apps/web/src/surface-runtime.ts:3090, surface-composition.ts:3603, board.ts:539, document-editor.ts:3095 and
    :3251, release-verification-service.ts:2647.
    The note was right to name the release verifier: it mints a grant itself, with no person, on channel API
    (release-verification-service.ts:3651-3668). C24 keeps that door and must say why it is safe (I did not read
    whether it can only act on records it made during verification).
    So "an agent cannot obtain a confirmation grant for a set" is false as written: the agent session mints one
    itself for each step of a plan. What keeps a person in the loop is a different line: any operation whose
    confirmation is not 'none' is classed "needs your OK" (packages/operations-agent/src/risk.ts:72-76), so the
    plan is not run at once (session.ts:1868-1875) and the person's yes on the plan card is the confirmation.
    Amend C24 to: (i) mutate risk.ts so a setRelationEffect operation is classed reversible: the control goes red
    because a set ran with no yes; (ii) list every issueOrdinaryGrant caller and the verifier, and assert none is
    reached for a set on a tenant's live record without a person's submit; (iii) keep the WORKFLOW and IMPORT
    assertion (I found no mint on those channels by name search, not by reading them). Reword §0 and §3.1 from
    "cannot mint" to "runs only after a person's yes".

B3. Rule which doors may carry a set before they can show the signing-link sentence. One line in S1, the ruling
    before S3.
    Where: note §3.5 (count sentence), §5 S3 and S4.
    From S3 on, the operation is in every tenant catalog. The AI lists and plans every active operation
    (session.ts:965-978); its plan card shows the effect and inputs (session.ts:1840-1865) and no count sentence.
    The generic web confirmation page (surface-runtime.ts:3085-3100) has none either, if any surface action is
    ever bound to the operation outside the S4 picker.
    Scenario (if the assistant can form the input, see below): a quote is out for signature. A person tells the
    assistant "set the billing contact to Jo". The plan card says what changes; the person says yes; the
    customer's link stops working. A person confirmed, but not the thing the owner ruling is about.
    This is not a slice-order break of a guard (the note calls the sentence a disclosure, §3.5), so it needs a
    ruling, not a redesign. Plainest safe option: in v1 the assistant refuses to plan a setRelationEffect
    operation, and S3 binds no surface action to it; S4 lifts both for doors that show the sentence. The other
    option is to accept it in writing in §3.5.
    The S1 line: today the assistant builds a step's input from recordId, expectedRevision, values, relations,
    patch and arguments only (session.ts:2325-2345); it has no "target". A set planned by it would arrive with
    no target. S1 must make "target" a required key (an explicit null clears) and refuse a call without it, with
    a control; otherwise a missing target read as null clears the link. With that, the assistant door stays shut
    until someone opens it on purpose.

B4. "Archived target" is refused today only for restrict links. In S1.
    Where: note §2 step 3 ("mapping every failure it gives"), §3.5 row 3, C11.
    requireRelationTarget refuses an archived target only when the link is restrict (I:6116-6122); for any other
    link it accepts one (the lookup at I:6075-6103 filters on id and company only). The note's sentence promises
    "archived ... isn't available" for every link, and C11 asserts archived is byte-identical with unknown. Say
    which: (i) set refuses an archived target for every link (stricter than create; matches §3.5), or (ii) only
    for restrict links, and C11's archived case uses a restrict fixture. I recommend (i).

------------------------------------------------------------------------
NEW-HARM SWEEP (this amend only)
------------------------------------------------------------------------
- Approval bypass on an existing record: none new. Change approval is read at run time (A6). A decided move
  approval pins the revision and a set bumps it, so it fails closed (I:4366-4370). Applying an approved change
  mints its own grant (serving-gateways.ts:461) but only for the staged update, never a set.
- Business validation bypass: none new, subject to B1's "no active update operation" case.
- Signed document changing without a person confirming: no path found for the staff, assistant and approval
  doors: each mints a grant only behind a person's submit or plan yes (B2). The one door that mints with no
  person is the release verifier (release-verification-service.ts:3651-3668), not read far enough to rule it
  out; C24 owns it. What is missing is the sentence on two doors (B3).
  A completed signature is not altered by a set: the receipt stores its own signer (0130:125-134).
- Money changing without a person confirming: none found. The billing customer may only be a required link
  (packages/canonical-model/src/billing-role-sources.ts:140-141, packages/customization/src/apply/
  billing-binding.ts:122, packages/compiler/src/billing.ts:356). Posting-engine roles were not read; the
  structural collector stops emission for any link they name until S2 classifies it. Time entries are keyed by
  record id, not by a link (db/migrations/0133_time_entries.sql:19-25).
- Posted record changed: B1.
- Linked steps (new on main, 0132): a confirmed move on A hands over the booking of the record A's link names.
  The grant for that move is review-only and bound to A's revision (gateway:802-806, :824), so a set between
  review and confirm refuses. Its own design already says "a later link applies; a link changed between review
  and confirm is a stale refusal" (docs/design-notes/LINKED-STEP.md:348). S2 adds the row; class "emit" follows
  from that line. Not an amendment.
- Booking sets (0126, 0129, 0131): the only relation a booking declaration names is still the "related"
  condition (packages/canonical-model/src/booking-binding-schema.ts:25-31, booking.ts:270-297). Unchanged.
- Cycles: unchanged (self link refused, C16).
- Cross-company link: unchanged and not reachable; C17 now tests it properly.
- Slice order: every refuse-type guard and the humanRequired contract are in S1, before S3 emits. B3 is the only
  thing that arrives after the write, and it is a disclosure.

------------------------------------------------------------------------
CITATIONS AGAINST origin/main 37f50ee37
------------------------------------------------------------------------
All of the note's I and gateway lines are stale by about 150 to 260 lines. Same code, new place:
  readRecordCompany            I:3982-3990  -> I:4128-4160 (pinned branch :4148-4152)
  companyScopedTargetColumn    I:3955       -> I:4101
  change-approval gate         I:4203-4208  -> I:4373-4377
  own precondition             I:4239       -> I:4408 (projected image for update :4431-4440)
  update rules pulled in       I:4375-4403  -> I:4541-4574
  relation columns apart       I:5647-5651  -> I:5854-5858
  sourceRelation, lineParent   I:5659-5665  -> I:5862-5874
  requireRelationTarget        I:5861-5923  -> I:6068 on (not found :6110-6114, archived :6116-6122)
  editCompanyClause            I:5926       -> I:6133
  columnAssignments            I:5934-5957  -> I:6141
  updateRecord                 I:5959-5984  -> I:6166
  lockLifecycleRecord          I:6099       -> I:6309-6321
  assertNoActiveDependents     I:6113-6139  -> I:6323 on
  update branch, no relations  I:12244-12252 -> I:12474-12482 (also :12508, :12521)
  createChanges, updateChanges I:12953, :13002 -> I:13183, :13232
  auditFieldId                 I:13055-13060 -> I:13285-13290
  create-only parser rule      gateway:2672-2679 -> gateway:2930-2938
  relations key agreement      gateway:2712-2714 -> gateway:2978
  confirmation enforced        gateway:727-738   -> gateway:849-861
  grant bound to revision      gateway:693       -> gateway:824 (issue), :884 (check)
  confirmation enum            schemas.ts:2839   -> packages/canonical-model/src/schemas.ts:2889
  operation rung table         reader-rungs.ts:251 -> packages/canonical-model/src/reader-rungs.ts:272
ADR-0052 §4 on the branch was "corrected" to I:12244-12252 in this amend; that is stale again (I:12474-12482).
Hold as cited: record-type.ts:365; approval.ts:159-164, :233-241; link.ts:67, :217-225.
Wrong on main now, a lane can settle each:
- "The highest operation rung is 44" (note §3.6, packet record): main has 92 (line-stock.ts:27), 103
  (linked-step.ts:15) and 104 (time-clock.ts:33). Provisional 95 is below the top; the renumber script settles it.
- "Shard 60 ... main has 58 and 59" (note §5, §6): packet records on main say 60, 61, 63 and 64 exist and 62,
  once reserved for this lane, was taken by X14-SIGN-4A1 (docs/execution/packets/PARTS-FROM-STOCK-1.md:81,
  X14-SIGN-4A1.md:55). I did not read ci.yml itself.
- The contact re-check cited as 0116:187-190 was replaced: the live functions are contact_recipient and
  contact_live_grant in db/migrations/0130_contract_signatures.sql:229-262 and :266-290 (earlier replaced in
  0128). They cover four purposes: view, decide, submitFiles, sign (0130:238-239). The S2 count must count all
  four, and note that a signed grant stays live for its receipt page (0130:264-265), so "open signing link" is
  not always the right noun. contact_outstanding_grants was also replaced (0128:420).
- booking.ts:264-292 is now :270-297; booking.ts:61 (44) is now :63.

------------------------------------------------------------------------
NOT VERIFIED
------------------------------------------------------------------------
- Nothing was run. Every finding is by reading.
- Not re-located on current main (verified on 064a24fb0 in the first confirm, not re-read now): custody.ts,
  quantity-entry.ts, custody-capability-executor.ts, open-item-capability-executor.ts:1388-1424,
  compiler conformance.ts and storage.ts, module-storage-materializer.ts:1509-1515, move-approval.ts:377-411,
  formula-validation-bindings.ts:171-205, trust/contracts.ts:118-123, 0116 and 0127 line numbers, 0060.
- Whether a SIGN link dies on a revision bump the way a decide link does. A sign grant is checked against its
  obligation's pointer revision (0130:221-226), not obviously the record's; contact_version_allowed was not read.
  If it survives, "stops working" overstates for a sign link when an unrelated link is set. It still dies when
  the contact link itself changes (0130:281-283).
- The first confirm held S1 on the owner's nod for the ADR-0052 amendment. The note now records it as an
  orchestrator ruling (§7.7, ADR-0052 "AMENDED 2026-12-06"). I treat that as settled and did not re-open it.
- The release verifier's reach (B2): whether it can act only on records it created during verification.
- WORKFLOW and IMPORT channels: no grant mint found by name search; their entry code was not read.
- Whether any release-level check (compiler conformance) could re-check precondition containment on every
  release; none exists for an effect that is not built yet. B1 asks for the run-time read instead.
- web document-editor.ts:3095, :3251 and release-verification-service.ts:2647 were found by search, not read.
- 0119_record_move_approvals.sql pin mechanism (the note also leaves it to S1).
- The collector must match a relation id inside arrays and paths, not only as a whole member value; the note says
  "every member whose value is a relation id". A lane can settle this in S2; C9 should include one such case.
