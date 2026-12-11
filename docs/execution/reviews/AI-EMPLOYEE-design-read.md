AI-EMPLOYEE design read (FULL: identity, permissions, money, consent, ADR change)
Read: origin/packet/AI-EMPLOYEE-DESIGN @ db67e9836 (design note, ADR-XXXX, packet file). Main: origin/main @ 506750fd6.
Read-only. Nothing edited, committed or pushed. Every file:line below is on origin/main unless marked (branch).

=====================================================================
VERDICT: BUILD WITH AMENDMENTS
=====================================================================
The spine is sound and fits main: a separate AI principal, durable runs as their own record, policy read by the
host, five tools kept. S1-S3 and read-only routines can be built once amendments 1, 4-7, 11, 14 and 15 are
written in. S5 (unattended writes and money) and S6 (AI publish) must NOT start as designed: both rest on claims
that are false on main (F2, F3, F10, F13). S5 needs amendments 8-10 first; S6 needs 2 and 3; S7 needs 13; S8
needs 12.
Everything is demo-only until sign-in closes: the assistant is wired only in LOCAL_DEMO
(apps/api/src/composition-root.ts:231-233) and the scheduler defaults to off outside the local demo
(packages/postgres-provider/src/workflow-worker.ts:172-176; docs/decisions/ADR-0073-workflow-isolate-and-authority.md:42-43).

AMENDMENTS (each is a change to the note or the ADR before the slice it names)

 1. [S4] Routine authority = LIVE role(AI) ∩ live grants of the routine's human author ∩ the run's company, checked
    on every gateway call, the way workflow effects are checked today. Suspend the routine when the author is
    deactivated or loses a needed grant. Drop "authority is still the AI employee's role" from §4.
 2. [S6] Replace "the AI approves what it drafted" with: maker = AI, checker = a human. Auto-publish is a standing,
    passkey-proved class approval by the owner (a new staff decision kind with an expiry), recorded as the
    approving human on every release it lets through. An AGENT principal is never the approver.
 3. [S6] Auto-publish uses a closed ALLOW-list (arrangeLayout, saveListView, help text), not a deny-list. A change
    set is classed by its riskiest member. The server also checks the COMPILED diff: role-catalog grants, approvals,
    validations, workflows/routines, lifecycle, posting, templates and consent projections must be byte-identical
    to the parent, or the publish is refused.
 4. [S1] Routines, autonomy grants, plan templates and guardrail policy are never AI-authored and never
    AI-publishable. A routine the AI proposed gets the accepting human as author of record.
 5. [S1] Put AI employees in their own table (platform.ai_employee_accounts), not staff_accounts with
    account_kind='ai'. Human-only checks then fail closed by foreign key instead of needing a new exclusion each.
    Feasible because memberships carry a bare principal id with no foreign key to accounts
    (db/migrations/0025_current_authorization.sql:47-60). Cost: the role-grant flow resolves its subject from
    staff_accounts (db/migrations/0118_staff_company_memberships.sql:131-132), so assigning a role to an AI needs
    its own decision kind and target reader, with the same ceiling check. This makes S1a larger.
 6. [S1] Key every decision bar on principal kind/table, not on "is a workflow automation principal". List the
    bars to extend in the note (F5). An approver, grantor, re-approver or routine author must be a HUMAN staff
    account; say "never an AGENT or AUTOMATION principal", not "never the AI".
 7. [S2] Step idempotency: write the step row with its key BEFORE the gateway call; key = hash(run_id, step_no)
    only (no plan id, no model-supplied string); on resume reconcile every in-flight step by receipt lookup on
    (tenant, environment, action, key) before the model continues or replans. Never filter that lookup by release.
 8. [S5] Under a grant or template the grantor is the approving human of record on each write. The cap is a
    ledger row consumed in the SAME transaction as the write (per grant, across all runs), not a host check at
    plan and at execute. Grants and templates carry mandatory expiry, are revocable with effect at the next
    write, are pinned to a release dependency digest and are suspended when it changes.
 9. [S5] Fix the contradiction: §5.1 lets the owner set any cap to "none"; §5.2 says a capless money grant is
    refused. State that a money cap can be lowered but never removed.
