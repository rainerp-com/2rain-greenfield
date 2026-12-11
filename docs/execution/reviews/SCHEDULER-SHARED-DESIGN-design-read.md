GO
With amendments 1-34. Startable now: SCHED-1, SCHED-2a, SCHED-4a. SCHED-3a is HELD until (a) the owner says yes to
D2/D3 (who an unattended run acts as: an identity ruling, AGENTS STOP (a)) and (b) AI-EMPLOYEE-S1 is on main.
The shape is what REPORT-BUILDER amendment 21 and GL-CLOSE-FX amendment 8 asked for: one recurrence function, one
occurrence table, one worker, one authority. Nothing in it posts to the ledger, stock or bookings.

Read: origin/packet/SCHEDULER-SHARED-DESIGN 4c8fbbfd9 (2 doc files, base TRAIN-3 5ea65f0f), packet + design note in
full, AGENTS.md §1-§6, plan lines 3264, 3289-3293, 3365, 3396-3402, 3536-3541, 3653, 3873. Nothing executed.
Opened and found as cited: worker-scheduler.ts:1-35 · workflow-worker.ts:21-63, :172-250 · composition-root.ts:271-279
(LOCAL_DEMO only, two registrations) · workflow-consumer.ts:302-311 · workflow-gateway.ts:155-207 (approver grants
captured) · workflow-schedule.ts:169-205, :369-379 · 0010:6-13 · 0055:112-122 · 0059:100-125 · 0066:17-37 · 0069 ·
0070 · 0073:23-56, :128-161 · 0074:318-342 · 0097 header and :196-210 · 0113 · ADR-0073:40-43 · ADR-0088 :3, :23-24 ·
S1 branch 0138 (issuances, may_act, person_grants, attribution guard with FOR SHARE) and current-policy.ts:351-395.
NOT opened (existence or earlier reads only): schemas.ts:3611, 0036, 0038, documents.ts type list (size limit seen),
S1 request-context.ts, ADR-0083, the four source design notes themselves (I used their design reads), X16 note,
the booking approval path and every stock writer, X5-DOCGEN code (its docs are on the base, code not checked).
Secondhand: compile at 88 s of 90 s (from the REVREC read, not measured here).
"RECUR-1 waits" ruling: found in ORCHESTRATOR-HANDOFF 02:56Z, not in the GL read (which lists RECUR-1 as wave 1).

ANSWERS
(1) Generic / reuse: YES in shape. Three designs' loops collapse into one; `record.repeat` serves journals, invoices
    and work orders; reuse of localWallInstant, 0073 calendar, 0059 floor, 0010 receipts, S1's live-grant pattern is
    real. Gaps: the note never says why this is not a workflow trigger (SERVICE-DIST A11 asked); it ignores the
    record template library (0069), COMMS-1's notification binding (ADR-0088) and X16's "standing approval";
    `notice` reads and kinds are host-registered, so not yet reachable from Customize; SCHED-5 risks a one-off
    screen. Amendments 1-6. X5-DOCGEN's note and X5-DOCGEN-1 record are on the base (note says "not on this
    base"); I did not check its code.
