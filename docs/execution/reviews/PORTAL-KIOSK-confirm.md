VERDICT: FIX (11 numbered items, text-only, no redesign; 3 gate G0, 3 gate P1, 1 P3, 2 P4, 1 P5, 1 K2)

PLAIN-LANGUAGE SUMMARY
The rewrite fixed the big problem the right way: the customer portal and the shop tablet each get their own
locked-down database login that can reach only its own few functions. One sentence is still missing to make
that airtight (the safety test must also count permissions that every login gets by default).
21 of the 28 requested changes are fully in; 7 are in but leave a detail open. The rewrite also introduced
5 new slips; the main two: the note never says how the system knows which customer company a contact belongs
to, and one new database rule would jam customer sign-in after an abandoned attempt.
All 11 items are edits to the note, not a rethink. G0 can start once items 1-3 are written in.

Confirm read (identity/permissions) of docs/design-notes/PORTAL-KIOSK.md at origin/packet/PORTAL-KIOSK-DESIGN
a196500bc, against the first read (28 amendments, 62407ffbf / 3f216f180). Claims checked with git show against
origin/main 1875077fb (the note cites 506750fd; every cited range I printed still matches on the newer main).
Read-only: nothing edited, committed, pushed, checked out or run.

STILL OPEN (each marked with the slice it must be in the note before)

 1. [G0] A1: S-C1 must test EFFECTIVE privileges. Main revokes EXECUTE from PUBLIC function by function
    (0116:246, :460, :477; 0048:219) and I found no ALTER DEFAULT PRIVILEGES in 0001, 0002, 0007, 0008, 0048,
    0116 or the migration runner. The new roles hold USAGE on schema platform, so a later function whose
    author forgets the REVOKE is callable by the portal and kiosk roles: the ceiling then depends on every
    future migration remembering a line, which is a list again. S-C1 says "enumerate every privilege of the
    role from pg_catalog"; built on the roles' own ACL entries it would miss PUBLIC. Say:
    has_function_privilege / has_table_privilege / has_schema_privilege over every schema, PUBLIC included;
    red case = create a platform function with no REVOKE. Also say each wrapper overwrites (never reads) the
    tenant, environment, principal and request settings and clears the principal before it returns (the roles
    can call set_config themselves).
 2. [G0] A3: §4.0 names one role per audience, but §6.3 puts the PIN check, and so turn start, device renewal
    and enrolment request, in the identity process; portal sign-in is the same (ceremony rows are written by
    north_star_identity on main, 0116:102-104). Add the identity role to the portal and kiosk rows, list which
    new identity functions are reachable unauthenticated from each origin, and put north_star_identity's new
    grants in the S-C1 allowlist.
 3. [G0] The envelope change is a G0 deliverable (§4.3, §9) but its control (old staff receipts still verify)
    is K-C26 in slice K3, and §10 calls it "K3's change". §4.3 also cites it as K-C27, which is the kiosk_only
    control. Move the control to G0 or the change to K3, and fix the number.
 4. [P1] A9: pinned_party is "the contact's party at turn-on", but no member says which relation that is.
    contactPartyRelationId exists only on a party-audience exposure, exposures arrive in P2, two exposures
    may name different relations, and a contact-audience exposure names none. The P1 table, the P1 proof
    terms (A7) and the chain step "live party = pinned_party" all depend on it. Declare one contact -> party
    relation per contact type (release-level), say what happens for a contact with no party, and what a
    release that changes the relation does to live access rows.
 5. [P1] A4: the added CHECK(purpose<>'portal' OR consumed_at IS NULL OR account and credential NOT NULL)
    collides with main: starting any new prompt marks the browser's pending ceremony consumed
    (apps/api/src/contact-identity.ts:382; one pending row per browser, 0116 contact_pending_ceremony).
    Scenario: Morgan opens portal sign-in, cancels, tries again or opens an X14 link. The supersede UPDATE
    sets consumed_at on a portal row with no account, violates the CHECK, and every later prompt from that
    browser fails. Key the rule on verified_at (0130:25), or exempt the supersede; and state that a portal
    session is minted from a verified assertion, since consumed_at on main also means "superseded".
 6. [P1] A7: name the decision kind and the permission that gates turn-on, revoke and transfer (the note
    says only "the owner"). contact_credentials has no enrolment date or enroller column (0116:24-30); say the
    terms take them from contact_enrollments for the account's current generation, and carry that generation.
 7. [P3] A13: contact_recipient installs each grant's issuer as the transaction principal (0116:119-120), and
    the peek calls it once per grant. The exposure's field check that follows would then run under the last
    grant's issuer, not the portal issuer. Main re-installs explicitly for this reason (0128:398-399,
    "Checking the original issuer may have installed its authority"). State the re-install, with a control.
 8. [P4] A15: 0127 is a one-column state move plus trust rows; a create is more. §3.2 refuses posting, stock,
    ledger, workflow and confirmation, but not what 0127's own edge test also refuses (formula rules bound to
    the operation, parent-scoped child relations, 0127:117-120). The note also does not list what the SQL
    writer must reproduce from the staff create. I did not trace where main assigns record numbers, defaults
    and field validation; the note must say, refuse what it does not reproduce, and add a control that a
    portal-created record passes the same checks as a staff create with the same input.
 9. [P4] A17: on main X14 upload bytes sit in the shared platform.document_upload_staging with principal_id =
    the contact account, inside the tenant's 40 MB pool, never its last 20 MB (0128:205-214). The note says
    "own staging store" but not whether bytes go there or in a new table. Say which. If shared: keep the pool
    rule and give the per-account numbers. If new: the scanner process and its grants change and are a
    critical path. Either way state the scanner's rule for a stage whose record does not exist yet (0136
    formCreate does this for staff).