10. [S5] Signing, customer consent, card collection and outward sends are never grantable (main already demands
    a person per act). Remove "e-signing ... unless the owner grants that class" from §5.2 and ADR item 3.
11. [S3, before S4] Injection floor in the host, not the prompt: a run-level taint flag set by the host when any
    file text, portal input, transcript or free-text record field entered context. A tainted run cannot use
    grants, templates or "run" classes; every write needs a human yes that shows which values came from content.
    Unattended runs never auto-run the "reversible, with Undo" class (nobody is there to undo).
12. [S8] Rebase §12.1 on ADR-0091, which is already the accepted N5 analysis workspace. Use its sealed snapshot
    contract and its limits (4 sources, 20,000 rows, 8 MiB) until measured. (I found no ADR-0091 code under
    packages/ or apps/ on main, so this is a shared contract to build once, not code to reuse.) Joins only along
    relations the release declares. Recheck policy epoch and release fence before every workspace query. The
    outputMode enum change is a model-facing schema change and must be named in the ADR.
13. [S7] Usage capture is employee monitoring even with ids only. Default OFF; staff notice with acknowledgement
    generated from the settings; per-person opt-out; no per-person timing signal; per-person rows kept at most
    30 days then aggregated; owner sees aggregates with a minimum group of 5, never names; company_id on every
    row; contract line "never for performance evaluation".
