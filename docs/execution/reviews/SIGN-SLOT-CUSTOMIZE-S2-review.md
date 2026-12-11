VERDICT: MERGE (no production defect found; 5 control/test gaps and 6 wording items below, none blocking)

Packet SIGN-SLOT-CUSTOMIZE-S2, tip a8ac3eb43 against origin/main 506750fd6 (merge base = main tip), 22 files.
Basis: static read only. Nothing was run (no pnpm, no PostgreSQL); full CI was still running and was not consulted.
Every "would turn red" statement below is from reading the SQL and the test, not from executing a mutation.

====================================================================
A. PRODUCTION — what was checked, and the result
====================================================================
No numbered FIX items. The paths you ranked first hold on reading:

Wrong revision / stale consent
- 0138:95-182 signature_staff_terms is 0130:444-523 byte for byte except the two S2 edits (retired fence at :153, C12 at
  :170-175). The void branch is unchanged. No migration 0131-0137 redefines it or signature_record_lines.
- Terms still take consent from the live slot (:182). signature_staff_commit (0130:532-535) re-derives terms and refuses
  on any difference, so a C12 object can never be committed (current_terms<>terms -> NULL).
- C12 (:171-175) runs under the release pointer FOR SHARE and after every other refusal, including the view check at
  :162, so a staff member without view learns nothing. A stored row that is not JSON compares as NULL -> refused
  (fail closed). The cross-locale insert that 0130:573 used to accept is now refused before it.
- API: confirm() (contact-identity.ts:292-325) still lets the digest decide; the client-supplied consent only picks the
  sentence. C12 passes through the new catch as itself; only StaffAccessRefused on a request becomes C13g.
  parseReviewedConsent bounds (240 chars, 1..1,000,000) are wider than the model's (CanonicalId max 180,
  ConsentRevisionSchema max 1,000,000), so a legal slot cannot be refused at /begin by the optional field.

Retired slot
- :153 refuses any slot carrying a lifecycle key. The key sits on the documentFields entry that platform.signature_slot
  returns (compiler/documents.ts:153 reads field.lifecycle on the same entry), so the fence reads the right place.
- Signing on an existing grant and reissue (contact_staff_terms 0130:643,677-678) do not read lifecycle; they are closed
  by the fence instead: retiring needs a publish, and contact_live_grant (0130:281-283) dies on any release/fence change.
  That is the design's choice (terms function only); not reopened.

Wrong signer / second live link
- signature_live_grant (:16-29): grant at the obligation's current pointer, same tenant/environment/company, not
  revoked, inside its window, account generation equal, realm equal (contact_realms has one row per tenant and
  environment, 0116:9-12, so the join is a real "unchanged" test), release and fence equal to the live pointer.
  LIMIT 1 per obligation, and the count is over obligations, so a reissue cannot double count.
- Record line (:73-79) adds obligation release/fence = live pointer and the record's contact now = grant account's
  contact, via signature_recipient_peek (no locks, no set_config).

Tenant, locks, definer, grants
- Both new readers and the record lines take tenant and environment from document_identity(); no tenant parameter.
  Every join carries tenant_id and environment_id. NULL (not 0) without identity for the floor and the count.
- All four functions pin search_path=pg_catalog,pg_temp. signature_live_grant is SECURITY INVOKER, revoked from
  PUBLIC and granted to nobody (only called inside definer functions). Floor and count: north_star_runtime only.
  Record lines: dropped and recreated, REVOKE from PUBLIC and the runtime grant restored (:184-190). Snapshot agrees.
- New readers take no row locks. The only lock is staff_observed_time's session advisory lock, taken and released
  inside the call (0047:37-48). Its setval needs a read-write transaction: both callers are read-write
  (withRecord -> withTrustedRequestTransaction, document-attachments.ts:1134; customization-service.ts:1185-1199).
  A future caller that puts signature_record_lines or the count on the READ ONLY read snapshot
  (request-context.ts:716-731) would fail with "cannot execute setval() in a read-only transaction" - worth one line
  of comment for S3, which renders these.
- VOLATILE instead of the note's STABLE is correct and recorded in the packet.

Migration
- 0138 is next free after 0137. Snapshot hunks are exactly the three new functions, the two changed definitions and
  their ACL rows; owner postgres; the attest_booking_approval reorder was reverted as the packet says.
- Shard 79 is wired in ci.yml, package.json (test and test:postgres), run-matrix.sh, reachability producers, and
  76-78 are reserved.

Two small behaviours to know about (not defects I would hold the merge for):
- If staff_observed_time() returns NULL (clock stepped back), the count returns 0, not NULL, and every line reads
  invitation_live=false (:27 "observed IS NOT NULL"). The line fails closed; the publish warning would say "0 waiting"
  when the truth is "unknown". K10's NULL-not-0 rule covers identity only, so this is inside the letter of the design.
