VERDICT: BUILD WITH AMENDMENTS  (9 numbered, A1-A9. Slice 1 is buildable now once A3, A4, A5 and A6 are written into
its scope and the owner has nodded the ADR-0052 amendment. A1 and A2 must be in the note before S2 starts, A9 before
S3. No REDESIGN.)

Confirming read of origin/packet/LINK-SET-LATER-DESIGN tip 3f64c708e (rev-parse verified), against origin/main
064a24fb0 (#208 merged; #205 CUSTOMIZE-LINK-LATER still NOT on main). Read-only, from git archive in
/tmp/claude-1000/mythos-work/lsl-confirm. NOTHING WAS EXECUTED (no pnpm, no tests, no database). The one command
that touched the shared repo was `git fetch origin`, which updated remote-tracking refs only (no checkout, no edit).
The amend is a real rewrite: 355 changed lines between a4bd0eb4e and 3f64c708e in the note. The branch's
docs/execution/reviews/LINK-SET-LATER-design-read.md carries the same P1-P9 / W1-W8 as the result file.
"note" = docs/design-notes/LINK-SET-LATER.md at the tip. I = packages/postgres-provider/src/module-runtime-interpreter.ts.
gateway = packages/runtime/src/semantic-operation-gateway.ts. All code lines below are origin/main.

Short answer: the amend is mostly real, not a restatement. Seven of nine production closures change the writer
sequence, the slice order or the controls in a way a test can catch. Two are only partly closed (P2, P5), and the
amend's own new choice for sign links ("a person confirms" instead of "refuse") is not enforced anywhere a server
would check it. That is the main new harm (A1).

------------------------------------------------------------------------
P1-P9: CLOSED OR OPEN
------------------------------------------------------------------------
P1  CLOSED, one gap (A6).
    Where: note §2 step 2, §3.1, §3.5 row "Approval rule in force", §7.4, control C8.
    C8 would turn red: remove the refusal and a set on an Approved order under an "edits need approval" rule
    succeeds. Code basis holds: gate only for updateRecordEffect (I:4204-4208); approval is attached to the
    type's update operation (packages/customization/src/apply/approval.ts:159-164, :233-241).
    Gap: the rule lives on the UPDATE operation's definition, not on the type and not on the set operation. The
    note says "reads the type's changeApproval" without saying how the set writer finds it. See A6.

P2  PARTLY OPEN (A2).
    Where: note §4 (deny by default, collector, architecture test), §5 S2/S3, controls C9, C10.
    Real: deny by default, "unclassified means no operation", S3 emits only after S2. C10 would turn red.
    Not real:
    - §9 says rows were added for "progress and line fill". §4 has no such rows.
    - C9 names no detection mechanism. On main, 43 files under packages/canonical-model/src name a relation,
      under different key names (holderRelationId, kindRelationId custody.ts:229-230; contactRelationId
      db/migrations/0127_customer_link_decisions.sql:77; sourceRelation, lineParentRelation I:5659-5665;
      ownerRelationId quantity-entry.ts:162-166; watchedRelationIds I:4400). A hand-kept list of kinds would
      stay green when a new kind arrives. As written C9 can not be trusted to turn red.
    - "Refuse once posted rows exist" (custody, conversions) is a runtime check, but S3 emits nothing for a link
      classified "refuse". Either the link never gets a Set control (then the §3.5 sentence "Holder can't change
      after custody has been posted" is unreachable) or it gets one with a runtime guard (then no control covers
      that guard). The note says both.

P3  CLOSED, one wording gap (A5).
    Where: note §2 step 3, §3.3 (a)-(d), §3.5 one-sentence row, control C11, §8 (create gap owed, stated).
    C11 would turn red. A reader permission and company scope per target do exist to check against
    (formula-validation-bindings.ts:204-206 readPermission, legalEntityScope), so this is buildable.
    Gap: step 3 says requireRelationTarget is used "unchanged". Unchanged it answers archived with
    MODULE_RELATION_VIOLATION (I:5909-5914) and unknown with MODULE_RELATION_TARGET_NOT_FOUND (I:5903-5907).
    §3.3(d) promises one sentence for all four cases. No control asserts archived and no-grant give the same
    failure as unknown (C1 covers unknown vs other-company only).

P4  CLOSED, one gap (A6).
    Where: note §2 step 4, §4 "Validation rules" row, control C12. C12 would turn red.
    Gap: rules are bound per operation (boundOperationIds, I:4390-4403), with a relation watch list
    (watchedRelationIds, I:4400-4401) that is only consulted for input.relations, which is empty off create.
    The note does not say how the type's rules reach the set operation. Precedent exists: a move with
    arguments pulls in the update operation's rules (I:4375-4389). See A6.

P5  PARTLY OPEN (A1). This is the amend's new harm.
    Where: note §4 sign-link row, §3.5 "Open sign link", §7.6, §5 S2 (function + migration), control C13.
    Real: the row now states the true behaviour (db/migrations/0116_customer_link_views.sql:187-190, :55); the
    new non-locking count function and its migration are placed in S2; lock order is stated and is right
    (decide: contact account, grant, then record, 0127:203-221; a plain read after the record lock can not
    deadlock, and a racing decide re-reads and refuses, 0127:222-227).
    Not real: the confirmation. See A1. C13 checks that a sentence appears; it does not check that a write
    without a person's confirmation is refused.
    Also stale: §9 says the migration is "in S4"; §3.6 and §5 say S2. §9 calls the confirm choice an owner
    decision; §7.6 says "Owner to confirm".

P6  PARTLY CLOSED: the consequence is stated, the disclosure is not written, one case missing (A1b).
    Where: note §4 billing row, controls C14, C15. Code holds
    (packages/postgres-provider/src/open-item-capability-executor.ts:1388-1393, :1424).
    C14 and C15 are positive cases ("the picker says X"), not mutations; neither names what is removed to make
    it red. The sentence they would assert is not in §3.5, and §4 has no row for pending approvals (that
    consequence appears only in §9 and C15). See A8.
    Missing: the same revision bump also kills an open customer SIGNING link, whichever link is changed.
    Not checked by me: how the picker finds "a drafted invoice built from this record". The reader I saw,
    platform.open_item_supplied_of (:1420), is keyed by the invoice header, not by the source record. If no
    by-source reader exists, C14's disclosure needs a new read (possibly storage); say so in S4.

P7  CLOSED.
    Where: note §2 step 3, §3.5 "A Site can't be linked to itself", control C16 (would turn red).
    Cycles are allowed and the archive refusal is to name the blocking record (I:6133-6138 today names only
    the relation). §9 puts that wording in "S3"; §5 has no slice for it. Put it in S4.
    One caveat to state: "Clear undoes it" is false while set is refused (approval states, terminal
    precondition). Not a blocker.

P8  CLOSED for refuse-type guards, OPEN for the confirm (A1).
    Where: note §5. Writer and its refusals S1 (fixture operation only, no surface); registry and count S2;
    Customize emission S3; record page S4. No tenant release can carry the operation before S3.
    But S3 emits the operation one slice before S4 builds the picker that asks the person to confirm. Between
    S3 and S4, and for every non-picker caller forever, the sign-link confirm does not exist.

P9  (a) CLOSED in text, control too weak (A3). Step 5 now carries editCompanyClause (as I:5980).
    (b) CLOSED. Guarded like I:4067-4069 and I:5073-5077; shared type has no company predicate; a shared source
        can link only to a shared target (packages/compiler/src/conformance.ts:2895-2916).
    (c) CLOSED. Reason text dropped; shape confirmed (packages/platform-runtime/src/trust/contracts.ts:118-123).

Wording W1-W8: W1, W3, W4, W6, W7, W8 are folded in the body. W2 has two leftovers and W5 one (see citations).

------------------------------------------------------------------------
AMENDMENTS (numbered; what must change before the slice named)
------------------------------------------------------------------------
A1. The sign-link "a person confirms" is a sentence, not a guard. NEW HARM from the amend. Before S2
    (part (b) changes what the S2 count function is keyed on).
    Where: note §2 ("exactly three inputs"), §3.1 ("Confirmation: none by default"), §3.5, §7.6, C13.
    What exists: confirmation is a fixed property of an operation, 'none' or 'humanRequired'
    (packages/canonical-model/src/schemas.ts:2839). The gateway enforces it for every caller: with 'none' it
    takes no confirmation at all (gateway:727-733); with 'humanRequired' it refuses a call that carries no
    signed confirmation (gateway:735-738). UI, agent, workflow and import all enter through that gateway
    (I:4175-4177).
    What the note builds: an operation with three inputs and default confirmation 'none', plus a picker
    sentence in S4. Nothing the server checks.
    Scenario: a quote is out for the customer's signature. An agent, a workflow, the AI, or a person posting
    straight to the operation changes Customer contact. The customer's link dies and no person confirmed. Also
    an owner (or the drafter in S5) can leave the option on "none", because §3.1 makes it a choice.
    Against the owner ruling: a person confirms anything that changes signed documents.
    Amend:
    (a) A set operation for a link that any customer link names as recipient (recipientScope,
        packages/compiler/src/documents.ts:41; contactRelationId, 0127:77) is compiled 'humanRequired'. Customize
        can not lower it, and the drafter can not propose lowering it. Simplest safe rule: every set operation is
        'humanRequired' (archive already is, packages/customization/src/apply/record-type.ts:365), because of (b).
    (b) Any set on a record with an open DECIDE link kills that link, whichever link is changed: decide checks
        the document with revision verification on (0127:237), the header record is the single pinned source row
        (db/migrations/0060_generated_document_sources.sql:146-150), and its revision is compared (:192-194).
        Step 5 bumps the revision. So the open-link count and the confirm sentence must run for EVERY set on a
        record type that has a customer link, not only for the contact link. (An ordinary field edit has the
        same effect today; this design should not add a second silent path.) Add this to the P6 list.
    (c) Control: emit the operation with confirmation 'none', post with no confirmation, expect refusal. And:
        open decide link on the record, change an unrelated link, expect the count sentence.
    (d) State what happens when the count changes between the picker and the write (the confirmation is bound
        to expectedRevision, gateway:693, so a changed record refuses; a newly issued link does not change the
        revision: say whether that matters).

A2. Close P2 properly. Before S2.
    (a) Add the progress and line-fill rows §9 claims, or remove the claim.
    (b) Name how the collector finds references. It must be structural (every member of the release whose value
        is a relation id, found by walking the compiled release against the set of relation ids), not a list of
        kinds, or C9 can not turn red. The control then is: add a new declaration that names a relation under a
        new key, and no operation is emitted.
    (c) Pick one for custody and conversions: "never emitted" (drop the runtime sentence) or "emitted with a
        runtime posted-rows guard" (add the third class to S2/S3 and a control that removes the guard).
        Sign links already are a third class ("confirm"); §4 and §5 S3 speak of two.

A3. C17 probably can not turn red, and the owner-row selection is unstated. In S1.
    Step 2 already authorises the actor for the record's stored company, so dropping the step-5 predicate
    changes nothing a one-row test can see. The predicate matters because a record id can exist in two
    companies (I:3969-3981). The control must be: the same record id in company 1 and company 2, actor for
    company 1 only, set on it, and company 2's row is unchanged (column and revision).
    Also say which readRecordCompany mode the set writer uses (pinned by the request's record company like
    update, I:3986-3989, with the actor still authorised for the returned owner). Note that lockLifecycleRecord
    (I:6099-6110) locks by id only.

A4. A posted or terminal record must refuse, with a control. Text in S1, emission check in S3.
    Where: note §4 "Posted / approved documents": "the new effect must emit the same precondition (build
    requirement)". There is no control in C1-C17. The check at I:4239 reads the operation's OWN precondition,
    so a set operation emitted without one changes a link on a posted document with no refusal.
    Amend: apply refuses to emit a set operation whose precondition does not CONTAIN the type's update
    operation's precondition (the business's own "only while Draft" condition, note §2 step 4, is added on top
    of it, never instead of it). Controls: emit without it, then a set on a record in a terminal state must
    refuse (S1 fixture); and S3 apply test "set operation precondition includes the update precondition".