14. [ADR] Name everything it amends: ADR-0009 :43-45; plan :1841-1844 and :3398-3403 ("Before N5 it never
    happens"); ADR-0081 staff decision authority; ADR-0073 (routine as a workflow action, scheduler enablement);
    ADR-0091 (workspace); ADR-0088 (reminders/notifications). "Plan §2.3 is not amended" is not accurate.
15. [S1 split] S1a = identity table, role assignment, kind-keyed bars, kill switch enforced in SQL, attribution;
    the AI employee acts ONLY with a live human delegator (chat, intersection) until S5. Policy table and its
    defaults move to S3. Floor enforcement ships in S1a/S2, never after the principal can write.
16. [§10] Align the memory interface with AI-MEMORY (F20).

=====================================================================
FINDINGS, RANKED
=====================================================================
Rank by severity: F2, F1, F3, F4, F5, F10, F11, F12, F14, F16 (all HIGH), then F6, F7, F9, F13, F15, F18, F19,
F20. They are grouped by topic below so each of the eight review questions can be found.

--- A. Escalation and attacker-steered writes ---

F1 (HIGH) A routine can run with more authority than its author.
  Design §4: author needs routine.manage and "may only point a routine at an AI employee whose role is within
  their own authority"; then "the run's authority is still the AI employee's role". The check is at authoring
  only. If the owner later widens the AI's role, or the author is demoted or leaves, the routine keeps the wider
  authority. §2's intersection applies only "when a human started the run"; a routine has initiating human null.
  Main does this correctly for workflows: every call is the automation actor's decision AND the approving
  human's live grants, same policy version, limited to the run's company
  (packages/postgres-provider/src/workflow-gateway.ts:155-207; approver grants captured at activation,
  db/migrations/0036_workflow_substrate.sql:65-66). Amendment 1.

F2 (HIGH) The maker-checker in §7 / ADR item 5 is inverted, and its feasibility claim is false.
  - Design: an AGENT may approve "never a change set it did not itself draft". That is self-approval. Main's
    rule is the opposite: the maker cannot approve (packages/postgres-provider/src/release-approval-service.ts:670-683);
    record-move approvals refuse self-decision in storage (db/migrations/0119_record_move_approvals.sql:76-77).
  - "approve itself has no check that refuses an agent" is true only of the in-process method, which does not
    approve as the caller at all: it approves as a configured service identity
    (packages/postgres-provider/src/customization-service.ts:2322-2324).
  - In signed-in (pilot) mode the database requires a human passkey proof: actor_type='staff', method
    'webauthn', assurance 'user-verified-passkey', bound to a staff session, at most 5 minutes
    (db/migrations/0055_staff_decision_proofs.sql:13-28); the approval insert is bound to that proof by trigger
    (0055:294-313); proposing needs a staff session too (0055:363-377). An AI with "no sign-in and no cookie"
    can neither propose nor approve.
  - So S6 "M, no migration" is wrong. It is a new decision kind in Critical SQL. Amendment 2.

F3 (HIGH) Auto-publish can widen permissions and automation.
  - The "never auto-publishable" list is a deny-list and misses kinds that exist: saveWorkflow (how §4 saves a
    routine, so the AI could publish its own routine), addLinkedStep, extendLifecycle, declareCustomerLink,
    addDocumentTemplateRevision, addPopupActionRevision, addValidation, addRecordType
    (packages/customization/src/patch.ts:230, :305, :371, :579, :583, :656, :660, :703). addRatePlanVersion
    (:503) and retireDocumentTemplate (:589) are covered only if "money-bearing" and "retiring" are read widely.
  - A change with no permission member can still widen permissions: a staff role may hold
    applicationPermissions "all", which takes every permission the release declares
    (db/migrations/0118_staff_company_memberships.sql:42-46; packages/canonical-model/src/normalize.ts:312-315).
    Existing members are pinned to a sealed role version (0118:50-65, :171-183) and I found nothing after 0118
    that re-points them, so the widening lands at the next role assignment, not at activation. NOT VERIFIED for
    the older non-versioned roles (staff-owner, staff-member).
  - changeSet (patch.ts:734) holds several members; the note does not say how a set is classed.
  - "The generator never proposes a weaker guardrail" is enforced only by the output schema of the proposer.
  Amendments 3 and 4.

F4 (HIGH) The injection floor is prompt-level; §12.3's rule cannot be enforced as written.
  - Main protects by escaping and by a prompt sentence (packages/operations-agent/src/tools.ts:124-129, :143).
    Nothing in the host knows where an argument came from, so "a plan whose target or argument came only from
    file text always needs a yes" has no mechanism.
  - §5.1 lets the owner set a class to "run" and caps to "none". With that, a note, PDF, portal message or
    transcript that the model obeys can cause any write the role allows, unattended.
  - Reversible edits run at once with Undo (packages/operations-agent/src/session.ts:1895-1898, switched on by
    the panel at apps/api/src/assistant-endpoint.ts:255). Unattended, nobody is there to undo.
  - The humanRequired confirmation grant is minted by the host itself once the plan is approved
    (session.ts:2433-2441), so the approval decision is the only real gate. Amendment 11.

F5 (HIGH) Decision bars are not keyed on principal kind; an AI row in staff_accounts is a staff member by default.
  - The two bars the note cites test "is this a workflow automation principal"
    (0055:121; 0118:80; same test in the approval worklist, db/migrations/0046_workflow_approval_target_scope.sql:135-138).
    None mentions AGENT.
  - staff_accounts needs a 32-byte WebAuthn user_handle and a recovery_contact, NOT NULL (db/migrations/0045_staff_signin.sql:23-25),
    is writable only by the identity role (0045:99-104), and any row there can be invited to enrol a passkey
    (0045:32-50). An AI row that gains a credential becomes a human with the AI's history.
  - staff_has_role joins staff_accounts (0045:145-150): an AI given staff-owner is an owner (0118:83-85). A role
    with manageStaff gives it membership authority over others (0118:39-40, :87-107); only self-change is
    refused (0118:70).
  - §6.3 approvers are "anyone holding the operation's permission": a second AI employee qualifies.
  Amendments 5 and 6. Keep the existing ceiling rule for granting a role to the AI: a non-owner can grant only
  what they hold (0118:109-122).

F6 (MEDIUM) Read escalation through outputs.
  Routine reports, the Runs admin list, proposal evidence and plan cards are read under role(AI) and shown to
  people who may read less. Customize decisions are environment-wide (0055:1) while runs and memberships are
  per company (0118:6-10; assistant-endpoint.ts:134-138, :322-345), so evidence from one company can reach
  approvers of another. Fix: artifacts store query references and record ids; rendering re-reads as the viewer
  (live read decision), and a run under a routine reads under amendment 1's intersection.

F7 (MEDIUM) Kill switch and principal issuance must be in SQL.
  The note checks the kill switch "before every model call and every execute" in the host. A worker that
  assumes the AI principal has no session; main's precedent ties a session-less principal to a registered row
  inside the database (db/migrations/0038_workflow_review_fixes.sql:178, grep hit only). The AGENT analogue
  (active, not killed, run row exists, company matches) belongs in S1a, in SQL.

--- B. Attribution and audit ---

F8 (OK with one gap) Attribution columns exist and fit.
  AGENT kind, initiating/approving human and delegation columns exist and are constrained
  (db/migrations/0006_trust_substrate.sql:41-51, :102-136; packages/platform-runtime/src/trust/contracts.ts:13-16,
  :44-56, :388-415). Today's writes are HUMAN on channel AGENT (packages/postgres-provider/src/serving-gateways.ts:941-955;
  session.ts:2443-2445). Gap: the note never says which human is recorded on an unattended write. Required:
  initiating human = routine author; approving human = the grantor or the queue approver; delegation = the
  grant id. Human-only writers stay human-only and the note is right to leave them
  (db/migrations/0134_work_log.sql:189-191; db/migrations/0133_time_entries.sql:220).