(2) Invariants: S1-S9 are right for "never twice" and for permissions. Money/stock/bookings are safe only by an
    unstated fact: every ledger and booking write needs a person's fresh grant (0074:321, booking attest) and the
    worker has none. That must be an invariant with its own red, because `agent.run` ("whatever the settings
    allow") and `record.repeat` into a type whose create posts or books are the two ways this block could move
    money or stock with nobody present. I opened the ledger grant only; for bookings I rely on the S1 review and
    I opened no stock writer, so this is "by design, test required", not verified. 14 controls exist; more are
    owed (amendments 7-15, 17, 18, 33). C12 bundles three mutations in one control: split.
    Invariant -> control: S1 C1, C2 · S2 C9, C11, C12 (no red for "fires before its due instant" outside the DST
    gap: add one to SCHED-2a, clock one second early) · S3 C3, C4 · S4 C7 · S5 C5 · S6 C12, C14 · S7 C8-C10 ·
    S8 C13 for reports only (amendments 7-9 cover the rest) · S9 none today (amendment 13) · S10 new (7).
(3) Migrations: safe. New tables only, scheduler stays off outside the local demo, pre-tenant (ADR-0066). Three
    places can change existing behaviour and need a test: the inbox table (0066 has thread_id/message_id NOT NULL,
    an FK and a UNIQUE over them, so this is more than widening a CHECK), the trust-trigger extension (today
    AUTOMATION rows pass untouched), and a new worker in the one serial poll loop (a slow schedule pass delays
    booking-due and inbox work). Amendments 11, 21-23.
(4) Split: honestly serial, and two packets are over a day. SCHED-2 and SCHED-3 are each about two days: split
    (amendment 24). `schedules.authority_id` is an FK to a table SCHED-3 creates: move it (amendment 25).
    Same files, must be serialised:
    - SCHED-3a × AI-EMPLOYEE-S1 × AI S2/S3a/S3b: current-policy.ts, request-context.ts, the 0138 attribution guard.
    - SCHED-2a × REVERSE-1 × SCHED-RUN-1: composition-root.ts:271-279 registration list, workflow-worker.ts.
    - SCHED-4a × COMMS-1 / X16 / RB-10: personal_inbox (0066) and its readers.
    - SCHED-1 × RB-1 / RB-8 / AI S3b: schemas.ts if the rule schema goes there (keep it in the new file).
    - SCHED-5 × RB-6 / RB-7 / DRAFTER-COVERAGE packets: drafter-kind registry and apps/web navigation.
    - RECUR-1 × every Books packet: definition.ts, capability-children.ts, builder.ts (ACCOUNTING-STATUS 11, 16).
    - S3b × SCHED-3a × AI S2: agent_runs and the run row.
    - All migration packets (2a, 2b, 3a, 3b, 4a, RB-10, S3b): one at a time on the train.
(5) Owner decisions: D1, D3-D5, D7-D9, D12-D15 sensible. D2/D3 need the owner's explicit yes (identity). D6, D10
    retention and the AI-routine stale window are settings with a Recommended preset: good. Two restrictions are
    written as fixed and must be settings (RB amendment 18): "Schedules go to people who sign in here" and "Rae
    can suggest this routine; a person needs to save it". Sub-daily schedules are refused outright: acceptable for
    now, record it as a named gap (hourly AI routines), not a rule.
    LAWYER: D11 (any email carrying or linking customer or staff data), D10 (30-day retention of stored report
    copies holding personal data), scheduled reports over staff pay/hours fields. Also OWNER, not only lawyer:
    ADR-0088 :24 says any unattended send needs a separate owner ruling; a link-only email is still one.
    ACCOUNTANT (short confirm before RECUR-1 reaches a customer, not blocking the block): missed recurring
    journals are created late but dated on their original date; "also create past occurrences" (up to 24); day
    29-31 falls on the month's last day. The note says "Accountant: none".
(6) Contradictions:
    - Plan :3289 says schedules are release-pinned; these are tenant data with a dependency digest. State it in
      the ADR-0073 amendment (D15), do not improvise.
    - GL amendment 15 already ruled REVERSE-1's authority (the original's attested grant covers the mirror). The
      note says automatic reversal waits for a money ruling. Only "post automatically" for month-end runs
      (REVREC amendment 23) waits. REVERSE-1 is not blocked by this design.
    - SERVICE-DIST A11 (prefer a workflow; show why a new table) is not answered.
    - ADR-0088: reminders and personal notifications belong to COMMS-1 on the workflow scheduler; `notice` is a
      second path unless amendment 4 is carried.
    - AI-EMPLOYEE-S1's trust guard refuses an AI write whose delegation is not a chat issuance, so `agent.run`
      under a standing authority cannot write until SCHED-3a changes that guard (amendment 11).
    - RB amendment 18 (above). ACCOUNTING-STATUS amendment 17 applies to RECUR-1 and is absent.
    - §3 and §5.4 say a `failed` occurrence never changes, then retry moves it back to `due`.
    - Budgets: the note is silent. Compile was reported at 88 s of 90 s (COMPILE-PERF-1, secondhand) and TRAIN-3
      round 1 went red on the PostgreSQL shard budget alone. Amendment 26.

