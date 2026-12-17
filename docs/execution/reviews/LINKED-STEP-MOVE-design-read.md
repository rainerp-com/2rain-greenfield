# LINKED-STEP-MOVE — design read (Mythos 5.2)

```text
BUILD WITH AMENDMENTS (1-17 below; 1, 2 and 6 must be in the note before the build starts).
Not REDESIGN: the frame is sound (same reviewed grant on A, B found by the stored link, one transaction, raise on refusal,
Hand over before the move). But as written §3.4 does not deliver "the same rules as pressing Send out" (1, 2), the claim
"cannot be left behind" has an open door (6), and one statement in the note is wrong on main (§8 "Doors: none new").

Read-only design read of packet LINKED-STEP-MOVE-DESIGN (head 40b2856f4, base origin/main 506750fd6). Nothing was run. Nothing edited.
I = packages/postgres-provider/src/module-runtime-interpreter.ts, G = packages/runtime/src/semantic-operation-gateway.ts,
R = .../linked-step-runner.ts, C = canonical-model/src/linked-step.ts, T = .../trust/postgres-trust-service.ts. All on origin/main.

What I read: the design note LINKED-STEP-MOVE.md, the packet record, LINKED-STEP.md (all, incl. §15), packets/LINKED-STEP-S1.md,
reviews/LINKED-STEP-S1-review.md, -S1-confirm.md and -design-confirm.md. NOT read: reviews/LINKED-STEP-design-read.md
(known only through the note's §14 map), and RENTAL-CUSTOMIZE-GAPS.md (other branch). None of the 17 re-raises an item
those reviews or rulings R1-R5 / D1-D4 already settled; 7, 13 and 15 apply their rulings (R1, D1, the control fixes) to the move.

====================================================================
A. AUTHORITY: can B move without what a person needs by hand?
====================================================================

1. "By the same code" is not true of two functions; specify the whole by-hand press, or extract it.  [blocking]
   §3.4 runs B through prepareMutationOnClient (I:4176) + executeMutationOnClient (I:5418) and says "nothing is re-implemented".
   A by-hand press runs in #executeOperation (I:1780-2681), which does more around those two calls. The derived request must
   state each of these, or the BUILD will invent them:
   a. Guard read set. Guards read links only for queries in authorizedValidationReads (I:4414-4428 -> I:4979-4990). By hand that
      set is computed for the record's own locked company at the request's policy epoch (I:2598-2610, #authorizeValidationReads
      I:2683-2753: query boundary, read permission, company read scope). §3.4 never mentions it. Main has both precedents for
      a derived writer: template lines pass `new Set()` (I:2255); line fill computes the set for its derived writer and passes
      it (I:1585-1599). The note must demand the second.
      Scenario: Send out on Rental order has a rule "Customer is not on hold" (reads Customer through a link). By hand it passes.
      Through the step, with an empty set, the link is "unreadable" (I:4975-4990; totals: I:2795-2796) and the rule refuses every
      time: the delivery can never be completed although Send out works by hand. By reading this fails closed, not open (I did not
      trace the final refusal code); either way it is not "the same rule". #authorizeValidationReads is a private method of the
      interpreter and uses request.definition (validationBindingsFor), so it must be called with B's definition and B's company.
   b. Parent guards. By hand the gateway passes parentGuards built from the catalog (G:1783) and the writer checks them for a
      move (I:5511-5519). §3.4 lists "parent guards (I:5496-5518)" as covered but never says the derived request carries
      parentGuards. linkableMove excludes parentStates only; B may still be a parent-scoped child (M6 constrains A's tree, not B
      having a parent). Scenario: Rental order is a child of Project; Project is Closed, so Send out is refused by hand. A derived
      request built without parentGuards checks nothing and the order moves. Not proven as a bypass (it depends on how the BUILD
      builds the request); it is an omission that decides whether one exists.
   c. Other steps of the by-hand path the two functions do not contain: validateSelectionSources after the write (I:2144-2150);
      translateModuleProviderError around the whole body (I:2388-2397), without which a database-level refusal on B surfaces raw
      (S1 review defect 3 was this same class); the storage-contract checks (I:1926-1941); the progress hook (amendment 2);
      and the gateway's own pre-checks for an operation: lifecycle active (G:1535), precondition admission (G:1557-1583),
      read-back admission (G:1584-1629).
   Amendment: extract one "move body" function used by both the by-hand press and the step (inputs: definition, record id,
   expected revision, company, read set, parent guards), and add an architecture test that the step calls it. List in §3.4 the
   exact inputs of the derived request: parentGuards, authorizedValidationReads, readBackDefinition/selections, editCompany.
   Also correct §8: "export the two generic writer functions (no behaviour change)" understates the work; both are module-private
   and depend on private interpreter members (#quantityGrant, #boundWriteInvariants, #authorizeValidationReads).

2. linkableMove lets through moves that do more than change a state.  [blocking]
   M1 excludes approval, argumentFields, parentStates, linkedSteps. Not excluded:
   a. `progress`. The by-hand path runs platform.progress_floor / progress_apply / progress_undo after the receipt for any
      definition carrying `progress` (I:1865, I:2455-2500). The derived run skips it. Scenario: B's move is bound to progress
      (apply on issue); the linked step moves B and never applies the progress. Silent.
   b. The operation-level bindings main already treats as "not an ordinary move": 0127_customer_link_decisions.sql,
      contact_decision_edge, refuses a move whose operation has any of booking, changeApproval, stagedChangeWriter, custody,
      stockBinding, documentPosting, a formula rule bound to it, or a capability naming its transition. Not all of those need
      refusing here (guards are meant to run), but the design should say which and why, against that list.
   c. A customer-designated Decide move as the target (customerLinks purpose.approveOperationId / declineOperationId,
      packages/customization/src/customer-link.ts). It is an active, humanRequired, approval-free, argument-free transition, so
      linkableMove admits it. A staff completion on A would then "Approve" B in the customer's place, and the customer's open
      decision is refused afterwards (0127 contact_decide pins from-state). Whether staff may press that move by hand I did not
      establish; refuse it as a target until the owner rules.
   Amendment: extend linkableMove (a-c) with one sentence each; add a compile control per exclusion.

3. Review-time permission: one combined eligibility call cannot produce the promised line.
   §3.1 replaces previewTaskEligibility(view,[A]) at G:1161 with [A's move, B's move] and promises "ineligible for B's move ->
   line `permission`, no token". G:1156-1164 throws SemanticOperationPolicyDeniedError(A's operation) for the whole review when
   the call is not `eligible`; previewTaskEligibility returns one word for the list (G:1318-1329). A person who may complete
   deliveries but not send out orders gets "denied" on Complete, not "You can't send out Rental orders."
   Amendment: two calls; B's result becomes a line. Also state the decision inputs at confirm exactly as the by-hand press makes
   them (boundary: kind semanticOperationPolicyInput with B's input, G:1486-1497; permission: kind
   registeredSemanticOperationPolicyInput with {legalEntityId}, G:1726-1736), since policy may read them.

4. Company scope rests on one argument; add the explicit compare S1 has.
   §3.3 authorizes "with the company it read from B's row"; §3.4 sets editCompany = the company A's UPDATE returned; §10 says a
   company control is not needed because "the UPDATE's company predicate refuses (I:6233)". That predicate is
   approvalCompanyPredicate(entity, input.editCompany, values); every guard, prior read and parent check takes the same argument
   (I:4322, I:4363, I:5518, I:6133-6138). If the derived input omits editCompany, I expect no company predicate at all (its body
   is in move-approval.ts, which I did not open). S1 could skip its company control only because booking_apply checks companies
   itself (0126:75-79); a move has no engine behind it.
   Amendment: an explicit `B.company === company A's UPDATE returned` compare before the writer, raising `unavailable`
   (as R does for the booking, "Company match" block), and a control that drops it.