F9 (MEDIUM) Release re-approval as designed does not survive AI publish.
  One owner card per routine per release is workable only while releases are rare. Once the AI may publish, each
  publish suspends every routine. Main already carries workflow definitions inside the release approver's
  reviewed terms (0055:50-55) and compares definition digests before a retry (0055:103-105). Use that: a routine
  whose dependency digest is unchanged carries forward with an audit row; a changed digest needs a human; an
  AI-published release that changes any routine digest is refused (amendment 3).

--- C. Unattended money and signing ---

F10 (HIGH) Money on main requires a human of record; the design does not supply one.
  The ledger executor refuses when there is neither an approving human nor a HUMAN principal
  (packages/postgres-provider/src/ledger-capability-executor.ts:326-332) and SQL re-verifies it at commit
  (db/migrations/0074_ledger_books_by_hand.sql:283-300; custody likewise, db/migrations/0108_custody_events.sql:317).
  Card collection and contract signature evidence write 'HUMAN' literally
  (db/migrations/0117_hosted_card_collection.sql:313, :358; db/migrations/0130_contract_signatures.sql:374, :383).
  An AGENT write with no approving human fails. This is a good floor; the design must name the grantor as the
  approving human (amendment 8) and stop offering signing as grantable (amendment 10). Outward email already
  requires a fresh passkey per send, and unattended sending "requires a separate owner ruling"
  (docs/decisions/ADR-0088-governed-communications-and-reminders.md:3, :23-24); the floor table omits it.

F11 (HIGH) Double execution after retry, resume or a release change.
  - Plans and approvals live in process (session.ts:293; assistant-endpoint.ts:171).
  - Today's key is hash(planId, model-supplied execution key, step) (session.ts:2431-2432, :3243-3248). The
    design's key adds run and step but keeps plan_id and "intent". A replan mints a new plan id, so a step that
    committed just before a crash or pin change is executed again under a new key.
  - The receipt table is release-free since 0010: primary key (tenant, environment, action, key)
    (db/migrations/0010_semantic_operation_receipt_scope.sql:6-13). The lookup the note says it will copy
    filters by principal and release (packages/postgres-provider/src/workflow-execution.ts:859-861), which would
    miss a receipt written under the previous release.
  Amendment 7.

F12 (HIGH) Caps are checked, not consumed.
  "A predicted-effect money sum checked at erp_plan and again at execute" is a host check on a prediction. Two
  routines, or one resumed run, can each pass and together exceed the day cap. Main's pattern for single-use
  authority is a grant row consumed inside the write transaction (0108:300-303;
  ledger-capability-executor.ts:317-318). Amendment 8.
  Also: only the ADR makes expiry mandatory, the note's §5.2 row does not; and a queued yes "waits until the
  routine's deadline", so the approval must bind plan digest, record revisions and release fence and be
  re-validated at execute (the session already refuses when lines changed after approval, session.ts:2417-2421).

F13 (MEDIUM) The approval queue cannot be the existing worklist.
  workflow_approval_worklist reads workflow journal rows and admits only o0 operations
  (db/migrations/0046_workflow_approval_target_scope.sql:120-123, :147; redefined with the same filter at
  db/migrations/0070_record_creation_occurrences.sql:538). Agent runs are not workflow runs, and money is o1.
  S5 needs its own approvals table (the record_move_approvals shape is the closer model).