AMENDMENTS (each build packet carries its own)
Generic blocks
 1. SCHED-2a: record in the packet and in the D15 ADR text why this is not a workflow trigger (workflow authority is
    captured at activation and release-pinned; a schedule is tenant data under live authority) and why 0070's
    occurrence table does not serve (keyed per writer transaction). This answers SERVICE-DIST A11.
 2. RECUR-1: the thing repeated is any declared record type that switches "Repeat" on in Customize (one member, one
    form, one drafter kind), Books journal template as first user. Before adding a template record, say whether
    the record template library (0069) can hold it; use X5-DOCGEN's create path if on main (check first).
    No Books-only table. S17 reuses it unchanged.
 3. SCHED-5: the Schedules page is composed from the released list/form blocks over a readable source, with pause,
    resume, end, take over and renew as ordinary operations the AI can call. No bespoke screen.
 4. SCHED-4a / SCHED-4b: one personal-notification path. SCHED-4a's first step is this check: if COMMS-1 already
    provides the path, stop and report before writing the migration. State how the new inbox channel and `notice`
    sit beside COMMS-1's notification binding (ADR-0088); if they are the same thing, bind to it and add nothing.
    A `notice` read is a released query or report named by ID, so Customize and the AI can add one without a
    host change.
 5. SCHED-3a: name it apart from X16's "standing approval" (message types) and say in the ADR that X16 M4-M5
    schedules use this block's recurrence and occurrence table, not a third one.
 6. SCHED-1: the rule schema lives in calendar-recurrence.ts, not schemas.ts. `everyWeeks` uses the calendar's
    week_start; say whether a skipped or paused occurrence counts toward `count`. If it needs zoneOffsetSeconds
    (not exported today) it exports that one symbol and changes nothing else in workflow-schedule.ts.
Money, stock, bookings, permissions (each with a test and an expected-red control)
 7. SCHED-3a: new invariant S10: a sessionless run never supplies an approving human and never satisfies a
    human-required step. The holder is the initiating human only. Red: worker context sets approving human = holder
    -> a ledger post or booking approval succeeds with nobody present. (Plan :3400: before N5 it never happens.)
    The test must cover the ledger, a stock writer and a booking approval, since only the ledger was read here.
 8. RECUR-1: `record.repeat` refuses a target whose create operation is human-required or enters the posting kernel,
    stock or booking writers ("Scheduled postings need an owner's decision first"). Red: check removed -> a
    scheduled create posts. Test: the copy equals the template line for line, amount and currency to the cent,
    dated on the occurrence date; the outcome stores the template revision or digest copied.
 9. S3b: `agent.run` carries S10: a routine step that needs confirmation waits for a person, whatever the settings.
    Red owed in S3b; origin-uniqueness red (two starts for one occurrence) also owed there.
10. SCHED-3a: one shared "is not a person" predicate. Every exclusion today keys on workflow_definitions (0055:120;
    S1 0138:173, :192, :336, :520), so a schedule's principal would pass as a person (the S1 review warned of
    this). Red: a schedule principal is accepted as a decider, an issuance person or a role holder.
11. SCHED-3a: the trust trigger keys on the execution principal being a schedule principal, not on a delegation
    being present. Red: a schedule principal writes with no authority named and is accepted. Test: workflow
    automation, human and AI rows behave exactly as before. The company check must not depend on policy_inputs
    naming the company (S1 fix 6).
    AI routines: S1's guard resolves an AI row's delegation only against ai_employee_issuances and refuses
    otherwise, so an `agent.run` write naming a standing authority is refused today. SCHED-3a (not S3b) extends
    the AI branch: accepted only when the authority was issued to that same AI and its holder is the initiating
    human; the chat-issuance path is unchanged (test). Red: an AI row naming another AI's or another holder's
    authority is accepted.