10. [P5] A19: (a) main also withholds the session once a matching payment has arrived (NOT paid.present,
    0117:610-615); the note's predicate drops it, so a paid invoice keeps showing Pay until booking.
    (b) card_can_reveal calls card_may_operate -> ledger_may(company, permission, resource) (0117:167-172).
    ledger_may takes no principal; I did not read its body, but if it reads the ambient principal, as
    document_granted does (0048:44-51), the note must say whose principal the reveal reader installs: with
    none the link never shows, with the portal issuer it silently needs that person's card permissions.
11. [K2] A21: "every failure writes pin-fail" and "a locked person still costs one hash" leave open whether a
    submission made during a live lock is counted. If it is, someone can burn the 30-failure lifetime cap and
    grow the undeletable event table without one guess being evaluated. State: a submission refused by a live
    lock writes no pin-fail, extends nothing, and is logged at most once per window.

NEW DEFECTS THE AMENDMENTS INTRODUCED (index into the list above)
- Item 3: envelope change and its control sit in different slices; wrong control number in §4.3.
- Item 4: pinned party has no defined source (from A9).
- Item 5: new ceremony CHECK breaks main's supersede of a pending prompt (from A4).
- Item 7: peek loop leaves the wrong issuer installed for the field check (from A13).
- Item 11: lock-period submissions undefined in the new failure store (from A21).
Non-blocking: P-C15 is slotted P1 but P1 serves no list (move to P2). K1: three pending enrolments per tenant
lets anyone hold all three slots; let the owner's confirm screen clear them.

AMENDMENT BY AMENDMENT

A1  PARTLY §header, §4.0, §4.3, S-C1/S-C3/S-C4. The design is right and no longer a guard list: separate
    LOGIN NOINHERIT roles with EXECUTE only on wrappers is the 0116:3 shape, staff entries are not granted,
    the staff request context is untouched. It fails closed for explicit grants; for PUBLIC grants it does so
    only if S-C1 is written as item 1 says. Verified: time_apply reads tenant, principal and request ID from
    settings and compares the actor envelope to them (0133:207-218), so the kiosk wrapper can drive it.
A2  CLOSED §4.1 sessions, §5.1, §5.2, S-C2, P-C11, K-C11.
A3  PARTLY §4.0 table, kiosk_realms. Origin, cookie and role named; identity role missing (item 2).
A4  CLOSED as asked §4.1 ceremonies, P-C12, P-C13; both constraints match main (0116:64, 0130:27, :312).
    New defect: item 5.
A5  CLOSED §1, §5.1, P-C14. Matches main (credential_id UNIQUE, lookup by ID at contact-identity.ts:481-490).
A6  CLOSED §4.1 contact_portal_events (own table, per-type CHECK, grain stated), §6.1 read budget, P-C8,
    P-C15.