5. Reading B at review. S1 reads B through a definer that requires B's owner read permission (0132 booking_linked_state). The
   move step reads B's state with the module role (extended readLinkedRecord) and, for "already Out", who/when from
   trust_business_change_documents, whose SELECT policy is tenant-wide for any principal (0006, policy
   trust_business_change_documents_select_trusted_context). The note sets no read rule for these lines.
   Amendment: the review line shows B's state, number, who and when only under the viewer's read of B in B's company;
   otherwise "a rental order you cannot see" and no token (S1 §4 rule).

====================================================================
B. ATOMICITY, HALF STATES, ORDER, REPLAY, RACES
====================================================================

6. "Delivery completed, order still Reserved cannot be left behind" is false through the customer Decide door, unless the
   compiler refuses the combination (I found no such refusal).  [blocking until pinned]
   0127 contact_decide moves a record with its own UPDATE, writes its own trust rows, and runs no linked step. Its admission
   (contact_decision_edge) does not look at linkedSteps (transition) or effect.linkedSteps (operation). `git log -S` on main
   shows contact_decision_edge only in that one migration and nowhere in packages/ or apps/. C and linked-step-admission.ts,
   read in full, carry no rule about customer links, and the S1 packet's changed paths touch no customer-link file. I did not
   search the rest of the compiler.
   Scenario: the owner makes "Complete" on Delivery a customer Approve move ("customer confirms delivery") and also puts the
   linked step on it. The customer approves on the link: Delivery is Completed, the order stays Reserved, the unit is not
   handed over, and nobody reviewed anything. This exists for S1 today; this packet adds the order.
   Also §8 "Doors: none new" is wrong for the same reason: this door never meets requiresIssueReview.
   Amendment: refuse both ways (compiler: a move with a linked step cannot be a Decide move; definer: contact_decision_edge
   refuses a transition or operation carrying linked steps), with a control. Also check capability operations that declare
   effect.moves on the same edge as a stepped move (record-state-move.ts allows a declared capability move on an unapproved
   edge): same half state, different writer. Either refuse at compile or say so in §0 and the preview sentence.