--- D. Five-tool boundary and the analysis workspace ---

F14 (HIGH) §12.1 ignores an accepted ADR and exceeds its bounds tenfold.
  ADR-0091 (slice 0 accepted 2026-11-21) says "This is the N5 analysis workspace"
  (docs/decisions/ADR-0091-python-analysis-and-saved-evidence.md:3, :11): one repeatable-read snapshot through
  the Semantic Query gateway, field classification applied before data leaves the provider, policy epoch and
  release fence rechecked (:15), at most four sources, 20,000 rows, 8 MiB, 5 s (:19). The note does not mention
  it, says code execution "stays N5", and proposes 200,000 rows / 50 MB / 60 s of paging with a 24 h lifetime.
  Paging for 60 s is not a snapshot; a 24 h copy outlives a revoked grant. Amendment 12.

F15 (MEDIUM) No sixth tool, but a second query language.
  - Tool ids stay five (packages/compiler/src/protocol.ts:215-221; packages/dev-tooling/src/architecture-boundaries.ts:566-586),
    and the plan already puts reports and exports under erp_query (plan :1854, :1868).
  - But outputMode is a closed enum of one value, and the file says schemas are constant
    (packages/operations-agent/src/tools.ts:3-4, :54). Adding 'workspace' is a model-facing schema change.
  - Model-chosen group/measure columns plus "join-on-id of two workspace tables" is an ad hoc algebra. The plan
    says erp_query never "infer[s] an unregistered join" (plan :1854). Restrict joins to declared relations.
  - Row-by-row permission holds only if every page goes through the gateway as amendment 1's effective
    principal, the run is company-bound, SECRET/SENSITIVE fields are omitted, and file-derived tables carry the
    taint of amendment 11. The note states the first and none of the rest.
  - The plan has a separate reporting lane (plan :1832-1844) and main has declared reports (ADR-0089). The
    note routes aggregates through the operations lane without saying why.
  Verified as stated: erp_query has one aggregate operator, sum (packages/runtime/src/semantic-query-gateway.ts:259,
  :317-322); limit 25, max 100 (session.ts:1166).

--- E. Learning and usage capture ---

F16 (HIGH) Usage capture is electronic monitoring of employees.
  Per-person screens, searches, filters, sequences and step timing are monitoring whether or not values are
  stored. The note has view-and-clear and 90 days, but no notice, no opt-out, no default-off, and it shows the
  owner people "by name when the viewer may see them". "Slow steps" is a productivity signal. The plan's own
  discovery rules require written notice reviewed by counsel and "never for performance evaluation"
  (docs/greenfield-north-star-erp-platform-plan.md:3166-3173). AI-MEMORY fixes "no performance scoring of
  staff" as non-configurable (exclusion 9) and gives staff an opt-out (its §6, §7). Amendment 13.
  Cross-tenant: "tenant-local, never pooled" is correct; add company_id and RLS, and two-tenant plus
  two-company tests as blockers. "Repeated assistant questions: normalized intents" is derived from transcript
  text; say who computes it and that it is stored as a catalog id, never text.

--- F. Feasibility against main ---

F17 Claims checked and TRUE: in-process conversations and caps (assistant-endpoint.ts:2-4, :37, :52, :59-63,
  :171); acting as the signed-in person (:213-216, :245-248); digest-bound yes (:301-304, :944-950); 40 turns
  (packages/operations-agent/src/loop.ts:410); two risk classes (packages/operations-agent/src/risk.ts:23,
  :45-181); drafter exposes only draftFromRequest (assistant-endpoint.ts:110-123, :647-681); triggers and no
  calendar recurrence (packages/canonical-model/src/schemas.ts:3570-3717, :3611); 35-line poll supervisor
  (packages/postgres-provider/src/worker-scheduler.ts:1-35); synthetic automation principal
  (packages/postgres-provider/src/workflow-admission.ts:85-99; workflow-gateway.ts:208-221); stale-pin
  suspension (workflow-execution.ts:247-260); file limits and scanner refusal
  (packages/canonical-model/src/documents.ts:36-38; packages/postgres-provider/src/document-attachments.ts:794-797;
  packages/postgres-provider/src/document-content.ts:63-80); no purge for assistants
  (docs/decisions/ADR-0078-governed-documents-files-templates-and-signatures.md:117); plan citations :282,
  :1841-1844, :1987-2008, :3398-3403, :3531, :3538-3541, :3554-3557, :3873.

