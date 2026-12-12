VERDICT: BUILD WITH AMENDMENTS (15, numbered below; each says which slice it must be in the note before)

PLAIN-LANGUAGE SUMMARY (for the owner)
- The three blocks are the right shape and reuse what already exists. Nothing needs redesigning.
- "A move waits for other records" (slices 1-2) is safe to start once four small points are written into the note.
- "A stage some roles do not see" is not yet safe to build as written. I found ways a hidden record would still show:
  a person who is Supervisor in one company would see hidden records in another company where they are only a Mechanic;
  searching or filtering a list by a linked record's name finds a hidden one; time entries, work log, discussions,
  the inbox, approvals and signatures are read by record and are not on the note's list.
- As written, switching the hiding on would also make every existing rule that counts lines refuse for everybody.
- The safety net is incomplete: a part of the system built without the new check would show everything instead of refusing.
- "Show a field by a condition" is honest about what is screen-only. The enforced mode needs a wider test and one refusal.
- Owner answers: Q1, Q2, Q3, Q5, Q6 are safe. Q4 is unsafe as worded. Q7 and Q8 each need one addition.
- All of this is note text plus tests; no new controls beyond the note's own silent-harm list except where a path was missing.

WHAT WAS READ
Branch tip 113a73e8f (note + packet record), checked against origin/main 1875077fb.
The note was written on 506750fd6; LIST-SEARCH-1 merged to main after that (PR #225).
Citation check on current main:
- Q (semantic-query-gateway.ts) and CP (current-policy.ts) line numbers hold: Q:377, 685, 954, 1130-1160, 1357, 1386,
  1434-1442, 1512, 1994, 2088, 2137, 3463; CP:278-329.
- I (module-runtime-interpreter.ts) line numbers are about 6 lines late: 2683->2689, 4577->4583, 4742->4748,
  4812->4818, 4913->4919. Content matches the claims.
- 0087_transition_guard_evidence.sql is the right migration (note is correct, X3 note is stale).
- workflows.ts:191/204, serving-gateways.ts:157 and 227-232, workflow-gateway.ts:275, 0116:222 hold.
- Not re-checked line by line: B, P, K, targets.ts, surface-* citations (lower risk; shapes only).
"Seen" below means I opened the code on main. "Not opened" means found by search only and must be classified by the builder.

================================================================
1. hideStages (priority 1)
================================================================

A1. Union of roles must be per company.  [in the note before S3; changes Q4 and C-b2]
  Seen: current-policy.ts:286-330. Each grant row carries the membership's company (membership.legal_entity_id);
  narrowPermission's union is decided per company of the request.
  Note 3.2 says "any role through which they hold the read grant", 3.1 says "roles are tenant-wide, so the rule holds
  in every company", and 3.3 returns one filter "state NOT IN (hidden ids)" per person.
  Leak: Supervisor in company A + Mechanic in company B sees B's Pre-work jobs.
  Amend: the hidden set is per (company, stage); the filter is "company has a non-excluded granting role OR state not
  hidden". QueryPolicyNarrowingRequest (Q:370-374) carries no company scope today, so say where the companies come from.
  C-b2 gains a two-company row. Global (no-company) grants count everywhere.

A2. Fail closed on the release, not on the composition.  [before S3]
  Seen: the hook is an optional constructor argument. Four construction sites of the query gateway on main:
  serving-gateways.ts:316 (takes it), serving-gateways.ts:735 (fallback, none), workflow-gateway.ts:275 (none),
  release-verification-service.ts:560 (none). 'none' is a legal composition value (serving-gateways.ts:157).
  The rung (C-b3) stops an OLD runtime. Nothing in the note stops a CURRENT runtime whose gateway was built without
  the hook; it would answer unfiltered.
  Amend: the gateway itself refuses any read of a type whose pinned release declares stateReadExclusions when no
  narrowing source was supplied. Add this as a control row (mutation: build a gateway without the hook -> rows returned).
  Also define what "no narrowing for this person" looks like: parsePolicyNarrowing (Q:3463-3496) accepts only
  {filter, filterPlan}, so "returns no narrowing" needs a stated representation, and "contributed vs not" must be
  something the gateway can tell apart.

A3. One presence-keyed site is missing from the presence->contribution change, and it contradicts 3.3.  [before S3]
  Seen: module-runtime-interpreter.ts:2790-2796 and :2816. Once any hook is handed over, #authorizeAggregateRead
  returns false, so every write rule that reads a total is "unreadable" and refuses, for every user
  (G13 fix round 2/3, deliberate). The workflow path has the same switch (workflow-gateway.ts:240).
  The note lists Q:1357, 1386, 1512, 2088 only. Result of wiring S3 as written: all existing G13 total rules and all
  S2 everyIn/noneIn guards refuse for everybody. Loud, not silent, but it blocks work.
  It also conflicts with 3.3 "a guard's own aggregate ... counts all children": G13 B3 says the rule read follows the
  get's narrowing. The note must rule which one wins and say that it amends G13 B3 (see A12).

A4. Read paths missing from 3.3. Each needs a row in the table and in C-b1.  [before S3]
  Seen:
  a. List search through a linked record's name: I:9957-9985 matches on the label join; the target's own filter and
     company apply, the stage rule does not. A mechanic searching Invoices for a hidden Job's title gets the invoice.
     Showing "—" for the label (note's fix) does not stop the match, nor a sort on that column.
     Amend: apply the target's narrowing inside the join, so label, search, sort and group all see nothing.
  b. Searched children: EXISTS at I:9989-10028 (LIST-SEARCH E5).
  c. "Filter by related record": EXISTS at I:10138-10153.
  d. Time entries and work log by record: the gateway checks only the permission of the record's get
     (Q:1548-1602), never the row. The note's table says "through the gateway, none". Same for
     platform.time_my_open_entries (a mechanic clocked into a job that moved back to Pre-work).
  e. Progress dependent reads (Q:1519-1542): permission only.
  f. Write read-back: the operation gateway returns the record DTO from inside the write
     (semantic-operation-gateway.ts:377, 1584-1627), not through the hook. After a move or create into a hidden
     stage it must return nothing.
  g. Approval evidence: move-approval.ts:93, 131, 161, 195 read whole-row images (to_jsonb) of the record and its
     lines. The note lists only the line labels at move-approval-service.ts:190.
  Not opened, must classify (found by search; do not treat as proven leaks):
  h. Discussions and personal inbox (0063, 0066: discussion_notice_readable, personal_inbox_page/entry).
  i. Signatures (0130 signature_record_lines, signature_staff_bundle), staff record links (0123/0125),
     linked_step_runs_for (0132), generated-document receipts and version lists (0048/0060), record templates,
     statements, workflow approval worklist (0043/0046/0070), custody events (0108).
  j. LIST-SEARCH's other sites named in its own control C2: close-match statement, AI shortlist, shell groups.
  k. Booking window / map / calendar when the hidden type is not the list's own type but a record shown on it
     (a booking whose owner Job is hidden). The note keys the refuse/apply branch on "a contributed narrowing for
     that type"; it must be "for any type the read shows" (source, joined label, owner, child).
  l. First-party read models (commercial, fulfillment, receiving, ledger, statements, inventory). 3.2 allows
     hideStages on capability-moved first-party types. Proportionate answer: refuse hideStages on a type served by
     a read model until that read model has a row in the table.
  m. Writes that confirm existence: setting a link to a hidden record's id (must refuse exactly as an unknown id),
     import rehearsal matching an existing hidden row, a unique-value collision with a hidden record, a
     "still in use" refusal on archive. The first two need rows; the last two are residuals to state honestly.

A5. The census (C-b5) is too narrow.  [before S3]
  As written it finds TypeScript functions with a literal "SELECT ... FROM north_star_module.*".
  It misses: (1) SQL functions in db/migrations that read module tables by format() (72 migration files mention the
  schema); (2) readers of side tables keyed by (type, record id) that never touch the module table (A4 h, i);
  (3) table names built by helpers (open-item-detail.ts:38, stock-count-route.ts:1124, grouped-report.ts:114);
  (4) gateway construction sites (A2).
  Amend the census to cover those four. Note 8 says slice 3 touches no Critical path unless attachments move to SQL;
  with A4 h/i it probably does touch db/migrations. Say so.

A6. Slice text.  [before S3]
  "Slice 3b" (calendar and timeline apply the filter) is named in 3.3 and absent from section 7. Until it lands,
  calendar, timeline, progress and booking window must refuse for a narrowed person; state that as the S3 behaviour.
  Lines: "a line read joins its header's state" needs the narrowing to express a parent join; say whether the filter
  kernel can, or that line queries refuse.

A7. Honest residuals to add to section 9 (no new control).  [before S4]
  - A guard that counts hidden children tells a refused person that something they cannot see blocks the move
    (one bit). The note says "never an existence oracle"; that is too strong.
  - A workflow that notifies a role sends what it reads; the hideStages preview should say hiding does not stop a
    workflow the owner wrote from messaging that role.
  - Documents already generated or sent, and the assistant's earlier answers in an open conversation, are not recalled.

Union semantics otherwise: correct and matches narrowPermission. The apply check "at least one role still sees it"
is good; make it per company too.

================================================================
2. guardMove (priority 2)
================================================================

A8. "And others are too" can count a hidden record.  [before S1]
  2.5 reads up to two blockers (ORDER BY number, LIMIT 2) and then decides readability. If the first is readable and
  the second is not, more=true tells the person a second, unreadable blocker exists.
  Amend: apply the person's readability (grant, company, hidden stage) inside the naming query, before the LIMIT;
  "more" counts readable blockers only. If no blocker is readable, the no-name sentence. Add to C-a3.
  Also: the stage word in the sentence is fine (stage names are not secret); the title must come from fields the
  target's get selects.

A9. Say what linkedIn does on an empty link.  [before S1]
  Zero children passes (Q2) but an empty link refuses (TRUE-only, X3 A5, seen I:4987-5000). Both are safe; the
  form must say both, and the no-name sentence for linkedIn should not say "every linked {Child}".

A10. Customer-decision moves.  [before S1]
  Seen: 0127_customer_link_decisions.sql:253 moves a record in SQL and runs no guard. The compiler already refuses a
  guard on such a move (compiler/src/documents.ts:305-317). Add the refusal sentence to 2.3 so the form explains it.

A11. Locks for everyIn / noneIn.  [before S2]
  Seen: the guarded move locks its own row FOR UPDATE (I:4417, I:11459), so the foreign-key argument in 2.6 holds.
  Three corrections:
  a. "Read the counted children FOR SHARE in the same statement" does not work as written. PostgreSQL refuses FOR SHARE
     on an aggregate, and for everyIn the counted rows are the blockers: when the move passes there are none, so
     nothing is locked and a child moved back in parallel is missed. Lock ALL children on the link first (ordered by
     id, archived ones included, or cover un-archive), then count in a later statement.
  b. Lock order. Line writers lock line row, then header (I:3988-4070, ADR-0094 order). The guard locks header, then
     children: the opposite order. A child with its own linkedIn guard back to the parent (I:5029) is the same
     pattern. Deadlocks will be detected by the database; the note must say what the user gets. A one-shot retry
     exists (request-context.ts:70-90); I did not confirm the move runs under it. C-a4 should add the opposite-order
     case and assert "one commits, the other refuses or retries cleanly, never a raw error".
  c. Soft links are refused for everyIn/noneIn (good). Keep.

A12. Hidden children still block.  [before S2, wording before S3]
  Decide with A3: recommended is the note's own answer (the guard counts every child, the refusal names none).
  The alternative (unreadable when the mover has any hidden child stage) would stop mechanics starting anything.
  Add a control: a hidden not-Done child still refuses the move (mutation: count through the person's narrowing ->
  move passes). That is the silent harm here.

Zero-children semantics: safe as recommended, provided the form says it (C-a5) and A9 is added.

================================================================
3. showFieldWhen / hideWhenOneChoice (priority 3)
================================================================

Seen: write rules run in one place, the interpreter's generic write (requireFormulaValidation, I:4298, 4421, 4459,
4786). Forms, assistant, workflows, linked steps and the API reach it through the operation gateway.
Not opened: the import commit path and record templates.

A13. Widen C-c1 from "API and import" to one row per writer.  [before S5]
  Form, assistant, import commit, workflow, linked step, record template, API. Plus a statement of which writers do
  not pass rules at all: SQL writers in 0102, 0108, 0117, 0127 and capability executors on kernel-moved types.
  If any of those can write an owner-added field, enforce is not true there; either refuse showFieldWhen(enforce) on
  those fields or say so on the preview.

A14. Two refusals to add to 4.2.  [before S5]
  - A field with a default (or a computed / filled field) under enforce: the trigger is afterDefaultsOrChangedFields,
    so every create where the condition is false would be refused. Refuse at apply, like the required-field case.
  - The same field under both showFieldWhen and hideWhenOneChoice.
  Not a blocker: when a person flips the watched field on an open form, the client must drop the now-hidden value,
  or the server refuses a field the person cannot see.

Display-only labelling is honest: the preview sentence, "never a secret", and a test that the server accepts the
value. No change.

hideWhenOneChoice: add "eligible under the link's own picker filter" to C-c2. Filling by what the writer can see is
acceptable (it is the only one they could have picked) and the change document records it.

================================================================
4. Owner questions
================================================================
Q1 one hop only: safe.
Q2 zero children passes: safe with the form sentence; add the empty-link sentence (A9).
Q3 may move into a hidden stage: safe. Add the read-back rule (A4 f) and say a create whose first stage is hidden
   behaves the same (the creator loses sight of it at once).
Q4 tenant-wide: UNSAFE as worded. The rule can be declared tenant-wide, but who is excluded must be decided per
   company of the record (A1).
Q5 customer links unchanged: safe. Seen: platform.contact_read (0116:222, replaced in 0128:441) discloses one
   published PDF version to a contact, never the live record. Staff-side screens for those links (outstanding
   grants, publications, document-attachments.ts:183-211) must sit behind the owner-record check; add a row.
Q6 keep hidden values: safe.
Q7 read S3 right after it lands: safe, with one addition: S4 (the form that lets owners switch it on) does not merge
   until that read is closed. Until S4, only a hand-typed test fixture can declare a hidden stage.
Q8 withhold totals: safe. Say that list totals, counts and list sums are computed over visible rows (the filter is
   in the query), while totals on a record page are withheld; the two differ on purpose.

================================================================
Must-be-in-the-note-before summary
================================================================
Before S1: A8, A9, A10.
Before S2: A11, A12.
Before S3: A1, A2, A3, A4, A5, A6 (and the wording of A12).
Before S4: A7; S3 read closed (Q7).
Before S5: A13, A14.
S6: the C-c2 addition only.
Housekeeping: re-base the note's I: line numbers on current main and add LIST-SEARCH-1 to section 1.2.

## Orchestrator ruling (2026-12-10 15:45Z)
Accept BUILD WITH AMENDMENTS. Fold all 15 amendments (A1-A15) into docs/design-notes/CROSS-RECORD-RULES.md now,
including the ones due before later slices, so the note is complete. Owner questions: take the reviewer's answers
(owner accepts recommendations): Q4 becomes "declared tenant-wide, excluded roles decided per company" (A1); Q7 adds
that S4 does not merge before S3's read; Q8 adds that totals, counts and sums are over visible rows; Q2 adds the
empty-link sentence (A9). Build order: S1 guardMove linkedIn (form + drafter + naming) may start as soon as A8-A10
are in the note. S3/S4 (hideStages) are Critical (read visibility): a Mythos code read on S3 before S4 merges.