7. Already-moved branch: nothing holds B. §6 compares id, revision and state and writes the join row; no lock, no engine call.
   A by-hand move of B (Out -> Returned) can commit between the compare and A's commit; A's history then says "RO-104 was
   already Out" about an order that is Returned. S1 had the same hole and narrowed it by re-reading inside the join definer
   (S1 fix 3; that re-read in 0132 takes no lock either). With several deliveries per order this branch is the common path,
   not an edge: the first completion moves the order, every later one is `alreadyMoved`.
   Amendment: record_linked_move_run takes B's row FOR SHARE and re-checks state and revision inside the definer; a refusal maps
   to `stale`. Lock order stays A then B. Add this race to M-T10.

8. Fixed order A -> Hand over -> B's move: correct as far as I checked. booking_apply (live body is 0126; `git log -S` shows no
   later migration defining it) raises booking.staleOwnerRevision when the owner's revision differs (0126:109-112) and locks
   the endpoints first (0126:63-74). In the 0126 file the only statements naming north_star_module are two SELECTs of the
   owner's revision; its UPDATEs are on booking tables. 0129 and 0135 add read-only definers; 0137 adds a trigger on
   booking_commitments only. Not opened: 0131, 0059 (the fulfilment writer the start command reaches) and any trigger on the
   booking tables from earlier migrations. If any of those writes the owner row, every combined confirm would refuse as stale;
   M-T2 would show it at once. Two notes:
   (a) the hand-over branch locks the policy epoch and compares it (0126:80-81); a move-only step locks nothing, so "at A's
   epoch" is a compare of two unlocked reads. Take platform.lock_current_policy_epoch (I:6433-6443) in the step.
   (b) An owner rule on A's Complete that requires "order is Out" can never pass (A's guard runs before B moves); it
   announces itself, but say it in the preview.