F18 Claims FALSE or misleading:
  - §4 "stored as a release-pinned workflow definition (0036 :16-43) and polled by the existing scheduler". A
    definition requires a compiled executable and an automation principal (0036:23, :29), and its calls are
    refused unless the context principal is that synthetic principal (workflow-gateway.ts:210-211). "Runs as
    the AI employee" contradicts the store it claims to reuse. A routine needs its own definition table or a
    new workflow action kind; either is Critical authority, so S4 is not "not Critical (Tier A)".
  - §3 reuses "the workflow substrate's durability ideas": fine, but nothing is reusable as code; the journal
    is capped at 65 cursors and 16 KiB per entry (0036:143-145).
  - §7 and the ADR Context on approve (F2).
  - §6.3 worklist reuse (F13).
  - "The scheduler" is cited without saying it is off outside the demo (workflow-worker.ts:172-176).
  - Nits: the workflow-schedule.ts cite omits its package (it is packages/canonical-model/src/workflow-schedule.ts,
    :244 and :386 confirmed). The 16,000-character cap is at session.ts:2690; :136 is the option's declaration.
  - §1 omits ADR-0091, ADR-0088, ADR-0081 and ADR-0089, all of which this design touches.
  NOT opened by me (do not rely on my read for these): declared-report.ts:69-76; record-import-csv.ts:12-17;
  ONBOARDING-IMPORT-1.md; formula-validation-bindings.ts:880; module-runtime-interpreter.ts:4591-4599;
  patch.ts:102-112 (yesNo), :404-445, :732-806 and the declareOpenItemPosting kind; workflow-consumer.ts:140,
  :478; workflow-execution.ts:1320; session.ts:15, :298, :979-980; 0038:178 (grep hit only); the bodies of
  ADR-0081 and ADR-0089 (I rely on ADR-0088's and ADR-0091's references to them). The "no PO field" claim: my
  grep for po_number/poNumber/customerReference found no product match.

F19 Slice order and sizes.
  - S1 is not the smallest safe base. It bundles identity, bars, policy table, kill switch and attribution, and
    leaves "fixed floor enforcement" to S3, after S2 lets the principal run unattended. Amendment 15.
  - Migrations understated: S6 needs one (decision kind, class approval, compiled-diff check); S9 batch undo
    needs stored prior values; S10 needs proposal and feedback tables; S3 needs policy version rows.
  - Order: S1a, S2, S3 (floor + taint), S4a read-only routines, then S5, then writing routines. S6 after the ADR
    and after S5's human-of-record pattern exists. S8 after reconciling with ADR-0091. S7 only after the notice
    and opt-out design, and a lawyer's read of the notice (AI-MEMORY owner decision 4 asks for the same).
  - The PO example cannot complete at "S6 + S8 + S9 + S10": step 3 has no authoring member, and step 0's
    evidence (notes mentioning "PO") is file/record text, so it is tainted evidence under amendment 11.

--- G. Memory interface (§10) against AI-MEMORY-research-design.result.md ---