12. SCHED-3a: an approval request raised by a schedule names the holder as requester, so the holder cannot approve
    their own scheduled request (S1 fix 1). Red.
13. SCHED-2a: the lease carries a token; finish and the authority check require the current token. Red: a stale
    claimer finishes after a re-claim. The definer is tenant-bound; red: the worker claims another tenant's row.
    Red for S2: with the clock one second before due, nothing is claimed.
14. SCHED-2b: fix the contradiction: `failed` is not terminal, or retry adds an attempt row under the same key.
    Red: retry creates a second effect.
15. SCHED-2b: split C12 into three controls (latestOnly fires all; `each` drops; past start fires backlog). Add
    switch-on: when scheduled work is turned on after a long gap, `each` fires at most a stated number per schedule
    (owner setting, Recommended 3) and lists the rest for a person. Red: 12 missed months create 12 drafts unasked.
16. SCHED-1 / SCHED-2a: one DST rule in fact: TypeScript computes key and dueAt; SQL stores them and checks only
    that keys increase. No SQL re-derivation of wall time. Parity test over the C8/C9 dates.
17. SCHED-3b: reds owed: expiry ignored -> still writes; edit widens scope without a new proof -> accepted; take
    over reuses the old authority -> accepted; company mismatch -> accepted.
18. RB-10: carries standing_authority_viewer_grants and C6 (it is the only user), C13, and a red for "opening a
    stored delivery after access is lost still shows it". Stored figures equal an on-demand run by that recipient
    (RB O6), currency partitions never merged. Split RB-10a (deliver, deliveries, viewer grants) and RB-10b (open,
    export on open with receipt, retention).
19. RB-10b: retention clears the stored copy only; the delivery row (who was sent what, when) stays. State that the
    re-check on open is the viewer's access to the report, not a re-run.
20. SCHED-RUN-1 / note text: delete "GL D9's automatic reversal ... needs a ruling"; REVERSE-1 follows GL amendment
    15. `ledger.run` (automatic month-end posting) stays undesigned until the owner rules on money.
Existing tenants
21. SCHED-4a: existing staffDiscussion rows and readers unchanged (test); a discussion entry without a message is
    still refused; the new channel has its own RLS line and unique key.
22. SCHED-2a: the schedule worker is bounded per pass (count and time) and its failure is isolated; test that
    booking-due work still runs when the schedule pass is slow or throws. Registrations receive only the worker
    pool today; say how the runtime pool reaches the handler.
23. SCHED-2a: test that with scheduled work off a saved schedule creates nothing, and that the banner shows.
Split, order, budgets
24. Split: SCHED-2a (tables, claim, lease, finish, worker, test-only kind; C1, C2) · SCHED-2b (pause, resume, end,
    catch-up, switch-on, retry; C11, C12 a-c) · SCHED-3a (authority, issue with proof, live check, policy branch,
    request claim, trust trigger, ADR; C3, C4, C5, C7 + 7, 10-12) · SCHED-3b (expiry, holder-loss sweep, take over,
    renew; C14 + 17) · SCHED-4a (inbox channel) · SCHED-4b (`notice`, suspension notices).
25. SCHED-2a builds no authority_id and no automation principal; SCHED-3a adds both. SCHED-2a exposes only the
    test-only kind: no real kind runs before SCHED-3a.
26. All: record the PostgreSQL shard each new test file joins and its headroom (preflight); no limit raised.
    RECUR-1 and SCHED-5 (declared record, drafter kind) record compile time before and after against 90 s.
    Records stay under 80 lines.
27. SCHED-3a: lands the ADR-0073 amendment before code review: standing authority, tenant-data schedules versus
    plan :3289, generalising S1's issuance. S3a adopts it for event routines; S1's chat issuance stays.
28. SCHED-3a: signed-in mode needs the passkey proof at issue; LOCAL_DEMO uses the demo actor. Test that the demo
    path is unreachable in signed-in mode.