9. Replay and retry: sound as written (receipt before any work, T executeIdempotentAcceptedMutation). The note ties the
   deadlock retry to request-context.ts:76-89; T calls withIdempotentRecordWrite (record-writer-transaction.ts), which I did
   not open, so that link is untraced. State that B's child ids and outbox deduplication key are minted inside the closure and
   differ from A's (trust_outbox deduplication_key is unique, 0006).

====================================================================
C. REVISION BUMPS THAT KILL THINGS ON B SILENTLY
====================================================================

10. This is the first linked step that bumps B's revision (Hand over never writes the owner row; the move does, I:6229). The
    note does not mention what is bound to B's revision or state. On main:
    - Customer Decide: contact_decide pins the from-state in its UPDATE and requires
      document_generated_allowed(..., true) "with revision verification on" (0127).
    - Customer Sign: the sign writer requires the same call, commented "R6: the record's terms still match", and staff see a
      `changed_since` flag from it (0130_contract_signatures.sql, lines ~905 and ~985 of the file).
    - Staff approvals: a move approval is "a decision on the current revision image" (I:4339-4346).
    - Every booking command on B carries expectedOwnerRevision (0126:112).
    Scenario: the rental contract is out for signature while the order is Reserved. The driver completes the delivery; the
    order moves to Out; the customer's signing link now refuses, and the driver was never on the order's page to see a pending
    signature. By hand the same bump happens, but on B's page.
    Proven by reading: a Decide link whose approve or decline move starts from B's from-state refuses after the step, because
    contact_decide's UPDATE pins the from-state (0127); the customer gets the generic refusal.
    Not traced: the body of document_module_generated_allowed (what "verify revision" compares); so for Sign, and for a Decide
    from another state, "the link dies" is by the function's name, comment and callers, not by its body.
    Amendment: the review reads B's open sign obligations, open decide grants and pending approvals and shows a line ("RO-104 is
    waiting for the customer's signature; sending it out ends that request"). New owner question MQ6: refuse, or warn and go on.
    Record the answer in the preview sentence. Add a test either way.

====================================================================
D. REFUSAL WORDING
====================================================================

11. The refusal table uses reasons that do not exist and a message the error cannot carry. `wrongState` and `rule` are not in
    LINKED_STEP_REFUSALS (C), and LinkedStepRefusalError.details holds reason, stepId, engineCode only (R:43-59), so "the
    rule's own message, prefixed RO-104 can't be sent out:" has no carrier. Add both to §8 (C, R, web message map).
12. No default row. Codes the by-hand path can raise and the table does not map: MODULE_OPERATION_PRECONDITION_UNSUPPORTED
    (I:5058-5063), MODULE_RECORD_NOT_FOUND (I:4324-4326), CAPABILITY_MOVE_UNDECLARED (record-state-move.ts), parent-guard and
    write-invariant refusals, translated provider errors. Amendment: anything unmapped raises `refused` with the by-hand code
    kept in details; never returns.