A5. One failure for all four target cases. In S1.
    Step 3 must not use requireRelationTarget "unchanged" for the answer: archived gives a different code
    (I:5909-5914). Map archived, unknown, other-company and no-grant to one code, subject and message, and
    extend C1/C11 to assert all four are byte-identical.

A6. Say how later-added rules reach the set operation. In S1.
    The approval rule (approval.ts:233) and validation rules (I:4390-4403) are attached to operations. A
    business that adds "edits need approval" or a new rule AFTER link setting was enabled must be covered
    without re-enabling. State: the set writer reads them at run time from the type's active update operation
    in the pinned release (the way I:4380-4388 does), not from a copy made at emission. Add the variant to C8
    and C12: rule added in a later release than the operation.

A7. The packet record contradicts the note. Before anyone builds from it.
    docs/execution/packets/LINK-SET-LATER-DESIGN.md on the branch:
    line 8 cites gateway :2671, :2712 while the note cites :2672-2679, :2690;
    line 10 still offers "a second-person approval" (removed by P1);
    line 11 still says "refuse while in flight (open sign invitation ...)" (now confirm);
    line 14 still lists the OLD slice order (S2 Customize, S3 picker, S4 guards) and "seven expected-red controls";
    line 15 item 6 still says "refuse, not auto-withdraw, an open sign link".
    A builder who reads the record first builds the order P8 forbade.