- consentRevisionPlan (signature-consent.ts:47) can propose next = 1,000,001 when the stored maximum is 1,000,000;
  the schema then refuses it. Unreachable in practice; S3's form would show a schema error rather than C10.

====================================================================
B. CONTROLS AND TESTS
====================================================================
B1. sign-slot-floor kills two subtests, not one (contradicts the packet's "a mutation kills only its own subtest").
    test/postgres/signature-slot-consent-floor.test.ts:600-604 asserts before :611-615 stores the en-US revision 2 row
    that sign-slot-c12 depends on (:656-657 says so). Under the mutation (floor -> 0) the assertion at :600 throws, the
    store never runs, and sign-slot-c12 then finds no collision and fails at :663 too. If the expected-red harness
    requires exactly the listed kill, this control is red for an extra reason. Fix: move the store above the first
    assertion, or store the row inside sign-slot-c12.

B2. The viewer control proves less than its comment. :192-200 copies the issuer's grants minus void-signature (the
    DISTINCT ON is right: the key is tenant, environment, role, permission - 0025:37). But the subtest (:761-768)
    asserts only that the viewer sees the line, invitation_live is true and can_void is false. It never asserts that
    anything else is allowed (can_download is not read), so a viewer holding only view would pass the same test.
    It also proves a display flag, not the refusal: no test in this packet has the viewer attempt void-signature
    (the viewer has no staff session). The mutation itself should turn red for the stated reason: the function is
    VOLATILE so contact_live_grant's FOR UPDATE is legal, the lateral aggregate cannot be removed by the planner,
    record_key stays bound (no 42P18), and can_void is projected after the join. Add: can_download === true for the
    viewer, and can_void === true for the issuer on the same read (already there, :769-770).

B3. Wrong-signer branch has no test and no mutation. Nothing changes the record's guarantor, so dropping the
    signature_recipient_peek join (0138:77-78) leaves all nine subtests green. Same for the account-generation join
    (:19-20) and the realm join (:23-24) in signature_live_grant, and for the obligation release/fence predicate
    (:79; the grant's own release join at :21-22 already fails after a publish, so :79 is never the deciding term).
    Of your first-priority harms, "wrong signer" is the one with no control here.

B4. Retired fence is proven only against a shadowed function. :633-638 renames platform.signature_slot and appends
    {"lifecycle":"retired"}; no real retired release is used (it cannot be: C9 removes the link first, so the terms
    would be NULL for another reason). The shape matches the compiler's, so I accept it, but the control does not pin
    that S1's released JSON carries the key where :153 reads it. A one-line assertion on a real retired slot's
    document_app JSON would close that.

B5. Smaller gaps.
    - sign-slot-floor-tenant mutates the tenant predicate only; the "NULL without identity" half (:580-584) and the
      count's NULL have no mutation. A different environment of the same tenant is not tested.
    - liveSignInvitationCount() is never called through the service; the test calls the SQL directly (:244-253).
    - C13g with the consent absent from the confirm request (the documented default) is not tested.
    - sign-slot-confirm-sentence has no expected-red entry (nine subtests, eight controls), and if its first
      assertion fails the amend(3,4) at :693 is skipped and the next subtest fails at :707.
    - sign-slot-rerequest-new-consent mutates a line 0130 already had; it pins existing behaviour, which is fine.
    Checked and sound: floor-grant (contact sorts before runtime, so the expected message is the first failure),
    floor-tenant, retired, c12 ("RETURN NULL; RETURN ..." is legal plpgsql), count-open (a signed grant is never
    revoked - only reissue revokes, 0130:732 - so removing the status filter gives 2), CLASSIFIED 680 -> 686
    (7 migration-targeted entries, 1 hand-pinned).

====================================================================
C. WORDING
====================================================================
C1. Packet record: Status "IN PROGRESS", "test:unit: pending", and the CI link has no result. Update before merge.
C2. Packet Controls list says "sign-slot-retired-no-link (SQL half)"; the evidence entry is
    "sign-slot-retired-no-link-sql".
C3. customization-service.ts:1184 "Null when it cannot be read": a database error throws; null is returned only
    without an identity.
C4. C12's sentence says "different words". A row stored in another locale with identical title and text also fires
    it (the comparison is the whole consent object, locale included). The design fixed this rule; the sentence is
    slightly off for that one case.
C5. document-gateway.ts:192-195 invitationLive: say that a signed line also reads true (the packet's Decisions do).
C6. contact-identity.ts:309-310 comment lists "the session ended" as C13g; an expired confirmation deadline lands
    there too.

## Orchestrator ruling (2026-12-10T07:27Z)

MERGE. Owed items B1-B5 are carried by SIGN-SLOT-CUSTOMIZE-S3 fix round 1 (trig_018TnGf3by8mUQEYVg1FtLPg). Migration 0138 lands first on main; other branches holding 0138 renumber at their integration.
