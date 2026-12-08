# X14-CONTRACT-SIGNING design read (Mythos, 2026-12-06)

Independent read of docs/design-notes/X14-CONTRACT-SIGNING.md at 99fe5ac77. Binding for the amendment round.

```text
VERDICT: PROCEED WITH AMENDMENTS

Read: docs/design-notes/X14-CONTRACT-SIGNING.md at origin/packet/X14-SIGN-DESIGN 99fe5ac77
("note:N" below = line N of that file). Reference: origin/main ec5e1a62b and
origin/packet/X14-CUSTOMER-LINKS-S3 3cbd7bdde ("S3"). Read-only; nothing run, nothing edited.

The shape is right: a locked obligation pointer (amendment 5), a separate void receipt
(amendment 8), one outcome per pointer and position, an isolated sealer. But as written a
signature can be recorded without the passkey proving anything (1), offline verification
after rotation accepts a forged key (3), and 4a is neither small nor buildable on main today
(14, 15). Every fix is local. Amendments 1-8 must be in the note before a build packet opens.

=====================================================================
A. SILENT HARM
=====================================================================

1. A "consumed" passkey ceremony is not a verified one: a signature can be stored with no
   passkey proof.
   Where: note:150-153 ("marks it consumed"), note:163 ("ceremony consumed").
   Main: apps/api/src/contact-identity.ts:313-315 marks the ceremony consumed BEFORE
   verifyAuthenticationResponse runs (line 379). Lines 268-271 also mark any pending ceremony
   consumed whenever a new prompt starts. The ceremony row stores no credential and no
   verification result (db/migrations/0116_customer_link_views.sql:57-66).
   Note:121 adds only a `purpose` column, so main's begin/finish pattern is what gets built.
   Scenario: Morgan's session is open on the counter tablet. Someone else opens the sign
   challenge, starts the passkey prompt and posts a reply that carries the challenge but a
   garbage signature (or starts a second prompt; a cancelled prompt alone stays pending). The
   ceremony row is now consumed, with challenge = intent digest and the right grant. They call
   contact_sign with that authentication_id. Every check listed at note:157-164 passes. The
   office shows "Signed by Morgan Lee", sealed. "Same credential/generation" (note:163) cannot
   be checked at all because the ceremony row has no credential column.
   Smallest fix: add verified_at, credential_id and account_id to the sign ceremony, written
   only by a new identity-only SECURITY DEFINER function called after the assertion verifies.
   contact_sign requires verified_at not null, credential_id = the session's credential_id
   (0116:72), and account = the grant's account. The control for R5 should weaken this check.

2. A sign grant can never be "live" on main's functions, and the fix must not drop the
   disclosure ceiling.
   Where: note:101-103 (sign purpose = {kind, fieldId, position}), note:158 (contact_live_grant).
   Main: contact_recipient only admits purpose kind 'view' (0116:117; S3 0125:66 adds
   'decide'). contact_version_allowed needs templateId, revisionId, disclosedFieldIds and
   includeCompanyName on the link purpose and checks a customer_disclose permission for every
   field used to render the PDF (0116:149-158). The schema requires them
   (packages/canonical-model/src/document-template-schema.ts:111-117). The sign purpose has none.
   Scenario: either every sign call returns "unavailable" (unbuildable), or the builder writes
   a sign branch that skips the field checks, and the contract PDF is shown to the customer
   although a field in it was reclassified as not customer-disclosable.
   Smallest fix: the sign purpose carries the same four view terms (templateId, revisionId,
   disclosedFieldIds, includeCompanyName: true) plus fieldId and position. contact_recipient
   admits 'sign'; contact_version_allowed runs unchanged. The slot's source template must
   equal the purpose's templateId (compiler and writer).

3. Offline verification after rotation accepts a forged old key.
   Where: note:118 (rotation statement = predecessor signs the new key), note:202-204 (walk
   "back to a trust anchor"), note:292 (anchor k3, receipt sealed by k1).
   Why: a statement signed by the older key lets someone who trusts the OLD key trust the new
   one. It proves nothing in the other direction.
   Scenario: the verifier pins k3. A forger makes their own key k1', signs the real k2 public
   key with it, and ships keys.json = [k1' (first), k2 (statement by k1'), k3 (real statement
   by k2)]. Every statement verifies, the chain reaches the pinned k3, and a receipt sealed by
   k1' prints "valid". R7 only tests a forged set WITHOUT a statement, so it stays green.
   Smallest fix: allow exactly two anchors. (a) A trusted key set (list of kids) obtained
   outside the bundle; the sealing kid must be in it. (b) A pinned kid that is the sealing key
   or an ancestor of it, walking statements forward only. Never walk from a later pinned key
   back to an earlier one. Print the deployment's FIRST kid on the office Record and in the
   operator docs, not only inside the bundle: VERIFY.txt inside the ZIP (note:314) is the
   bundle vouching for itself. Add the forged-predecessor case to the R7 test.

4. The seal time is whatever the key holder says, and two rules built on it break.
   Where: note:172 (sealer passes sealed_at), note:200-201 (revoked "at or before sealedAt"),
   note:206 (sealedAt within 24 h of occurredAt), note:212-214 (re-seal after compromise).
   Scenario a: the sealer is down for a long weekend. Receipts signed on Friday are sealed on
   Tuesday. Check (6) fails for ever; the customer holds a real signature that prints "invalid".
   Scenario b: 4b re-seals a year-old receipt with the new key. sealedAt is a year after
   occurredAt, so check (6) rejects the very seal that was meant to repair it.
   Scenario c: a stolen key signs a new receipt with sealedAt set before revoked_at. The
   verifier accepts it. Backdated revocation does not help; the thief backdates further.
   Smallest fix: drop the 24 h upper bound (keep occurredAt <= sealedAt). sealedAt is inside
   the signed bytes, so the sealer still proposes it; signature_seal refuses unless it is at
   or after occurred_at and within a few seconds of the database clock. That stops honest
   drift only; it cannot stop a thief, hence the next rule. A revoked kid is untrusted for
   every seal, whatever its sealedAt; on compromise re-seal ALL receipts that kid sealed.
   The receipt format and verifier ship in 4a and stay in customers' hands, so the rule has to
   be right in 4a even though re-seal itself is 4b.

5. Two different canonicalizers must agree byte for byte, or real receipts print "invalid".
   Where: note:165 (receipt bytes built in SQL), note:198-199 (verifier re-canonicalizes R).
   Main: packages/canonical-model/src/canonicalize.ts:39-45 sorts keys by UTF-16 code unit and
   writes no spaces. PostgreSQL jsonb text orders keys by length first and writes ": " and ", ".
   Scenario: a hand-written SQL canonicalizer differs from JSON.stringify on one escape (a
   name with a control character, U+2028, an emoji). That customer's receipt fails for ever
   and nobody notices until a dispute.
   Smallest fix: the seal signs SHA-256 of the stored receipt bytes. The bundle ships those
   exact bytes as a file (seals in a second file). The verifier hashes the file and never
   re-serializes. The sealer refuses to seal, and raises an alarm, if
   canonicalize(JSON.parse(bytes)) differs from the bytes. Same rule for capture: say exactly
   which bytes are hashed (NFC, UTF-8 of the typed name) so SQL and JS agree.

6. The receipt keeps no proof that the passkey signed anything; this cannot be added later.
   Where: note:188-190 (authentication = credentialIdSha256 + challenge), note:147 (intent has
   a nonce and obligationId that R does not carry).
   Scenario: the customer disputes the signature. All the shop can show is the platform's own
   seal saying "we checked". The WebAuthn assertion that binds Morgan's key to this PDF digest
   was thrown away, and the challenge in R cannot be recomputed because the nonce is missing.
   Smallest fix: store the intent JSON verbatim, authenticatorData, clientDataJSON, the
   assertion signature and the credential public key on the outcome, and put them in R. The 4a
   verifier need only recompute challenge = SHA-256(prefix + intent) and compare the intent's
   pdfSha256/consentDigest with R; checking the assertion signature can follow. Assertions not
   retained from day one are gone. (Owner ruling O5 below.)

7. The key history table is only as strong as a database login, and it is lost on restore.
   Where: note:118, note:209-211, note:239 ("never restored from a tenant snapshot").
   Scenario a: PostgreSQL has no built-in Ed25519 and main installs only btree_gist
   (db/migrations/0050_booking_commitments.sql:3). The register-key function cannot check a
   rotation statement, so anyone with the sealer's DB login (no private key needed) registers
   their own key as the active one. The server then publishes it at /.well-known and its
   seals verify.
   Scenario b: the whole database is restored to last week's backup. Key k3, registered on
   Tuesday, is gone. Receipts sealed by k3 fail on every read (note:207) and, by note:236, the
   tenant stops serving. The sealer holds only k3 and cannot produce a statement from k2.
   Scenario c: the private key is lost (disk failure). No predecessor can sign a statement;
   the note has no way forward.
   Scenario d: a junk 64-byte seal stored under (outcome, active kid) blocks the real seal
   (PK at note:119) until the next rotation.
   Smallest fix: pin the first kid in deployment configuration outside the database. The API
   verifies the statement chain from that pin before publishing or trusting any row. The
   sealer keeps its own append-only signed key history file and re-registers missing rows on
   start. The API verifies a seal's signature before treating the outcome as sealed and lets
   the sealer replace a seal that does not verify. Define a break-glass "new first key"
   procedure (operator action, logged, new pin) for a lost key. (Owner ruling O6.)

8. Lock order: the staff "point/replace" writer deadlocks with sign, and the header lock is
   weaker than S3's.
   Where: note:136-142 (header -> obligation -> revoke grants, then issue), note:155-157
   (account -> grant -> ... -> header FOR SHARE -> obligation). Main: revoke takes the contact
   account FOR UPDATE then the grant (0116:315-316, 181-182). S3 holds the header FOR UPDATE
   (S3 0125:220; packet line 36); the note calls FOR SHARE "S3's order".
   Scenario a: staff press "Use this version for signing" while Morgan presses Sign. Sign
   holds account+grant and waits for the obligation; the staff writer holds the obligation
   and waits for the account. PostgreSQL kills one. Not silent, but a flaky counter failure.
   Scenario b: line inserts read their header FOR SHARE
   (packages/postgres-provider/src/module-runtime-interpreter.ts:2725-2726, 5291-5293). With
   the header only FOR SHARE, a first-line insert runs beside the sign and commits a
   changed contract in the same instant.
   Smallest fix: the point writer revokes no grant rows. A sign grant is live only while
   grant.pointer_revision = obligation.pointer_revision (checked in contact_live_grant for
   sign grants and again under the obligation lock). The point writer also issues the new
   grant, and the S1 issue path takes the contact account FOR UPDATE (0116:341), so it must
   take account and grant locks first, in sign's order, then the header, then the obligation.
   Take the header FOR UPDATE as S3 does.
   This also makes the pointer the one mechanism that control R2 kills (see 18).

9. Re-request after decline or void does not say the old grants die.
   Where: note:219-220, note:248. Replacement revokes live grants (note:141-142); re-request
   with the same bytes only bumps the pointer.
   Scenario: Morgan declines, staff re-request the same PDF, and a second tab still holding
   the first grant signs. With fix 8 this is closed by the pointer comparison; without it,
   it depends on a sentence the note does not contain.
   Smallest fix: state it once: every pointer bump kills every earlier grant and challenge.

10. "Signed" stays on the office Record after the terms change, and before a seal exists.
    Where: note:32-33, note:321 (4a: status on the slot only), note:174-175.
    Scenario a: Morgan signs v3 at CAD 480/day. Staff edit the rate to 540 and generate v4.
    The slot still reads "Signed by Morgan Lee". Nothing in 4a stops the edit (S3 had to add
    an admission rule for exactly this: S3 packet line 12).
    Scenario b: the sealer is down. The office reads "Signed"; no verifiable receipt exists.
    Smallest fix: the slot line always names the version and says when the record's current
    terms no longer match it ("Signed v3 on ...; record changed since": reuse
    document_generated_allowed with verify on, db/migrations/0060_generated_document_sources.sql:198).
    Show "Signed, seal pending" until a seal that verifies exists, and alert when an outcome
    is unsealed for more than a few minutes.

11. Nothing shows the signer was served the PDF before signing.
    Where: note:144-149; the owner's requirement is "reads the exact issued contract PDF".
    Scenario: a script, or a page bug, calls open and sign without ever fetching the bytes.
    The receipt looks the same as one where the PDF was read.
    Smallest fix: contact_signature_open requires a 'disclose' event for this grant and
    version in this session (contact_read writes one, 0116:240) and R records its time.

12. One bad seal takes the whole tenant offline.
    Where: note:236 ("refuse to serve the tenant on mismatch").
    Scenario: the junk seal of 7d, or a seal by a since-revoked key, after a restore.
    Smallest fix: quarantine that receipt ("cannot be verified", alert, no download as valid)
    and keep serving. Refuse the tenant only when a PDF blob digest mismatches.

13. Seal input is unframed, and tenant export drops keys the chain needs.
    Where: note:193 (hash ‖ kid ‖ sealedAt with no lengths or encoding), note:131-132 (export
    "restricted to the kids its seals reference") against note:195-196 (history back to the
    first key).
    Smallest fix: sign canonical JSON {receiptSha256, kid, sealedAt} under the domain prefix.
    Export the full chain from the first kid to every referenced kid.

=====================================================================
B. BUILDABILITY
=====================================================================

14. 4a is not buildable on main today.
    The two real blockers:
    - S3 is not merged. The note depends on it (note:276-277) and on its challenge pattern.
    - S3's migration is 0125_customer_link_decisions.sql; main already has
      0125_staff_record_link_reads.sql and 0126_booking_exact_sets.sql. S3 must renumber first.
    Rebase note only: the note cites main 00e3e241 and S3 66f8fdf72 (note:3-4); the tips are
    ec5e1a62b (one merge later, X17-DISPATCH-S3) and 3cbd7bdde. schemas.ts:3309 still matches.
    Gaps the note must fill before a packet:
    - A sign changes no record, but a trust change document needs revision > 0 and a record
      (db/migrations/0006_trust_substrate.sql:178-180, 232). S3 used the moved row's revision
      (S3 0125:283). The note (note:166-167) must say which record type, id and revision the
      sign's change document carries (recommended: the governing record at its current,
      unchanged revision, one change entry for the slot status).
    - The sealer "reads the outbox" (note:170) but trust_outbox and blobs are tenant RLS.
      Name the definer read function the sealer login gets; give it no table grants. The PDF
      re-hash can be sha256(bytes) inside that function so the sealer never receives blobs.
    - The void permission (note:222) is new. Say where it is declared and how a role gets it.
    Files 4a touches (all exist on main unless marked new):
      packages/canonical-model/src/schemas.ts (3309-3311), document-template-schema.ts
      (104-118), normalize.ts, reader-rungs.ts; packages/compiler/src/documents.ts,
      document-templates.ts, projections.ts;
      packages/customization/src/patch.ts (508-528, 673-679), apply.ts (314-321),
      apply/document.ts, customer-link.ts, targets.ts, ai-draft-kinds.ts, ai-draft.ts,
      upgrade-diagnostics.ts; apps/api/src/contact-identity.ts, contact-http.ts (the
      contact page and routes), staff-identity-http.ts, staff-main.ts;
      packages/postgres-provider/src/customization-service.ts,
      document-attachments.ts, request-runtime-view-service.ts, serving-gateways.ts;
      db/migrations (new, one file), db/schema.snapshot.json;
      test/architecture/tenant-completeness.test.ts; new: a sealer process and login,
      scripts/verify-signature-receipt.mjs, a ZIP writer (none found in apps/api).

15. 4a is not small. It holds six tables, a new login and process, key rotation, a ZIP
    bundle, an offline verifier, decline, void, restore re-verification, visual Customize, the
    drafter and a five-business eval (note:271-275). Recommended split:
    - 4a-1 (owner can sign for real): slot + sign purpose + inline consent through the strict
      patch parser; obligation pointer; challenge; verified ceremony (fix 1); sign; receipt
      bytes; sealer with key history and rotation statement; bundle; offline verifier; the
      Record "Signatures" line; staff void (needed, or a wrongly signed slot is stuck:
      note:248). Controls R1, R2, R3, R4, R5, R6, R7, R8, R9 (as redefined in 18).
    - 4a-2: decline, visual Customize screen, drafter + five-business eval, restore
      re-verification (R10), standalone declareConsentText.
    No half-state results: without decline the customer simply does not sign. Deferring
    decline departs from the slice 4 row (X14-CUSTOMER-LINKS.md:28, 97), so it is ruling O9.

16. Customize members. declareCustomerLink, addDocumentField and addDocumentTemplateRevision
    exist on main (packages/customization/src/patch.ts:508-528). declareConsentText does not;
    it is a whole new closed member (parser, apply, targets, drafter, upgrade diagnostics).
    Smallest fix for 4a-1: put the consent inline on the signature slot
    ({consentId, revision, locale, title, text}); the digest and the retained copy
    (note:115) work the same. Add the reusable member in 4a-2 or 4b.

=====================================================================
C. EXPECTED-RED CONTROLS (note:285-300)
=====================================================================

17. Kill one assertion as written: R1 (if the test edits occurredAt to an earlier time that
    passes every non-signature check, and no unsigned digest in the bundle is compared), R6,
    R7, R8. Four of ten. R7's assertion is too weak: it misses the forged-predecessor case (3).

18. Shadowed by a second defence; weakening the named check alone will not turn the
    observation red:
    - R2 (pointer comparison): replacement also revokes the grant (note:141-142) and the
      version/digest comparison (note:159-160) still fails. Fix 8 makes the pointer the only
      mechanism; test it with a same-bytes re-request.
    - R3 (digest in recomputed intent): dropping it makes the hash match no stored challenge,
      so every sign fails, including the good one; and the tuple comparison still refuses.
      Redefine: weaken the stored-challenge-versus-obligation digest comparison, with a
      fixture that repoints the digest without a bump.
    - R4 (partial unique): under the obligation lock the second signer sees status not open.
      Choose one as the assertion (recommended: the status check; keep the index as a
      backstop with a direct-insert test). S3 does the same: an EXISTS check plus a UNIQUE
      (S3 0125:22, 238) with no control on the unique.
    - R5 (purpose check): a redeem challenge is random and never equals an intent digest, so
      the redeem ceremony is still refused. Redefine to fix 1: drop "verified", observe that a
      reply with a bad signature produces a signature on the record.
    - R9 (void updates the original): the immutability trigger refuses the update first.
      Redefine: void inserts no row referencing the original; "original and void both
      readable" observes one row.
    - R10 (challenges survive restore): the grant, session and ceremony are already dead by
      generation. Either give the challenge its own restore_generation check or drop R10 and
      rely on the S1 control.
    Missing: a control for the verifier's PDF-hash check (note:293 says "no extra control");
    one for "revoked kid is rejected"; one for fix 2 (reclassified field returns zero bytes
    on a sign link).

=====================================================================
D. OWNER RULINGS NEEDED (recommended answer for each)
=====================================================================

O1 (note Q2). Who may void, and is the signer told? Staff with the void permission plus
    passkey; reason required; the void shows on the contact's receipt page while a grant is
    live. Recommend: yes, and add that the original bundle the customer holds stays valid as
    "what was signed then"; the office Record shows both.
O2 (note Q3). Trust anchor. Recommend: publish the key set at the contact origin, pin and
    display the first kid (fix 3), no transparency log in 4a.
O3 (note Q6). Does signing move the record? Recommend: not in 4a; rule with 4b.
O4 (note Q8). Key scope. Recommend: deployment-global, first kid pinned in configuration.
    One-way door.
O5 (new). Keep the WebAuthn assertion and intent in the receipt (fix 6)? Recommend: yes,
    from the first signature. It adds a credential public key to the customer's bundle; no
    IP or user agent.
O6 (new). Lost or stolen key. Recommend: 4a ships the verifier rule "revoked kid = invalid"
    and a logged break-glass new-first-key procedure; automatic re-seal stays 4b. The owner
    should accept that between a compromise and 4b, affected receipts need a manual re-seal.
O7 (new). After signing, may staff still edit the terms? Recommend: yes in 4a, with the
    "record changed since" line (fix 10); a hard freeze comes with the 4b completion guard.
O8 (new). Receipt download after the 24 h grant ends. In 4a Morgan can only download during
    the session (note:281 defers the receipt list). Recommend: accept for 4a; staff can hand
    over the bundle from the Record.
O9 (new). Split 4a and defer decline to 4a-2 (15)? Recommend: yes; the walkthrough needs
    sign, not decline, and nothing is left half-done.
No ruling needed: note Q1, Q4, Q5, Q7 as recommended.

ADR-0078 amendment draft (note:332-348) must change before the owner accepts it:
note:346-347 ("a compromised key's later seals are replaced") encodes the time-based rule
that 4 rejects; say a revoked key's seals are all replaced. Add the anchor rule (3), the
retained passkey assertion (6) and the first kid pinned outside the database (7).

=====================================================================
E. DIRECT ANSWERS
=====================================================================

- Signed statement: the platform seal covers all six (document digest, signer, consent
  revision and digest, slot and position, time, key id). The framing is loose (13). The
  customer's passkey covers document digest, consent digest, slot, outcome and capture, but
  not time, and its proof is not kept (6) and not actually required (1).
- Replay / swap: a challenge is single use and bound to grant, session, obligation, pointer,
  version, digest, consent, position, outcome and capture. Sound once 1, 8 and 9 are in.
  Swap to another PDF or consent: refused. After replacement: refused. After void: the
  obligation is not open. After revocation: grant not live.
- Offline after rotation: not sound as written (3, 4, 7). Retention is sound (FKs to blobs,
  versions, consent copies; no purge writer exists on main).
- Races: double sign, sign vs decline, sign vs revoke hold. Sign vs replacement and sign vs
  reissue need 8 and 9. Sign vs consent revision holds because any activation kills the grant
  (0116:187-190). Sign vs line insert needs the header FOR UPDATE (8b).
- Company ceiling: every contact call goes through contact_live_grant, which re-checks the
  issuer's permission, the stored recipient, the record's company, release and fence
  (0116:172-193). That holds for sign only after fix 2. Staff point and void must name their
  company permission check; the note does not.
- 4a small and buildable now: no (14, 15). New Customize member needed: one, avoidable (16).
- Controls: four of ten kill one assertion as written, one of those too weakly (17, 18).

=====================================================================
F. WHAT I COULD NOT VERIFY
=====================================================================

- Nothing was executed: no PostgreSQL, no tests, no pnpm. Lock and race conclusions are from
  reading SQL and TypeScript.
- Whether Customize can add a contact relation to an existing record type (the customer-links
  note line 31 says links are added only at type creation). If not, the rental agreement
  type must be created with its contact relation.
- Whether S3 changed packages/customization or test files; I compared only db, apps/api/src
  and three package src trees.
- Which file renders the office Record's document section, where the "Signatures" line
  would go; I did not find it.
- packages/postgres-provider/src/trust/postgres-trust-service.ts was not read in full; the
  change-document claim rests on the table constraints in 0006 and on S3's SQL.
- The exact behaviour of document_generated_allowed with verify off versus on (0060:198-261)
  was read at the signature and call sites only.
- How contact-http.ts routes the passkey prompt between the contact page and the identity
  service, so I cannot say how much new routing fix 1 needs.
- Whether a hand-written SQL canonicalizer could be made to match canonicalize.ts in every
  case; fix 5 removes the need.
- ADR-0078 and ADR-0081 were read at the signing sections only.
```

## Owner rulings (2026-12-06)

The owner accepted all nine recommended answers O1-O9 above as written, including O4 (deployment-global key scope, first kid pinned in configuration; one-way door) and O9 (split 4a into 4a-1 and 4a-2; decline in 4a-2).