13. Dead end with no way forward. `alreadyMoved` covers only the exact to-state. Scenario: the order was sent out by hand and
    has since been Returned; the forgotten delivery work order can now never be completed ("RO-104 is Returned; it can't be
    moved to Out"), and the sentence gives the person nothing to do. S1 ruling D1 required a way forward in such a sentence.
    Amendment: the wrongState sentence names what the person can do; ask the owner (MQ7) whether an owner-listed set of
    "later" states also counts as done in a later slice.
14. A denied attempt leaves evidence on A only ("nothing on B"). Put stepId, reason and B's operation in A's non-accepted
    attempt so a refused Send out is findable.

====================================================================
E. CONTROLS: would they turn red?
====================================================================

15. - 1 atomic: yes, if the mutant returns and the refusal is a logical one (guard or precondition), not a database error
      (an aborted transaction cannot commit a half state). Say so; S1's first version died for the wrong reason.
    - 2 permission: yes, with the revoke-after-review half of M-T7.
    - 3 epoch: probably not buildable, and not silent harm. It needs policy to change between two decisions inside one
      transaction, and if the new epoch also allows there is nothing wrong to observe. Replace with an epoch-lock assertion
      (amendment 8a) or drop it.
    - 4 own-rules: "skips prepareMutationOnClient" is too coarse; the UPDATE's own from-state pin still catches wrong state.
      It needs a guard in the fixture. Add two sharper controls: empty guard read set (1a) and empty parent guards (1b).
    - 5 reviewed: two mutants in one ("or"). Split, as the S1 review asked for the permission control.
    - 6 found-by-link: the S1 record says the same control was not built because it needs a token only the in-process HMAC key
      can mint. It will not be built here either unless the packet adds a test signer. Decide now; do not list it as planned.
    - 7 audit-b, 8 approval-refused: yes.
    - Missing: company compare (4), Decide door (6), progress exclusion (2a), already-moved lock (7).
    "Company announces itself" in §10 is not established (amendment 4).

====================================================================
F. ONE-WAY DOORS
====================================================================

16. D2 is understated. T's class contract is "Successful evidence has no public standalone writer" (class comment above
    PostgresTrustService). appendLinkedAcceptedChange(client, ...) is exactly that: any caller holding a client could write a
    SUCCEEDED invocation and change document for any action and record. Amendment: no new public method; let the mutate
    callback of executeIdempotentAcceptedMutation return extra accepted commands that persistAcceptedEvidence writes beside the
    parent, bound to the parent's request. The table shape itself allows it: no uniqueness on request_id, one change document
    per invocation, RLS insert requires the current request and principal (0006) - verified.
    Also a door: "who and when" for already-moved read back from change documents by field id. Writers differ: contact_decide
    writes a sanitized field id and the customer contact's account as the actor (0127), so the line could name a customer
    contact as staff, or find nothing. Take "when" from the transition occurrence, and "who" only when it is a staff account.
    Smaller doors, fine as designed: operationKind absent = hand-over; the `.move` step id suffix (matches the id pattern in C);
    sibling table linked_move_runs.

====================================================================
G. SLICE PLAN
====================================================================

17. MOVE-S1 is not the "smallest useful" slice it is called. It contains: the extraction in amendment 1 (the by-hand body is a
    600-line closure), a gateway change, new trust evidence shape, a table with two definers and RLS, a schema change behind a
    rung, six admission rules, apply/render, web lines, the witness, twelve PostgreSQL tests and ten or more controls, all on
    Critical paths. Split:
    - MOVE-S1a: a move step alone (CompiledLinkedSteps stays max(1)); amendments 1-7, 10-16. This is where the authority risk is.
    - MOVE-S1b: one hand-over step and one move step on the same link (max(2), M5, fixed order, M-T2/M-T8). Small once S1a is in.
    The rental owner needs S1b for the stated goal (unit and order both Out), so S1a alone does not close gap item 6; say that.

====================================================================
CHECKED AND FOUND SOUND
====================================================================

- Approval rules. A target move that declares an approval is refused at compile (M2), and if one slipped through, the single
  state writer's check refuses it unless this transaction consumed a decision (record-state-move.ts, approved-edge loop,
  called at I:6244). No path moves an approved edge without its approval.
- Someone moves the order by hand between review and confirm, `move` branch. The writer re-reads B FOR UPDATE and compares the
  revision (I:4313-4338), and the UPDATE pins id, revision, from-state, not archived (I:6230-6233). It lands as `stale`; nothing
  is written. With a hand-over step first, the engine refuses earlier on the owner revision (0126:112).