F20 It does not fit yet.
  - AI-MEMORY reads memory through registered queries (memory.about / memory.search / memory.sources) under
    erp_query plus a host preload, and writes through operations (memory.remember / correct / forget) under
    plan-execute-verify (its §4). The note's recall/propose/confirm/forget is a host API beside the gateways.
    Keep it only as a facade over those queries and operations.
  - Every memory must cite a source: record+field+revision, run+turn, or transcript segment (its §2 rule 2, §3).
    source:'file' and source:'learning' are not source types; text plus evidenceRefs[] is too loose.
  - usage() returns timesContradicted and distinctPeople; AI-MEMORY keeps only last used, use count and a
    support count. Tracking which people used a memory is per-person monitoring. §11.1's "by >= 2 people"
    promotion rule needs a different signal (support count, runs).
  - "Read-filtered by caller's permissions": AI-MEMORY's rule is that the caller can read ALL sources, live
    (Rule A). For an AI employee the caller must be amendment 1's effective principal; speaker-only
    conversation memories must not be recalled by a routine with no human.
  - AI-MEMORY keeps ruling X11: no model-written or memory text reaches the customization drafter. §8 ("memory
    supplies people's private shorthand" to discovery) and §11.1 ("the memory items become the evidence on the
    field proposal") must pass ids and counts rendered by the host, not memory text into the drafter.
  - Missing from §10: the fixed exclusions, the staff opt-out, forget-by-owner as a non-agent action, and the
    AGENT principal's memory scope, which AI-MEMORY itself lists as the open reconciliation item.

=====================================================================
THE FOUR RULINGS (§15)
=====================================================================

1. Identity kind AGENT: YES, with conditions.
   The kind already exists in the audit schema (0006:102-112) and contracts (contracts.ts:13), so using it is not
   a new door; the door is where the account lives. Rule: own table, not staff_accounts (amendment 5, including
   its cost); bars keyed on kind (amendment 6); no credential, invitation or recovery path can ever attach to
   it; cannot hold staff-owner, manageStaff, release-approver eligibility or any decision authority; always has
   a human delegator or author of record; S1a ships with acting only for a live human.

2. Unattended money, ever, with cap and expiry: YES IN PRINCIPLE, NOT IN THIS DESIGN AS WRITTEN, never by default.
   Allow only after amendments 7-9 and 11: grantor as approving human on every write, cap consumed in the write
   transaction, mandatory expiry (90 days at most), immediate revocation, release-digest pinning, untainted
   runs only, per-company. Start with one class (for example recording a receipt against an existing open
   item) rather than "money-moving" at large. Signing, customer consent, card collection and outward sends:
   NEVER grantable; main already requires a person per act.

3. ADR-0009 supersession: PARTIAL YES; do not accept the ADR as drafted.
   Accept: AGENT principal, durable runs, two-tier guardrails, no sixth tool. Rewrite item 5 so the agent still
   "cannot approve or activate": the checker is the owner's standing passkey-proved class approval, with a
   closed allow-list and the compiled-diff check (amendments 2-4). Remove signing from item 3. Add the amended
   documents (amendment 14) and the outputMode schema change. Add these reds to Enforcement: routine runs wider
   than its author (refused); AI-published change set alters role grants or any routine digest (refused); a
   step re-driven after a pin change (one receipt, not two); two runs racing one day cap (second refused);
   tainted run uses a grant (queued); AI account receives an invitation or owner role (refused).

4. presentWhen on guardMove: NO for now; defer and do not raise it as a fifth requirement.
   guardMove is state-based by design: linkedIn, everyIn, noneIn, ownIn
   (CROSS-RECORD-RULES.md §2.1, lines 119-122, branch packet/CROSS-RECORD-RULES-DESIGN). A field-presence rule
   conditional on a linked field is a validation, and the note itself says raw addValidation can carry it
   (addValidation exists, patch.ts:703). Use that for the PO example. If people need a form for it later, design
   it as its own member next to showFieldWhen (that note's §4) after guardMove S1 ships, not as a widening of
   the guard union.


## Orchestrator ruling (2026-12-10)

BUILD WITH AMENDMENTS 1-16 accepted in full. Four section-15 rulings taken as the reviewer recommends: (1) AGENT identity yes, own table, never credentials/owner/approver; (2) unattended money yes in principle only after amendments 7-9 and 11, one class first, mandatory expiry <= 90 days, never by default; signing/consent/card/outward sends never grantable; (3) ADR-0009 partial supersession: maker AI, checker human standing class approval, closed allow-list; (4) presentWhen NO: the PO example uses addValidation. Amend-only lane next; slices start after the walkthrough (side track).

=====================================================================
2026-12-10 NOTE (orchestrator): the owner direction "dont place strict rules, make the ai as capable as possible then after i can
figure it out later" overrides this read wherever they conflict. Correctness findings stand; restriction findings became settings with
this read's advice as the Recommended preset. See docs/design-notes/AI-EMPLOYEE.md section 0.