A8. Leftover wording in the note.
    - §9 P5 "platform migration in S4" should read S2. §9 P7 "S3 wording" should read S4.
    - §7.6 "Owner to confirm" versus §9 "Decision (owner, §7.6)": say which. It is a STOP item with the ADR nod.
    - §1 "link.ts:64-69 on main-side numbering": on main those lines are checkCreateTimeLinks, not the sentence.
      The sentence exists only on PR #205 at link.ts:67. Cite that alone.
    - §1 gateway ":2690 (relations bound to the effect)" is a comment; the check is :2712-2714.
    - §1 "module-storage-materializer.ts:1526" is inside the relax-not-null branch. The plain place that shows
      relation columns are kept apart from field columns is I:5647-5651.
    - §5 S1 says "storage-free" and also "rung 95 provisional": say S1 claims the operation-ladder rung.
    - §2 "link.ts:216-225 (PR #205), not re-verified": verify or drop before S4.
    - §9 claims things the body does not contain. P4, P6 and W5 each say "the picker says so"; §3.5 has no
      sentence for values not recomputed, for a draft invoice that must be re-drafted, for a pending approval
      that is lost, or for stored document versions keeping the old contact. P2 promises a "plain Customize
      sentence" for an unclassified link that is never written out. §3.5 says "1 open signing link for this
      Site"; §9 says "for Acme". Write the sentences into §3.5 so C14/C15 have something to assert.