A7  PARTLY §1, §4.1 granted_proof, P-C17, door 8. Terms named; kind, gating permission and source of the
    enrolment facts missing (item 6).
A8  CLOSED §6.1, revoked_reason 'recovered', P-C16. Matches where main bumps the generation.
A9  PARTLY §3.1, §4.1, §5.1, §6.1, P-C18..20. Fail-closed rule and contact liveness are in; the pinned
    party has no defined source (item 4).
A10 CLOSED invariant 1, §5.1, P-C21, door 7; packet claim 1 corrected. The reader is named a new disclosure
    path with its own SQL, tests and controls. document_fields(...,'view') matches 0116:124. Row-access
    dependency recorded.
A11 CLOSED §3.1, §5.1, §7, P-C22..25 (allow-list visibleStates, file types refused, relation titles, sort).
A12 CLOSED §5.1, §7, P-C26 (seven ID classes, status and bytes).
A13 CLOSED as asked §5.1, P-C27, P-C28. New defect: item 7.
A14 CLOSED §1, §7, P3 check. 24 h and single redemption match 0116:55, :76.
A15 PARTLY §5.1 Create, §6.1, P-C30. Contradiction resolved the right way and matches 0127 (HUMAN /
    account_id, :274-286; memberships are per staff principal, 0025:47-51). Parity with the staff create
    missing (item 8).
A16 CLOSED §5.1 Create steps 4-5, P-C29.
A17 PARTLY §3.2, §4.1 contact_portal_upload_stages, P-C31. Key, author and limits stated; store and quota
    numbers not (item 9).
A18 CLOSED §3.2, §5.1, §6.1, §7, P-C32..35, door 9. Trigger test matches 0127:121-123.
A19 PARTLY §3.3, §5.1 Pay, §9, §10, P-C36, door 10. Tier Critical, party pinning and 23 h are right
    (0117:54, :58, :610); one condition of main's rule is missing and one is unowned (item 10).
A20 CLOSED §4.2 enrolments/devices, §6.2, §6.4, K-C12, K-C13.
A21 CLOSED on every point asked §4.2, §6.3, K-C4, K-C5, K-C14..16: failures only, sliding windows, own
    store, device bucket, lifetime cap per PIN generation, notice to person and owner. 0049:3-15 confirms the
    old spender counts every call in one 15-minute window and is rightly dropped. Remainder: item 11.
A22 CLOSED §6.3, §7, K-C17.   A23 CLOSED §6.3, §7, Q11.
A24 CLOSED §4.2 kiosk_turns, §5.2, §6.2, K-C18..20.
A25 CLOSED §4.2, §6.3, K-C21, K-C22.
A26 CLOSED §5.2, §7, K-C23. Matches main: company comes from the record (0133:265-273), own clock-out by
    principal alone.
A27 CLOSED §3.4, §5.2, §10, K-C24..26 (control slot: item 3).
A28 CLOSED §4.2 kiosk_first_codes, §6.3, §7, Q2, K-C27, K-C28, door 11. Invitation kinds match 0045:46.
F1-F9 and doors D1-D6: all folded (§2, §11 doors 7-12); packet claims 1 and 5 corrected.

NOT VERIFIED
- Two-revision and whole-tree git commands were blocked in this session, so I read the amended note and
  packet whole rather than as a diff, did not diff 506750fd against the current main, and checked for a
  default-privilege rule only in the files named in item 1, not in all 139 migrations.
- I did not read ledger_may (item 10b), where the staff create assigns numbers and validates fields (item 8),
  how identity binds columns on a ceremony row, or which process holds which database login.
- No code or database ran; controls are judged as written, not executed.

## Orchestrator ruling (2026-12-10 15:35Z)
Fold all 11 items into docs/design-notes/PORTAL-KIOSK.md (text only, no redesign). For item 4 take the reviewer's
direction: one release-level contact -> party relation per contact type; a contact with no party gets no portal;
a release that changes the relation revokes live access rows for affected contacts until re-confirmed. For item 5
key the CHECK on verified_at. No further confirm read on the note; the G0 build gets a Critical (Mythos) code read
that checks items 1-3 in code and controls.
