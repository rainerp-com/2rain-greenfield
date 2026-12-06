# X14-CUSTOMER-LINKS-S2 critical review (Mythos, 2026-12-06)

```
VERDICT: FIX
I found no way for a contact to publish a file outside their live grant. The two defects are both "an outsider can
stop other people's uploads", not wrong data, and both have small fixes. M = db/migrations/0127_customer_link_uploads.sql.
DEFECT 1 (availability, crosses users) - M:192-200, with base 0060:434 and 0044:30-40.
  The 40 MB staging pool is one per tenant, shared with staff uploads and PDF issuance. It already existed; this
  packet makes it reachable by an outside party. A stage is left holding its bytes until expiry (up to 24 h or the
  grant's end) when the file is rejected, when it loses a race for the slot, or when publish refuses after a clean
  scan. Nothing retires it, and revoking the grant does not free it. Rejected files never fill the slot, so staging
  never says no. Scenario: a contact sends two 20 MB files that fail the scan; every staff upload and document
  issue in that tenant then gets "staging quota is full" until expiry, and the contact can repeat it.
  Smallest fix: in contact_upload_stage, refuse when this grant's unretired staged bytes would pass a small cap
  (one file per open slot), and retire the grant's earlier unpublished stage for the same category before INSERT.
DEFECT 2 (availability, no login needed) - apps/api/src/contact-upload-http.ts:114-144.
  The design note asks for shared attempt limits and rate-limiting of unknown attempts. Before the body is read the
  only checks are a cookie value and csrf(handle), and csrf is an HMAC keyed by that same cookie value
  (staff-protocol.ts:26), so anyone can make a matching pair. The process then buffers up to 20 MB and holds one of
  only two process-wide upload slots (line 125) for up to the 15 s request timeout (staff-main.ts:320). Two looping
  anonymous connections keep every real contact at 429. Nothing reaches the database, so nothing is audited.
  Smallest fix: call contact_upload_status (session + live grant) first and refuse before reading any body bytes.
NOTE 3 (a, e) outside the live grant - holds. Publish re-runs contact_live_grant after the scan (M:215): revoked,
  account recovered, other company, reassigned recipient, issuer's issue or upload authority withdrawn, release or
  fence change all return nothing. A policy-epoch change is caught by the stage's stored epoch (M:230). A stage is
  found only by (grant, retry key) (M:218). Internal category: three layers (M:99-101, M:180, file policy). Slot
  twice: primary key (grant, category) plus the check under the grant row lock (M:35, M:233). Both retry paths
  pass the live grant first and read back only that grant's own receipt.
NOTE 4 (b) scanner - holds. Unscanned, rejected, wrong policy or wrong digest publish nothing (M:228-229); the demo
  policy is refused outright (M:213); no socket means no upload route. 0127 adds no grant to the scanner login and
  the contact login cannot write a verdict. The scanner worker accepts only a scan request for one staged upload.
NOTE 5 (c) lock order - no cycle found by reading. Contact: issuer, account, grant, pointer, policy, record
  (FOR SHARE), advisory, stage. Staff publish: pointer, policy, record (FOR SHARE), advisory, stage. Scanner:
  pointer, policy, stage, then nothing. The record lock is FOR SHARE in both (0060:58), so no lock upgrade. S3's
  contact_decide also takes account then grant before the record.
NOTE 6 (d) replaced functions - compared line by line with 0116. The view branch of contact_staff_terms returns the
  same keys and values (no "request" key); revoke differs only when version is NULL. A view link with a NULL
  version, or a file request with a version, both fail (M:95, M:365, M:368-370); CHECK both-or-neither at M:9.
NOTE 7 (f) completion - holds. Slots are filled only by contact_submissions rows written in publish. The X3 guard
  (0087) counts any published upload in the field: it accepts the customer photo and, by design, a staff photo.
NOTE 8 (g) controls - verified in the logs of 47607531176: tested ref 2728a2281, and each of the five new controls
  reports "killed with the declared reason ... restored green". The nine re-pointed ones passed; 47607245558
  passed x14-contact-relation. The two later code commits touch only web, customization and a unit test. Each of
  the nine re-pointed strings occurs once in 0127. The nine slice-1 controls still on 0116 all sit in functions
  that 0127 does not replace, so none mutates dead text. No control exists for: slot uniqueness, the
  customer-visibility check, the demo-policy refusal, the scan digest/policy match.
NOTE 9 (h) holds. Both new tables: forced row security, no policies, revoked from PUBLIC. All six new functions
  revoked from PUBLIC; only stage, publish and status go to north_star_contact. search_path pinned everywhere.
  NULL tenant, environment, grant, epoch, key or policy return nothing. No first-party names in the migration,
  upload handler, test or customization file. Full CI 47611656009 is green (82 jobs) at 15e920dd1; the tip adds
  one commit that changes only the packet record (checked).
NOTE 10 five businesses - not shown for Submit files. The uploads test uses one record type ("Drop Stop") and
  does not turn on the fixture's five-business mode; the AI drafter is owed. Other test gaps (code present, no
  test seen): demo scanner policy at publish; a policy-epoch change between stage and publish.
NOTE 11 S3 merge. My local S3 ref equals GitHub's head (5f723d6d7). There S3 replaces contact_recipient only; it
  calls contact_live_grant but does not redefine it. S2's contact_recipient is S3's plus 'submitFiles' and S2's
  event list includes 'decide', so S2 landing second is safe as written. Not mechanical: if S3 later replaces
  contact_live_grant or contact_staff_terms, S2's copies must be rebuilt on S3's text or S2 silently undoes S3;
  any S3 control on contact_recipient text must be re-pointed at S2's file; the counters CLASSIFIED (580) and
  expectedTableCount (224) must be re-added, not picked from one side.
NOTE 12 small items, none publishes anything wrong.
  - Slice 1 contact_read on a file-request grant raises (0116:235, STRICT, NULL version); 403. Return early.
  - M:180 "IF NOT (... ? category)" is skipped when category is NULL; later checks still refuse. Use IS NOT TRUE.
  - Record command bar (surface-runtime.ts:1512-1528): the revoke button for a file request shows an empty
    version, and there is no Replace button for one (staff revoke and issue again).
  - Staff can upload into a customer category and use up its count; the contact is then refused after the scan.
Could not verify:
- Nothing was run locally: no tests, no database, no concurrency runs. Lock findings are from reading the SQL.
- Release activation's lock order against the contact path (not in this diff; same exposure as slice 1), and
  that db/schema.snapshot.json matches the migration (CI green is my only evidence).
- Old-reader refusal of rung 85, the Customize screens in a browser, the phone flow on a real device; first-party
  names in every added line (I searched four main files, not the whole diff).
```

Orchestrator ruling: fix DEFECT 1 (per-grant staged-bytes cap of one file per open slot; retire the grant's earlier unpublished stage for the same category before INSERT; also retire a grant's stages on revoke if small) and DEFECT 2 (check session + live grant via contact_upload_status before reading any body bytes). Add controls for slot uniqueness, customer-visibility check, demo-policy refusal and scan digest/policy match (NOTE 8). Fix NOTE 12 items 1-2 (contact_read early return; IS NOT TRUE). Record NOTE 10 and NOTE 12 items 3-4 as owed. Do not merge main; integration follows X14-S3.