A9. Line tables and built-in types are still unanswered. Before S3.
    - Note §8 lists line-table links as owed, but §0 says "every optional link on every tenant record type" and
      §5 S3 does not say enableLinkSetting refuses an optional link that ALREADY exists on a line table. A line's
      approval states and editable states are its header's (packages/postgres-provider/src/move-approval.ts
      :377-411; parent guard I:5852-5858), and writer steps 1-6 carry no header check. Amend: S3 refuses to emit
      for a link whose source is a line table, with a control, until a slice adds the header guard. I did not
      read how line updates are guarded today beyond those two places.
    - The first read's GENERICITY question, whether enableLinkSetting covers optional links on BUILT-IN record
      types, is not answered anywhere in the note. Say no (tenant types only) or classify them under A2.

------------------------------------------------------------------------
NEW-HARM SWEEP (what I looked for)
------------------------------------------------------------------------
- Approval bypass by an owner or the drafter: closed by P1 for change approval, subject to A6. Move approvals
  are safe by reading: a move needs a decision on the current revision (I:4178-4201), and a set bumps the
  revision, so a decided move must be re-approved. It fails closed; C15 discloses it.
- Business validation bypass: closed by P4, subject to A6.
- Signed document changing without a person confirming: OPEN, A1.
- Money changing without a person confirming: none found. Billing customer must be a required link
  (packages/compiler/src/billing.ts:354-360), so it is out of reach; supplied invoice lines fail closed at
  issue (open-item-capability-executor.ts:1388-1393). No posted amount is rewritten by a set.