- Forgery and widening. The reviewed values are HMAC-bound to principal, release, fence, operation, record and revision
  (G:813-844, G:877-895); an ordinary grant is refused at the chokepoint (G:811); only UI can review (G:623, G:1157) and
  confirm (the LINKED_STEP_CHANNELS check in R prepareLinkedSteps). B comes from A's stored link and is only compared with
  the token.
- Old readers. CompiledLinkedStep is a strict object and both arrays are max(1) on main (C), so a runtime without the new rung
  fails closed on `operationKind` and on a second step.
- Trust table shape for a child invocation: no uniqueness on request_id; one change document, event and outbox row per
  invocation; insert policies require the current request and principal (0006). The shape works; the writer does not (16).
- Waiting stock slips: requireNothingWaiting runs inside prepareMutationOnClient (I:4198-4216) and takes its company from
  editCompany, so it applies to B's move as by hand, given amendment 4.
- Sibling join table rather than widening linked_step_runs: right; that table has booking_id NOT NULL with a foreign key and a
  two-value outcome check (0132).
- Witness plan (ordinary grant throws; empty link gives no token; never moves a B): adequate.

====================================================================
CITATIONS
====================================================================

Verified by line on origin/main: G:537, G:623, G:811, G:841, G:858-920, G:900, G:1137-1188, G:1161, G:1173-1187, G:1283-1325,
G:1726-1737, G:1744-1762 (G:1760), G:1776-1790; I:1436-1441, I:1869-1880, I:2400-2422, I:4176, I:4198-4216, I:4333-4338,
I:4339-4369, I:4411-4428, I:5064-5068, I:5151, I:5418, I:5496-5518, I:6205-6275, I:6226-6235, I:6229, I:6233, I:6244, I:6262;
0126:63-74, 0126:109-112; request-context.ts:76-89.
Off by one: I:4407 is the comment; the precondition call is I:4408.
Content verified, line numbers not checked (files printed without numbers): all R citations, all C citations,
lifecycle.ts:185-203 and :198, apply/linked-step.ts:30/66-70/84, linked-step-admission.ts:25-102, T:218-253/619/712/788/838,
0132:93-112 and :152, record-state-move.ts:83. 0006: the two "lines N-M of the CREATE TABLE" citations are loose but the
facts hold (change documents unique per invocation; invocations have no uniqueness on request); 0006:668 (grant to the
runtime role) exists near the end.
Not checked: patch.ts:369-385, surface-runtime.ts:6215, release-verification-service.ts:2626,
record-creation-occurrences.ts:53-81, 0056:18-37, serving-gateways.ts wiring, the gap audit on the other branch.
One claim in the note is wrong on main: §8 "Doors: none new - every door already routes it" (see amendment 6).

====================================================================
BUILD MUST PIN (I could not verify these; do not treat as findings)
====================================================================

- Whether an unreadable guard read refuses (fail closed) in every rule shape, including not(...) (amendment 1a).
- What approvalCompanyPredicate emits when the company is undefined (amendment 4).
- What document_module_generated_allowed compares under verify_revision, and what else on B is revision-bound (amendment 10).
- Whether staff can press a customer-designated Decide move by hand (amendment 2c).
- Whether the compiler already refuses a Decide move that carries linked steps (amendment 6).
- Whether `progress` can be declared on a transition operation at all (amendment 2a); the interpreter treats it generically.
- Whether anything on the hand-over path writes the owner row (0131, 0059 and booking-table triggers were not opened; amendment 8).

OWNER QUESTIONS TO ADD: MQ6 (open signature/decision/approval on B: refuse or warn), MQ7 (order already past Out: dead end or
done). MQ1, MQ2, MQ4, MQ5: agree with the recommendations. MQ3: agree, with amendment 16 on where who/when comes from.
```

## Orchestrator ruling (2026-12-10)
BUILD WITH AMENDMENTS accepted: all 17 folded into the note (1, 2, 6 before any code). To go faster, no confirm read of the amended note: the same lane amends then builds S1, and the Critical code review checks every amendment.
