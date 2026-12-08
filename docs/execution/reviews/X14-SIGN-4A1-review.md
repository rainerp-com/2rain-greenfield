# X14-SIGN-4A1 Critical review (Mythos)

```text
VERDICT: FIX
Read-only review of packet/X14-SIGN-4A1, diff 5f723d6d..3dbb5d290 (archived trees; nothing run locally, nothing edited).
The signing core holds: I found no way to record a signature against the wrong version, digest, consent, contact,
company or record, no sign without a verified passkey, no contact-forged void, no forged seal shown as Signed, and no
private key reaching the API or the database. FIX is for five things around the core: the walkthrough cannot be done
through Customize and the Record (1, 2), one misconfiguration permanently damages good seals (3), one office button
kills a good invitation (4), and a slow reader cannot sign (5). All five are small.
"SQL:n" = db/migrations/0128_contract_signatures.sql line n.

DEFECTS

1. DEFECT - The Record's button for a sign link asks for the wrong action; "Request signature" is not on the Record.
   apps/web/src/surface-runtime.ts:1509-1511 builds one button per link with href('issue', v.id), for every link kind
   (packages/postgres-provider/src/document-attachments.ts:170-173 has no kind filter). SQL:614-616 refuses 'issue' for
   a sign definition. "Request signature" exists only as a dropdown option on the staff identity page
   (apps/api/src/staff-identity-http.ts:195).
   Scenario: the owner opens the rental agreement, clicks the link's button ("<link label> · Agreement.pdf";
   contact_publications, 0116:519-533, lists up to 20 versions of the link's template), lands on the
   staff page with Action = Issue update, reviews, and gets the generic refusal. They must know to change the dropdown.
   Smallest fix: at surface-runtime.ts:1510 use 'request-signature' when the link's purpose kind is 'sign' (carry the
   kind in the command). No new screen.

2. DEFECT (walkthrough fit, item 8) - The owner cannot add a signature slot through Customize.
   apps/web/src/customize-screen.ts:1016-1025 is the only document-field form ("A new files field"); its handler
   hard-codes type 'files' (:1424). No consent input exists anywhere in apps/web. The slot is reachable only as a
   hand-written addDocumentField patch (the admission test builds one by hand). The sign link itself IS reachable
   (customize-screen.ts:787-788 "Ask the recipient to sign"), but only once a slot exists. The record's own "Test it
   yourself" step 1 therefore cannot be done by the owner.
   Also: there is no patch op to change an existing document field (packages/customization/src/apply/document.ts:136-140
   refuses an existing id), so a consent wording fix or a revision bump is not reachable in Customize either.
   Missing generic blocks: (a) a "New signature slot" form in Customize beside the files-field form (record type,
   label, template, signer = a contact link of that record type, consent title/text/locale, revision 1) that drafts
   addDocumentField type 'signature'; (b) an "amend consent (next revision)" op; (c) item 1's Record action.
   The Signatures section and "Void signature" are hard-wired to appear whenever the record type has a slot
   (surface-runtime.ts:1539-1567, 6491-6505); that matches how the Documents section behaves and I do not count it as
   a one-off screen, but it is not a placeable block.

3. DEFECT - A wrong root-kid setting permanently flags every good seal, and the sealer then re-seals in a loop.
   The API flags every seal whose verdict is 'failed' (apps/api/src/contact-http.ts:264-268;
   document-attachments.ts:1241-1248). In packages/postgres-provider/src/signature-receipt.ts:612-617 every reason
   except "the sealing kid is revoked" is 'failed', including "the sealing kid does not chain from a trusted root"
   (:409). The flag is set once and for ever (SQL:1003-1007); SQL:1002 says it is only for a failed Ed25519 check.
   Scenario: one API instance starts with NORTHSTAR_RECEIPT_ROOT_KIDS naming the wrong kid (non-empty; an empty list
   flags nothing). One Record view or one contact receipt view flags every good seal it reads. The sealer replaces
   each (receipt-sealer.ts:464-483); the next view flags the replacement; one seal row per outcome per view/poll, for
   ever, and no receipt shows Signed or downloads meanwhile. This is my design-confirm2 N3 scenario: the "sealer
   replaces any flagged seal" fix removed the stuck state but left the cause.
   Smallest fix: flag only when the sealing key is trusted (entry found, chain walked) and the reason is "a seal is
   malformed" or "the seal signature does not verify"; every other reason shows "cannot be verified" without flagging.
   Related: signature_seal_flag(uuid) has no tenant or grant scope and is granted to the contact login (SQL:1141).

4. DEFECT - "Replace invitation" on a sign link can swap in another version: the good link dies, the new one can never sign.
   contact_staff_terms takes the version from staff and checks only contact_version_allowed (SQL:670-675);
   signature_reissue_allowed checks only the pointer and status (SQL:594-598); commit revokes the old grant (SQL:715)
   and inserts the new one with the staff version and the old pointer (SQL:724-727). The Record offers "Replace
   invitation ... with <label>" for every eligible version (surface-runtime.ts:1523-1528).
   Scenario: agreement v1 is out for signature; staff regenerate v2 and click "Replace invitation with v2". The
   customer's link now opens, shows v2 and the Sign form, and every attempt fails (SQL:767) with "Read the agreement
   again, then sign." No wrong signature is possible (open refuses), so this is a dead end, not a forgery.
   Smallest fix: in signature_reissue_allowed (or beside it at SQL:634) also require the requested version to equal
   the obligation's version; a new version goes through Request signature, which moves the pointer.

5. DEFECT - A customer who reads for more than ten minutes cannot sign.
   The flow cookie is set only on the page GET with Max-Age 600 (contact-http.ts:371) and is required by sign-open
   (:504) and sign. The read POST does not refresh it.
   Scenario: the customer reads a multi-page rental agreement for twelve minutes, types their name, presses Sign:
   403, and the page says "Read the agreement again, then sign." Re-reading does not help; only a page reload does.
   Smallest fix: refresh the flow cookie on the read POST (or give it the session's lifetime), and use a distinct
   message for an expired flow.

NOTES (no merge block)

6. NOTE (item 1) - Checked and holding. contact_sign locks issuer, account, grant, release, policy, lines, company,
   header, obligation, challenge, ceremony, then re-runs every grant term (SQL:859-874). It refuses unless: the pointer
   matches (SQL:889); the challenge's version, digest and consent equal the obligation's (890); stored consent equals
   the released slot's (891); the challenge belongs to this session, grant and obligation and is unconsumed (893-894);
   the ceremony is purpose 'sign', carries this challenge, is verified, used the session's credential and the grant's
   account (895-899); status is open (900); and the whole receipt equals the body SQL builds from the obligation
   (905). A second signed row for one pointer/position is stopped by the unique index (SQL:146). A redeem ceremony
   cannot sign and a sign ceremony cannot sign in (SQL:308, 895). Every re-request bumps the pointer (SQL:579), which
   kills earlier grants and their challenges. The passkey check uses the stored challenge, requires user
   verification, pins the session's credential, and marks verified only on success (contact-identity.ts:619-656).

7. NOTE (item 3, void) - The original row is never touched; the void row carries the original's id and SHA-256
   (SQL:473-476, 557). The void writer is granted to the identity login only (SQL:1127-1131), needs a live staff
   session and the void-signature permission (SQL:447-453, 470), and is reached only inside the verified staff passkey
   confirmation, in the same transaction, with the reviewed terms re-derived and compared twice
   (contact-identity.ts:238-251, SQL:528-531). The contact origin has no route to it.
   The 5 s lower bound is safe against backdating beyond 5 s; the time is proposed after the passkey check and after
   the locks (contact-identity.ts:296-300), so a slow gesture does not trip it.
   Gap: nothing requires the void's time to be at or after the original's (SQL:539).
   Scenario (needs an identity service that proposes an old time; the honest path proposes it after the locks): a
   signature is voided within 5 s and the void is dated before the signature it voids, so it sorts first. Fix: add "occurred < original.occurred_at" to the refusal.

8. NOTE (sign time bound) - The contact's time is proposed after the passkey check (contact-http.ts:558-562), but
   contact_sign samples its clock after its lock waits (SQL:875, 902). A wait over 5 s (staff saving the record, or
   the 4-connection contact pool) refuses the sign. Nothing is stored, the ceremony is spent, and the customer must
   press Sign and use the passkey again; the message wrongly says to read again. The exact-retry branch
   (SQL:851-858) cannot be reached over HTTP because sign-finish runs first and the ceremony answers once (SQL:804).
   Fix: re-propose the time and retry contact_sign once inside the same request.

9. NOTE (item 4, disclosure) - The PDF and the receipt are served only through contact_live_grant, unchanged View
   terms (0116:142-159 via SQL:281); contact_read is not redefined. A challenge needs a disclose event for this
   version on this grant in this session (SQL:768-770). One thing is not gated on reading: contact_signature_context
   (SQL:734-750) returns the consent title and text, slot and signer labels, status and a 12-hex prefix of the PDF
   hash to any redeemed session before a read. The page asks for it only after a read. No record data is in it.

10. NOTE (item 2, verifier) - The seal is Ed25519 over "northstar.signature-seal/v1\n" + canonical {kid, receiptSha256,
   sealedAt}, with the hash taken over the stored bytes as-is (signature-receipt.ts:191-195, 536); rotation statements
   use a different prefix. The walk is forward-only from the given roots (:331-340); kid is recomputed from the spki
   (:278, 410); a chain through a revoked kid fails when a key set is supplied (:412-415); the PDF hash is checked
   (:456). No path makes a junk signature verify. Weak points:
   a. --keys without --root trusts every predecessor-less row in the supplied file (:549-552;
      scripts/verify-signature-receipt.mjs:70-75). Scenario: someone points --keys at the bundle's own keys.json and a
      self-made bundle prints plain "valid". Fix: require --root, or print "valid against the supplied key set (root
      not pinned)".
   b. Revocation and retirement fields in a key set are unsigned; whoever supplies the file can blank them.
   c. The output never states the receipt kind, and 'voids' is not checked (:477). The bundle of a signature that was
      later voided still prints "valid" and carries no void; the office keeps offering that download after a void
      (surface-runtime.ts:6450-6477). Fix: print the kind; include the void receipt in the bundle once one exists.
   d. Not checked: document.byteLength; the WebAuthn assertion signature (deferred to 4b in the note); canonical form
      of receipt.json; intent fields compare equal when both sides are missing (:510).
   e. The script imports TypeScript through tsx (verify-signature-receipt.mjs:43-44): "offline" still needs a repo
      checkout with node_modules.

11. NOTE (item 2, sealer and keys) - The private key is a 0600 PEM under RECEIPT_SEALER_DIR
   (apps/api/src/receipt-sealer.ts:303-308); it is never logged, never an SQL parameter, never in the database.
   Nothing in apps/api imports the sealer or reads its two env vars. The sealer checks it is the signer login
   (:560). That login has schema USAGE and EXECUTE on exactly five functions (SQL:8, 1142-1145), no table grant;
   the PG suite asserts both lists with has_function_privilege / has_table_privilege
   (test/postgres/contract-signatures.test.ts:1225, 1239), and the grant control was killed.
   Weak points:
   a. Rotation retires the old key at a time read before key generation (:345), while a running sealer can still
      commit old-key seals after that time; the verifier rejects those ("not before retired", signature-receipt.ts:418).
      They are then flagged and re-sealed, so it heals. Fix: take the retirement time inside the register call.
   b. A running sealer loads its key once (:530); after a rotation by another process it seals nothing until restart.
   c. Rows that fail the sealer's checks are re-selected every poll in time order (SQL:1027-1032); fifty bad rows at
      the head starve everything behind them.
   d. If staff_observed_time() returns NULL (clock went backwards), signature_seal does not refuse and would write
      superseded_at = NULL (SQL:1044, 1053). Fix: refuse when observed IS NULL.

12. NOTE (item 5, decisions)
   a. schemaVersion stays 'v6': no hidden door found. 'type' already existed as a 'files' literal; an older reader
      refuses a slot (strict schema; surface minimum raised to rung 88, packages/compiler/src/projections.ts:871-881).
      Every TypeScript consumer of documentFields I had checked branches on type. Unsure only for
      packages/customization/src/ai-draft.ts:1221-1224 (no type filter; the compiler would refuse the result).
   b. Consent hashing: a different text cannot hash the same. SQL compares the API's bytes, parsed, with the released
      consent (SQL:566) and hashes those bytes (567); the API is the identity service, not the customer.
      The same text CAN be refused, in three ways, each returning NULL (generic error):
      - The canonical bytes are frozen per (consentId, revision, locale) by UNIQUE + ON CONFLICT DO NOTHING
        (SQL:50, 568-571). Any later change to canonicalize() output refuses every request under already-stored
        revisions. This is the one-way door in this decision; say so in the record.
      - The cross-release revision check compares only with the immediate parent
        (packages/customization/src/upgrade-diagnostics.ts:129-165): revision 1 -> slot removed -> revision 1 with new
        words passes admission and then every Request signature is refused.
      - Length: admission counts UTF-16 units (packages/canonical-model/src/schemas.ts:3324-3333), SQL counts
        characters (SQL:46). A 20-unit text of emoji passes admission and raises at SQL:568. Fix: count code points.
   c. Receipt draft from SQL compared semantically: sound; the API adds only receiptId and occurredAt, both checked
      (SQL:887, 902, 905). Stored bytes are whatever the API sent; the sealer refuses non-canonical bytes
      (receipt-sealer.ts:426), so a non-canonical receipt would stay unsealed rather than be mis-sealed.
   d. Sealer history hash-chained, not signed: truncating the tail is undetectable and a consistent rewrite passes; the
      design note still says "signed". Start and reseal compare the active kid with the database (:501-502); rotate,
      revoke, break-glass and init-root do not. A database refusal after the file append leaves an entry that makes
      every later replay fail (e.g. init-root with a lost file while the database has an active key).
   e. Staff void 5 s bound, identity-only ceremony functions, document_module_fields wrapper (SQL:173-179): no issue.
   f. signer.displayName and onBehalfOf are both the contact's stored caption (SQL:419, 428-429). The typed name is
      hashed into the passkey intent and stored in the receipt, but it is never compared with the contact's name and
      the Record never shows it. Someone typing another name still signs as the named contact; the receipt shows both.
      This is as the design decided; say it in the operator doc.
   g. Rotation does not re-seal; reseal mode takes a revoked kid: consistent with SQL:1027-1031 and 1047-1055. A seal
      by a revoked key reads "cannot be verified" on the Record until an operator runs sealer:reseal.
   h. New key-event kinds 'root' and 'retire', and signature_proposed_time granted to the identity login
      (SQL:110, 1139-1140): no new authority; the function returns only the database clock.
   i. Receipt library moved to packages/postgres-provider; migration named 0128 with renumbering at merge: no issue
      beyond finding 14.

13. NOTE (item 6, controls) - Both runs are success at head 3dbb5d29077e (gh run view): evidence 47636612393, full CI
   47637141329. The evidence log carries a "killed with the declared reason ... and restored green" notice for each of
   the 24 control ids (14 x14-sign-*, 10 repointed S1), R6 included. By reading: every find-string occurs once in
   its target; no mutation edits a comment; the ten S1 controls now point at live text in 0128 (contact_live_grant
   :274-285, contact_staff_terms :663 and :667, contact_staff_commit :726), with the old copies in 0116 dead.
   No assertion in a pre-existing test was removed or loosened; CI, run-matrix and package.json are additions only.
   The unit controls assert only "not ok", never the reason; the R1 test fails at the signature check, and no test
   reaches "occurredAt is after sealedAt" with a valid signature.

14. NOTE (item 7, integration with X14-S2 uploads, file 0127_customer_link_uploads.sql on its branch) - More than keeping
   both sides. The overlapping definitions are whole-function replacements in two different files, so git reports no
   conflict and the later migration silently erases the earlier one's terms. Both packets replace:
   - platform.contact_recipient: kind list 'submitFiles' (S2:65) vs 'sign' (SQL:236); the last file needs all four.
   - platform.contact_live_grant: S2's CASE to contact_upload_allowed (S2:124-125) and this packet's pointer rule
     (SQL:282-283).
   - platform.contact_staff_terms: S2's submitFiles branch, the 'request' key and the NULL-version guard before the
     STRICT publication read on revoke (S2:372-375, 402-404, 417); this packet's sign-issue refusal and
     signature_reissue_allowed (SQL:614-616, 634).
   - contact_access_events_event_type_check: S2 adds 'submit'; this packet adds 'sign', 'sign-void', 'receipt-read'.
   Only S2: contact_read, contact_outstanding_grants, nullable contact_grants.version_id/digest.
   Only this packet: contact_redeem, contact_staff_commit, document_module_fields (rename plus wrapper).
   With this packet at 0131 after S2 at 0129, 0131 must be hand-merged to carry S2's terms in those three functions and
   the CHECK, and S2's controls plus the ten S1 controls must point at 0131. Without that, file requests stop working
   with no conflict shown; the evidence job should catch it because S2's mutations would hit dead text.
   Migration 0128 on the branch, rung 88 (packages/canonical-model/src/documents.ts:5), shard 62 and the
   reserved-shard list are as the record states; whether 88 is still free on main is under "could not verify".

15. NOTE (claim 8 wording) - "Signed" is printed before a seal verifies, without the signer or a download.
   Office Record (surface-runtime.ts:6464-6470): verified -> "Signed vN by <name>, <time>, receipt R-xxxxxxxx" plus
   "Download signed receipt"; no seal yet -> "Signed vN, seal pending"; junk seal, revoked-key seal, or seals present
   with no root configured -> "Signed vN — the receipt cannot be verified". Name, receipt number and download appear
   only for a verified seal (document-attachments.ts:292, 1252), so a junk seal cannot pass as a verified receipt.
   Contact page (contact-http.ts:57-61): every unverified state, including a junk seal or no root configured, reads
   "Signed vN on <time> · receipt R-xxxxxxxx · Signed — receipt being sealed. Reload in a moment." for ever; the
   download stays hidden. The signature row is real in each case, so the word is true, but claim 8's "before showing
   Signed" is not literally what the code does. Fix: on the contact page say "cannot be verified yet" when an
   unverified seal exists, as the Record does.

16. NOTE - GET /.well-known/northstar-receipt-keys.json is unauthenticated, runs a database read and writes one log line
   per ignored key on every request (contact-http.ts:244-245, 332-336). Cache it.

COULD NOT VERIFY
- Nothing was executed here: no PostgreSQL, no tests, no pnpm. Lock-order and race conclusions come from reading.
- The TypeScript (about 3,000 changed lines) was read by three helper readers. I re-read myself the lines cited in
  findings 1-5 and 15, 10a, 11a, the sealer's supersede step (receipt-sealer.ts:463-484), the consent length schema
  and the cross-release consent check. I did not re-read flagSeals (document-attachments.ts:364-371), the rest of
  10 and 11, or the consumer list in 12a; those cites are on report.
- Whether rung 88 is still unallocated on main: my local origin/main has no rung 86-88 lines and may be stale.
- Whether the WebAuthn library rejects a non-increasing counter; signFinish holds no row lock across its three
  transactions (contact-identity.ts:603-656).
- Whether any default role holds northstar.documents:permission.void-signature, and whether adding it changes
  existing tenants' policy bytes (documentPermissionBindings, document-attachments.ts:112-127).
- Whether first-party package publishes run the consent revision check (only the Customize candidate path was traced).
- Browser behaviour of the contact Sign page (no browser spec exists; the record lists it as owed).
- Whether origin/main locally is current (it ends at 0127 here); S3's later commits and X17-DISPATCH-S2 were not read.
```