- Posted record changed: depends on a precondition nobody tests. A4.
- Cycles: allowed on purpose, undone by Clear; self link refused (C16). Acceptable.
- Cross-company link: not reachable. Target lookup is scoped to the stored company (I:5878-5886) and the
  foreign key carries the company for company-owned pairs (packages/compiler/src/storage.ts:1346-1361).
  Remaining weakness is only the control (A3).
- Slice order: refuse-type guards precede emission. The confirm does not (A1).
- Drafter (S5): the note does not say the drafter's "let people set X later" passes the same apply checks and
  can not choose confirmation 'none' on a recipient link. Covered if A1(a) is a compile rule, not an option.

------------------------------------------------------------------------
CITATIONS RE-VERIFIED ON origin/main 064a24fb0
------------------------------------------------------------------------
Hold as cited: I:3955, :3982, :3993, :4068, :4203-4208, :4239, :5073, :5095-5126, :5669-5690, :5861-5923,
:5878-5886, :5902-5908, :5909-5914, :5926, :5934-5957, :5959-5984, :6099, :6113-6139, :12953, :12987-12998,
:13002-13020, :13055-13060; gateway :2672-2679; approval.ts:159-164, :233-241; materializer :1509-1515;
0116:55, :90-100, :187-190, :500-517 (issue-permission filter at :513); 0127:200-221; billing.ts:354-361;
compiler/src/documents.ts:41; booking.ts:61 (44) and :264-292; reader-rungs.ts:186, :251;
quantity-entry.ts:162-166; custody.ts:118-121, :165-171; custody-capability-executor.ts:278-284;
formula-validation-bindings.ts:171-205 (required flag :199); open-item-capability-executor.ts:1388, :1424;
trust/contracts.ts:118-123; conformance.ts:2911-2915; storage.ts:1346-1361; main link.ts:38-43 ("coming soon").
Drifted or wrong: see A7 and A8.
PR #205 not on main: link.ts:67 sentence confirmed on the branch tree only. If #205 merges, re-check link.ts
line numbers; nothing in the interpreter citations depends on it (the only code differences between main and
the branch are under packages/customization, two browser tests and scripts/run-matrix.sh).

------------------------------------------------------------------------
NOT VERIFIED
------------------------------------------------------------------------
- Nothing was run. Every finding is by reading.
- ADR-0052 :202-224 and its stale :3369 citation: not opened.
- "Highest operation rung is 44": I saw booking.ts:61 (44) and the table at reader-rungs.ts:251-292, which has
  about forty entries from other files; I did not read each value.
- A1's fix assumes agent and workflow entries can not mint a confirmation. By a name search, the only callers
  of issueConfirmationGrant outside the gateway are apps/web/src/surface-runtime.ts and
  packages/postgres-provider/src/release-verification-service.ts; I did not read them.
- X5-DOCGEN.md :164, :185: the file is not in this branch's tree; not opened. The first read cited :176,
  :184-186 for the same facts, so one of the two is off.
- link.ts:216-225 on PR #205 (links past the fourth).
- 0119_record_move_approvals.sql pin mechanism (the note also marks it unread).
- Whether a by-source reader for drafted invoices exists (P6 / C14).
- Whether the 24-hour open VIEW links are also affected by a revision bump: view checks with revision
  verification off (0116:153), so I expect not; only decide (0127:237).
- How the update operation's precondition is emitted by Customize (A4 rests on I:4239 reading the operation's
  own precondition, which I did read).
- The ADR-0052 amendment still needs the owner's nod before S1 (note §7.7). That STOP is unchanged.