29. SCHED-5 / RB-10 / S3b: "recipients must sign in here" and "AI asks before saving a schedule" are owner
    settings with the design's choice as Recommended (RB amendment 18). Always on: live authority, company and
    tenant isolation, S10.
30. RECUR-1: lists its operations in capability-children.ts; any assistant limit is an owner setting
    (ACCOUNTING-STATUS 17). A draft dated in a closed period is still created and is refused at Post, in words.
31. SCHED-2b: state the overlap rule (the next occurrence waits while the previous is claimed) and test it.
32. SCHED-4b: suspension and missed-run notices go to the company's owners through the same channel; a schedule
    whose holder left never fails silently (C14 stays).
33. S3b: the "routine authority = full role" setting makes the owner who set it the holder; it needs that owner's
    proof and its own red (a non-owner sets it).
34. All: a schedule principal holds no role, no membership and no grant of its own, ever (test in SCHED-3a).

CORRECTED BUILD ORDER
Wave 1 (start now, parallel): SCHED-1 · SCHED-2a (builds against the §2.1 signature; merges after SCHED-1) ·
        SCHED-4a inbox channel (first step: amendment 4's check). (AI-EMPLOYEE-S1 lands; owner answers D2/D3.)
Wave 2: SCHED-2b (after 2a) · SCHED-3a (after 2a, S1 on main, owner yes; serial with AI S2 on the policy files).
Wave 3: SCHED-3b · SCHED-4b (after 3a, 4a) · RECUR-1 (after 2b, 3a; lands on the Books chain in turn) ·
        S3b (after 2b, 3a, AI S2, S3a).
Wave 4: SCHED-5 (after 2b, 3b, 4b) · RB-10a then RB-10b (after 3a, 4a, RB-3b, RB-2b) · SCHED-RUN-1 notice (after 4b).
Migration packets ride the train one at a time: 4a, 2a, 2b, 3a, 3b, then consumers.
Eight block packets, about seven lane-days (4a and 4b are half days); four calendar days to RECUR-1, five to
scheduled reports, if the owner's yes and S1's landing arrive on day one.

FOR THE OWNER
1. Build can start today on the shared scheduler's calendar rule, its storage and the inbox change; it stays switched off outside the demo and changes nothing for existing companies.
2. One decision is yours before the permission part starts: a scheduled job runs as its own robot account on behalf of the person who set it up, with only that person's current rights, and stops when they lose access (my advice: yes).
3. By design nothing scheduled posts to the books, moves stock or confirms a booking without a person; recurring journals arrive as drafts for you to confirm. I checked this for the books only and have required a test that proves all three.
4. Ask your lawyer before any scheduled report is emailed or kept (customer and staff data, 30-day copies), and have your accountant confirm that a missed monthly journal is created late but dated on its original day.

## Orchestrator ruling (2026-12-11)
GO, 34 amendments adopted. Wave 1 launched now from origin/packet/TRAIN-3: SCHED-1, SCHED-2a (against the section 2.1 signature; merges after SCHED-1), SCHED-4a. SCHED-3a HELD for the owner yes on D2/D3 (an unattended run acts as its own robot account on behalf of the person who set it up, with only that person current rights, and stops when they lose access; identity ruling, AGENTS STOP (a)) and for AI-EMPLOYEE-S1 on main; the owner is asked now. RECUR-1 (GL-CLOSE-FX) waits for SCHED-2b and 3a as wave 3 says. Lawyer: emailed/kept scheduled reports. Accountant: a missed monthly journal is created late but dated on its original day.

## Owner decision addendum (2026-12-11)
Owner reply ~03:26Z, verbatim: "Yes, as recommended" (answering: "Should scheduled jobs run as a robot account with only their creator's current rights?").
D2/D3 APPROVED: an unattended scheduled run acts as its own robot account on behalf of the person who set it up, with only that person's current rights, and stops when they lose access. SCHED-3a is no longer held for the owner; it still waits for SCHED-2a and AI-EMPLOYEE-S1 on main, and it carries the identity ADR text itself.
