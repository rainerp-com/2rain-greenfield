# PORTAL-KIOSK — design read (Mythos 5.2)

```text
VERDICT: BUILD WITH AMENDMENTS (28 numbered; each is marked with the slice it must be in the note before)

Critical design read (identity/permissions) of packet PORTAL-KIOSK-DESIGN.
Read: docs/design-notes/PORTAL-KIOSK.md and docs/execution/packets/PORTAL-KIOSK-DESIGN.md at
origin/packet/PORTAL-KIOSK-DESIGN 62407ffbf; claims checked against origin/main 506750fd6 with git show.
Read-only: nothing edited, committed, pushed, checked out or run. No product code or database ran; every
finding below is from reading SQL/TS text on main.

SUMMARY
The two invariants (portal is a home, not a permission model; a kiosk narrows, never widens) are the right
ones and nothing here asks for a redesign. But as written the note does not yet deliver either:
- G0's ceiling is enforced by a list of guards on a role that otherwise treats the principal setting as full
  staff authority, so a missed entry fails open (A1).
- The portal's create path, file path, pay path, ceremony change and audit change each contradict what is on
  main (A4, A6, A15, A17, A19).
- The portal's live record reader is a new disclosure path that reuses X14's permission IDs, not "the X14
  check re-run"; packet claim 1 overstates it (A10).
- Packet claim 5 (PIN limits "through the existing staff_attempts spender") is false: the spender counts
  calls, not failures, and has one fixed window (A21).
All are fixable with patterns already on main: the 0116 role split and the 0127 purpose-built writer.

WHAT I VERIFIED AS TRUE ON MAIN
The §2 table citations I printed do match 506750fd6: 0116:15-23, :24-30, :41-56, :57-67 (:64), :68-76,
:77-103, :107-140, :157-159; 0130:22-29 and :293-319; 0127:9; 0128:17; 0130:60; 0117:47-70 (:56 proof);
0045:21-30, :63-73, :76-81; 0049:3-15; staff-identity.ts:439-450; 0118:153, :227; 0123:3-18, :97-110;
surface-presentation-schema.ts:89-91; 0133:207, :215-220, :296, :361-372; request-context.ts:16-18, :73-78,
:39-58; semantic-operation-gateway.ts:1796-1805; document-template-schema.ts:104-148; patch.ts:578-581;
contact-http.ts:44-45 and the Task read near :397; X14-CUSTOMER-LINKS.md:108; TIME-CLOCK.md:619, :641-643;
plan :849-863 and :871-892. The "2026-12-10" ruling date is consistent with the commit date
(2026-12-10 03:18 UTC).

CLAIMS ABOUT MAIN THAT ARE FALSE OR DO NOT HOLD
F1. §4.2 / packet claim 5: "Attempts reuse staff_attempts buckets through staff_spend_attempt". The spender
    hardcodes a 15-minute window and counts every call, not failures (0049:9-13). All three buckets are
    stated in failures, so none can use it as is, and the 10 / 24 h bucket also has no window. See A21.
F2. §4.1 ceremony alter names only the num_nonnulls check. 0130:27 added contact_ceremony_sign_terms
    CHECK(purpose='redeem' OR (grant_id, account_id, credential_id all NOT NULL)); a 'portal' row with no
    grant violates it. See A4.
F3. §4.1 "portal has neither and requires account_id": contact sign-in is usernameless (no allowCredentials,
    contact-identity.ts:372-376; resident key required at :367), so no account is known when the ceremony row
    is created.
F4. §5.1 "the sign-in page lists companies only after the passkey assertion": a credential belongs to exactly
    one account in one company (0116:15-30; lookup by credential_id, contact-identity.ts:481-490). One
    assertion proves one company. See A5.
F5. §4.1 events alter: contact_access_events.entity_id, record_id, definition_id, release_id are NOT NULL
    (0116:82). portal-signin/-signout/-grant/-revoke have no record or definition and cannot be inserted.
F6. §5.1 create: "calls the released create operation through the gateway ... executing principal is the
    contact's ... authorizeOperation as today". A contact account has no row in current_policy_memberships
    (0025:51), so authorizeOperation refuses. On main the customer's write does not go through the gateway
    at all: X14 Decide is a purpose-built SQL writer that records HUMAN / account_id (0127:274-286).
F7. §3.2 "A files field uses the FILES-STAGING staging route": that route is keyed by the staff principal from
    document_identity() and granted to north_star_runtime (0136:14, :124, :175-188, :214). X14 uploads are
    keyed by grant (0128:17-20). A portal session has neither key.
F8. §3.3 / P5 "shows the hosted pay link of an existing staff-confirmed collection": main reveals the checkout
    session only to the staff actor who confirmed it (0117:610, col.actor = address_principal() AND
    card_can_reveal). Showing it to a contact is a new reveal rule. §10 "db/migrations/** (every slice except
    P5)" and P5 tier "Standard" follow from the wrong premise. See A19.
F9. §1 scenario "Staff enrolled Morgan's passkey last month ... Waiting for you (2)": grants live at most 24 h
    and redeem once (0116:55, :76). Waiting rows vanish within a day and an already-opened row is dead on a
    second device. Not a security fault; the scenario and the P3 "Test it yourself" should say so.

AMENDMENTS

--- Must be in the note before G0 ---

A1. Make the ceiling fail closed. On main, authority is the principal setting alone: document_identity() reads
    only the three settings (0048:37-42), document_granted joins memberships on it (0048:44-51), RLS keys on it
    (0002:33, 0025:113-150), and the time and worker resolvers read it (0133:207, :375; 0123:97-110). A kiosk
    turn sets that setting to a real staff principal on the runtime role. §4.3 then relies on "every other
    entry refuses a non-staff audience", which is a list.
    Failing scenario: G0 guards the gateway and the entries someone remembered. A kiosk turn for Ben calls
    platform.contact_record_activity (granted to north_star_runtime, 0116:445-461; needs only type view and
    record read) or stage_document_upload (0136:214). Each sees principal = Ben, no audience check, and
    answers with whatever Ben's role allows off the kiosk: who was sent what on a customer's record, or a
    file staged from a wall tablet behind a 6-digit PIN.
    Amend to one of: (a) a separate database role per audience, as north_star_contact (0116:3), with EXECUTE
    only on the kiosk/portal wrappers, which resolve device -> turn -> principal inside SQL (the
    time_own_clock_out wrapper shape, 0133:361-363); or (b) keep the guard list but add an inventory-derived
    control that enumerates every function and table grant of the serving role and every HTTP route, and fails
    on any entry not classified staff-only / kiosk / portal. Also state that an absent audience setting never
    means "staff" inside an entry that accepts kiosk or portal.
    The inventory must also classify the non-gateway entries the task named and I did not read: the
    assistant endpoint (apps/api/src/assistant-endpoint.ts), report reads and document downloads.
A2. Add the missing isolation controls to §8. The fixture has two tenants but no control removes a tenant
    predicate. Add: portal session of tenant A presented at tenant B's contact origin; kiosk device of
    tenant A at tenant B; and the inverse of S-C1 for a kiosk turn (turn token reaches a staff route).
    Scenario: the portal session lookup drops the tenant predicate (handle_digest is a global primary key);
    a session from tenant A's realm is accepted at tenant B's origin and no test in §8 turns red.
A3. Name the origin, cookie and database role for each of portal and kiosk. Scenario: if /kiosk is served on
    the staff application origin, a mechanic's staff passkey sign-in on the shared tablet shares a cookie
    jar and script origin with the kiosk; if the portal session reuses __Host-contact-session
    (contact-http.ts:44-45), opening a waiting task overwrites the portal session.

--- Before P1 ---

A4. Complete the ceremony migration: change contact_ceremony_sign_terms (0130:27) as well as the num_nonnulls
    check; bind account_id and credential_id at consumption, not creation (F2, F3). Add controls: a 'redeem'
    or 'sign' ceremony can never mint a portal session, and a 'portal' ceremony can never redeem a grant
    (main already checks purpose='redeem' in contact_redeem, 0130:312; the portal side needs the mirror).
    Scenario: Morgan answers a redeem prompt for one 24-hour grant; without the mirror check that assertion
    is accepted as a portal sign-in and yields a 12-hour session over every exposed record.
A5. Delete the company chooser. Session company = the credential's account company, never a choice (F4).
    Failing scenario: the chooser is built by matching contact_id across companies (a tenant-shared contact
    type has one contact_id in two companies' accounts). Morgan's company-A passkey opens the company-B
    portal; company B's recovery bumps only its own account generation (0116:379) and does not shut it out.
A6. Specify the event rows that can actually be written (F5): either relax the NOT NULLs with a per-type
    CHECK, or a separate portal event table with the same immutable trigger. State the grain of portal-list
    (one row per page with exposure and count, or one per record); P-C8 cannot be tested until this is fixed.
    Add a read-rate limit per session: the table is append-only and undeletable, so a contact polling a list
    grows it without bound.
A7. Name the staff decision kind and proof terms for portal turn-on, revoke and transfer. Kiosk enrolment has
    enrolled_proof; contact_portal_access has only issuer_id. Terms must name company, contact, the contact's
    party, and the credential's enrolment date and enroller. Scenario: X14 passkeys were enrolled attended,
    for single 24-hour grants; turn-on silently promotes that credential to standing access with no reviewed
    terms on record.
A8. Recovery must revoke portal access, not only sessions. Recover needs issue and enroll
    (0116:123, :338, :343-344) but the recoverer need not be the portal's issuer. Scenario: Ana turned the
    portal on and holds the disclose permissions. Raj, who has issue and enroll but none of the per-field
    disclose permissions, recovers Morgan's account to a passkey he holds (15-minute token to himself). He
    now holds a standing portal that discloses under Ana's authority: every exposed record, the create
    form, and every waiting approve/sign task. In X14 the same act reached at most the live 24-hour grants.
    Require the issuer to turn the portal on again by proof after a recover, and show the recover on the
    Record.

--- Before P2 ---

A9. Relation changes must fail closed. In X14 a changed recipient kills the grant (binding comparison,
    0116:187-190). In the portal the audience path is evaluated live with no staff act.
    Scenario 1 (party audience): a clerk with ordinary edit rights and no issue/disclose authority changes
    Morgan's contact record from Ridgeway to Summit (or mis-picks it). Morgan's next page load lists Summit's
    invoices and balances.
    Scenario 2 (contact audience): a dispatcher mis-picks Morgan as contact on another customer's job; it is
    disclosed at once, with no review screen naming the recipient (X14 has one).
    Amend: pin the party on the access row at turn-on and close the portal when the live contact -> party
    value differs, until the issuer re-confirms by proof; for the contact audience, when the type also has a
    party relation, require record party = pinned party. Add contact-record liveness (not archived), as
    contact_recipient does at 0116:138-139; §5.1 omits it. Add controls for the second hop and for an
    archived contact.
A10. Flag the unflagged one-way door: live values replace X14's staff-reviewed snapshot. X14's ruling was
    "Publish a dated customer-facing snapshot. Reissue for each new version ... keeps the boundary at the
    document and fields the dispatcher reviewed" (X14-CUSTOMER-LINKS.md, open question 2). The note says it
    supersedes :108 only. With the portal, any staff edit to an exposed field is customer-visible at once,
    whoever made it. That needs its own §11 door and owner ruling, and packet claim 1 should read "a new
    reader that applies the same issuer authority and per-field permission IDs", not "re-runs the X14 check".
    Also add to §5.1 what X14 checks and the chain omits: the issuer's view authority on the type
    (document_fields(...,'view'), 0116:124). X6 says row access "comes later" (X6-WORKERS.md:3); record that
    the portal must intersect with the issuer's row access the day it lands.
A11. Close the field-shaped leaks in §3.1:
    - Relation fields: "unit" is a link; its caption comes from another type. Scenario: a job's exposed
      "assigned to" or "unit" field prints the target record's title, which no customer_disclose permission
      covers. Require the target's title field to pass its own disclosure check, or omit the field.
    - File, signature and generated-document field types: refuse in disclosedFieldIds (scenario says "no
      generic file download"; nothing in §3.1 enforces it).
    - Sort, filter and count: only on disclosed fields, server-resolved. Scenario: sorting the list by an
      undisclosed margin field ranks the customer's jobs by margin.
    - hiddenStates is a deny-list, so a state added later is visible by default. Scenario: the owner adds
      "Credit hold" or "Disputed" next year; every portal shows those jobs. Use an allow-list
      (visibleStates) or make the compiler refuse a release where any state of an exposed type is
      unclassified.
    Controls owed for each, plus one for hidden-state and archived absence (none today).
A12. Refusal uniformity: state that "This item is not available to you." is byte- and status-identical for
    unknown, archived, hidden-state, other-contact, other-company and other-tenant IDs, with one control.
    Scenario: an unknown ID answers 404 and another customer's ID answers the sentence with 200; Morgan
    walks IDs and learns which records exist.

--- Before P3 ---

A13. Waiting rows must pass the full live-grant test and disclose nothing the grant has not yet disclosed.
    §5.1's predicate (open, unexpired, unrevoked, this account) omits contact_live_grant (0116:172-193).
    Scenario: quote Q-63's contact is changed from Morgan to Pat, or the issuer loses authority. X14 would
    refuse the redeem, but Morgan's portal home still shows "Approve quote Q-63 (CAD 480)". The amount is not
    in the exposure's disclosedFieldIds at all. Amend: each row passes the live-grant binding (a read-only
    variant; the current one takes the account FOR UPDATE), and shows the link label plus only fields the
    exposure discloses. Control owed.
A14. Correct the scenario and P3 check for 24-hour, single-redemption grants (F9), and say what the row
    shows after it was opened on another device.

--- Before P4 ---

A15. Resolve the create path's contradiction (F6). As written either authorizeOperation refuses every portal
    create, or contacts are given role memberships, which is the second permission model invariant 1 forbids.
    Also a PostgreSQL function cannot call the TypeScript gateway, so "inside one PostgreSQL function" (§5
    title) and "through the gateway" cannot both hold; the session/access check and the insert would sit in
    different transactions, and a revoke between them is not excluded by §6.1's locks.
    Amend to the 0127 shape: a purpose-built SQL writer that holds the session, access, issuer, pointer and
    policy locks, checks the form against the pinned release, inserts, and records HUMAN / account_id.
    State under whose authority the by-hand create rules are evaluated.
A16. Keep the issuer's authority out of the write. The X14 reader installs the issuer as the transaction
    principal (0116:119-120, :351-352). Scenario: the portal function does the same for the disclosure check
    and then performs the create in that transaction; the record is created with the issuer's permissions and
    attributed to staff. Control: created_by and the trust rows name the contact account, and no statement in
    the create runs while the principal setting is the issuer.
A17. Files: say which staging store, which key and which quota a portal upload uses (F7); count, size and
    type limits per form submission; scanner rule as X14. Staging per staff principal cannot be reused as
    is. Scenario: built on the staff route, the upload either fails for every contact (no staff principal)
    or runs under the issuer's principal and spends the issuer's quota with the issuer as file author.
A18. Missing by-hand rules, each with a control:
    - Refuse a form whose created record matches any workflow trigger, as X14 Decide does for moves
      (0127:121-123: recordTransitioned and conditionOnRecord on the type). "No workflow effect on the
      operation" does not cover a trigger on the type. Scenario: a conditionOnRecord workflow on Service
      request sends an email or books a technician; a customer can now fire it at will.
    - linkChoices must be checked in the writer, not offered in the UI. Scenario: POST with another
      customer's unit ID. The refusal sentence "{field label} {reason}" must not distinguish "not yours"
      from "does not exist".
    - Uniqueness: refuse input fields with a uniqueness rule, or make the refusal generic. Scenario: a "PO
      number" field answers "already used", which confirms another customer's record.
    - Create cap per account (per hour, and open records in the landing state). Scenario: one contact files
      10,000 requests; the dispatcher's list and the SR number sequence are consumed.
    - Free text from customers is rendered as text only in the staff app.
    X14's own note says anonymous or new-record intake "would need its own identity and abuse model"
    (open question 4); cite it and say this section is that model.

--- Before P5 ---

A19. P5 is a new reveal path and is tier Critical (F8). Specify the reader: collection company = session
    company, collection.party = the access row's pinned party, invoice inside the contact's exposed set,
    status awaiting, unexpired, card_can_reveal true. Scenario: with only "invoice is listed" as the test, an
    invoice whose contact is Morgan but whose collection.party (0117:54) is another customer shows Morgan
    that customer's checkout. Control: another party's collection never yields a session ID. Note the
    23-hour expiry (0117:58) in the scenario. X14.md:108 also excluded "payment links"; add it to the
    superseded lines.

--- Before K1 ---

A20. Bind the enrolment proof to the device. §9 K1 says the owner "confirms Set up this tablet" on a phone;
    nothing ties that confirmation to the tablet's key.
    Scenario: an attacker (or a mechanic at home) opens /kiosk on their own laptop while the owner is setting
    up the wall tablet. Two pending requests exist; the owner confirms the wrong one. The laptop is now an
    enrolled kiosk for that company, with the roster names and unlimited time to try PINs within the limits.
    Amend: the proof terms carry the device public-key digest and a short code shown on the tablet and
    typed or scanned on the phone; pending enrolments are rate-limited and expire in minutes. Control owed.
    State residuals plainly: a WebCrypto non-extractable key is not hardware-bound, so a copied browser
    profile is a copied device; the device session renews forever. Add an absolute re-enrolment age or
    "no successful turn in N days" expiry, and owner-visible last-seen.

--- Before K2 ---

A21. Write the real attempt store (F1). A new counter that records failures only, with a per-bucket window,
    and a per-PIN-generation lifetime count.
    Scenario 1: with the existing spender, every PIN submission is an attempt. Ben's sixth correct PIN in
    15 minutes is refused, and the 21st submission on one tablet, right or wrong, locks it for the rest of
    the window: a crew of 21 at shift start.
    Scenario 2: fixed windows allow 5 guesses at 14:59 and 5 more at 15:00.
    Scenario 3: 9 wrong guesses a day never trip 10/24 h. A patient co-worker gets about 3,300 guesses a
    year per person with no alarm. Add a lifetime cap per PIN generation, tell the person on their next good
    turn how many wrong attempts were made, and notify the owner.
    Controls owed for the device bucket and the lifetime cap (K-C4/K-C5 cover only the two person buckets).
A22. Refuse weak PINs. With only 10 guesses allowed, guessing still works if people choose 123456, 111111 or
    a birth date; a small set of common 6-digit PINs covers a large share of human choices. Refuse
    sequences, repeats and a deny-list at set time, in the identity process. Control owed.
A23. Lockout is a denial vector; decide it knowingly. Scenario: anyone at any tablet types 10 wrong PINs
    under Ben's name. Ben's PIN is disabled tenant-wide; a kiosk-only Ben (K4) cannot clock out, and his
    open entry runs until the owner resets. Recommend the person-wide limit lock the name on tablets and
    alert the owner, with an attended reset by a lead, rather than a silent tenant-wide disable.
A24. End the turn when the person leaves. The turn lasts 90 s and 3 actions; the screen returns to names
    after 5 s. Scenario: Ben clocks in and walks off; within 90 s the next person replays the still-live
    turn token and clocks Ben out. Amend: the server ends the turn on the clock action's success and on
    the return to the name grid; the device signs each turn start (PIN submission) with the device key, so
    a copied cookie alone can never open a turn. Scenario for the second half: a mechanic copies the
    24-hour device cookie each morning and clocks in from home; the entry says "on Shop tablet · Bay 2".
    Controls owed: turn expiry, action count, turn start without device signature.
A25. Add structural controls: the runtime and kiosk roles have no SELECT on kiosk_pins and no EXECUTE on the
    PIN verifier (grant inventory); kiosk_events never carries a PIN or digest.
    Scenario: a later migration grants the runtime role SELECT on kiosk_pins for a "has a PIN" badge; the
    hashes of a 10^6 space are then one query from an offline guess of every PIN, and nothing turns red.

--- Before K3 ---

A26. Clock-in from a kiosk must be limited to the jobs the kiosk shows. The ceiling admits the clock-in
    operation; its input is any recordId, and time_apply takes the company from the record (0133:267-273).
    "Intersected with the device's company" is stated for the list only.
    Scenario: Ben also has a membership in company B. From the Northline tablet he posts a company-B job
    ID; main's checks pass, and a company-B time entry is written with Northline's device as evidence.
    Amend: the kiosk wrapper requires record company = device company and record in the "mine" result for
    the principal, under the same locks. Say whether own clock-out of an entry from another company or
    block is intended (main allows a person to stop any own clock, 0133:223-232). Control owed.
A27. "The kiosk renders only jobFieldIds" must be a server projection, with a control that the response
    body contains no other field. Scenario: the saved view also selects customer name and price; the
    tablet's JSON carries them and anyone with the browser tools reads them. Also confirm the ceiling's
    query ID cannot be run with caller-supplied filters or without the currentRecord operand (X6 W5 refuses
    client replacements; say the kiosk path goes through the same check). List the time_apply / evidence
    change (actor envelope gains audience, device, turn) in §10 as a critical path of K3 with a control that
    existing staff receipts still verify.

--- Before K4 ---

A28. kiosk_only must be refused in every path that mints a staff credential or session, not only sign-in:
    invite, recover and spare invitations (0045 staff_invitations kinds) and the 0049 login creation. K-C9
    covers sign-in alone. Scenario: the owner or an admin runs "recover" on Dev's kiosk-only account; Dev
    now has a passkey and a full staff session while the roster still treats him as PIN-only. Define the
    one conversion path (owner proof clears the flag). Specify the one-time first-PIN code: length, expiry
    in minutes, single use, bound to that device, with its own attempt bucket (it is not in §6.3).
    Scenario: a 6-digit code with no bucket is a second, unlimited PIN-setting path. Add a §11 door: K4
    also supersedes the second half of TIME-CLOCK door 10 ("no worker without a sign-in", :619-620); the
    note names only the shared-device half.

KIOSK RESIDUALS THE NOTE SHOULD STATE (no amendment beyond the ones cited)
- Audit names the PIN's owner, not the person at the tablet. The time entry, the receipt and pin-fail
  events all say "Ben" when Ana types Ben's PIN or guesses at it. Door 3 (method kiosk-pin, assurance low,
  device in evidence) covers this for time entries; say the same for pin-fail and pin-lock events, and
  that staff time lists show the kiosk marker wherever the entry is approved or billed.
- Impersonating another worker needs that worker's PIN: a shared PIN (buddy punching) is not preventable
  here, a guessed one is bounded by A21-A22, and a replayed turn by A24.
- A stolen enrolled tablet keeps working until the owner revokes it: the thief sees the roster names and
  can try PINs within the limits; with a shoulder-surfed PIN they can clock that person in or out and see
  that person's job fields. A20's expiry and last-seen bound the time; nothing else does.

ONE-WAY DOORS NOT FLAGGED (add to §11)
D1. Live disclosure replaces reviewed snapshots (A10).
D2. A contact credential enrolled for single 24-hour grants becomes a standing credential (A7).
D3. External parties can create records (A18; X14 open question 4 reserved this for its own ruling).
D4. A contact can be shown a hosted checkout session (A19; supersedes X14.md:108 "payment links").
D5. A staff account can exist with no passkey (A28; second half of TIME-CLOCK door 10).
D6. The request context gains audience and ceiling, and the trust actor envelope gains audience, device and
    turn: every stored receipt shape after G0 carries them. Door 3 covers the kiosk values, not the shape.

WHAT IS SOUND AND SHOULD NOT CHANGE
- No portal-scope grant; contact_sessions stays one per grant; opening a task reuses the grant's redeem
  ceremony with the extra passkey tap (Q1).
- Disclosure authority = the turning-on staff member's live authority, closing when it is lost (door 2, Q3).
- Audience path limited to stored to-one relations, two hops at most (door 5).
- No customer-started payment in v1 (Q4).
- Kiosk turn runs as the mechanic's own principal through time_apply, HUMAN only, with main's per-person
  lock and clock-in permission checks unchanged; no lead clocking others (Q9).
- Devices, roster and PINs as identity facts outside the release; PIN check and pepper in the identity
  process only; 6 or 8 digits, 4 refused.
- Uniform sign-in refusal sentence; usernameless sign-in gives no account enumeration.

NOT VERIFIED
- I did not read how the serving process sets the principal setting on a connection, the gateway outside
  :1780-1815, time_evidence's strictness about extra actor fields, or the compiler. A1 and A27 rest on the
  SQL entries cited, not on a full inventory; I did not count the runtime role's grants.
- I did not read the assistant endpoint, the report reads or the document download routes, so I cannot say
  whether a portal or kiosk context could reach them; A1's inventory must classify each.
- A22's claim about common PIN share is general knowledge, not measured here.
- X15-CARD-PAYMENTS.md and X6-WORKERS.md were searched, not read end to end.
```

## Orchestrator ruling (2026-12-10)
BUILD WITH AMENDMENTS accepted, but identity/permissions: unlike the other designs, the amended note gets a CONFIRM design read before any code. The lane folds all 28 amendments (A1 fail-open ceiling first: use the 0116 role split / 0127 purpose-built writer pattern so a missed entry fails closed), corrects every false claim (F1 staff_attempts spender etc.), records Status: AMENDED and stops.
