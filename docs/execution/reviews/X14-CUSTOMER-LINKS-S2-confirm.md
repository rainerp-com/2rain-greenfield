# X14-CUSTOMER-LINKS-S2 confirming review (VERDICT: MERGE)

Verbatim copy of the orchestrator's full text committed at `53e96247d` (`X14-CUSTOMER-LINKS-S2-confirm-full.md`; source 2rain-missions/X14-S2-confirm.result.txt). Integration notes: NOTE 8.

```text
VERDICT: MERGE
Both round-1 defects are closed in code and no fix opened a new way to publish, read or lose data. What is left is
availability only, fails closed, and is bounded; I list it as notes so the owner can decide on follow-ups.
M = db/migrations/0127_customer_link_uploads.sql, H = apps/api/src/contact-upload-http.ts,
T = test/postgres/customer-link-uploads.test.ts. Read at tip 6927956d0 (the tip commit changes only the packet doc).
No DEFECT found.

NOTE 1 (DEFECT 1, staff pool) - closed, with one bounded leftover. M:190-209, 247-252, 280-286, 309-319.
  - All staged bytes of contacts together can never pass 20 MB: a contact stage is refused when the whole pool plus
    the new file would pass 20 MB (M:208-209), and every insert is under the same tenant lock as staff staging
    (M:189, 0060:408). Many grants, many contacts and races do not get past this. A single staff file or invoice
    PDF of any allowed size therefore always fits beside contact bytes.
  - Leftover: staff used to have 40 MB of room and now have 40 MB minus whatever contacts hold. A staff file F is
    still refused when contact bytes + other staff files still staged + F > 40 MB. Scenario: a contact leaves 20 MB
    of scan-rejected files; one staff 5 MB file was rejected an hour ago (it lingers 24 h, old behaviour); a staff
    20 MB upload is refused. So "cannot block a staff upload" is true for one file at a time, not for several.
  - Retirement cannot touch a published version or another grant: every retiring statement selects through
    contact_upload_stages by (tenant, environment, company, grant[, category]) and only rows not yet retired
    (M:195-198, 283-286, 312-315); a published stage is already retired (M:280) and its bytes live in the blob
    table. M:251 retires only the caller's own stage, after the receipt check at M:237. Staff stages are never in
    contact_upload_stages. The expiry sweep at M:190 is the same sweep staff staging already runs.
  - Lock order - no cycle found by reading. Contact stage and publish: account, grant, pointer, policy, record
    (FOR SHARE), tenant lock, stage. Scanner worker: pointer, policy, stage, then it waits for nothing and never
    takes the tenant lock (staged-scanner-worker.ts:57-86 holds the stage row for the whole scan). Staff publish:
    record, tenant lock, stage. The revoke trigger and both slot retirements use SKIP LOCKED, so they never wait.
    Staff revoke/reissue lock the contact account before the grant (M:360-361), so a contact upload on the same
    account queues before the trigger runs; on another account the revoke needs nothing the contact holds.
  - No lost retirement: stage, publish and revoke for one grant all hold that grant's row lock, so they run one
    after another, and the trigger reads fresh rows. Only a stage held by a running scan is skipped; it then
    publishes legitimately, retires itself at M:251, or stays until expiry (see 2c).

NOTE 2 (things the fix does not cover; none publishes anything) - M:208-209, M:244-246, M:317-319.
  a. The 20 MB limit counts staff bytes too, and contacts share it. Any 20 MB in the pool refuses every contact
     upload in the tenant with a plain 403 and no event. Scenario: categories allow up to 20 MB each
     (schemas.ts:3327); one contact's rejected 20 MB file, or one failed staff upload lingering 24 h, stops all
     other customers' uploads until it expires, and a contact can repeat it. With the fixture's 1 MB categories it
     takes about 20 abandoned rejected files across grants. Smallest fix: in the sweep at M:190-191 also retire
     this tenant's contact stages with scan_clean IS FALSE (they can never publish; the page already drops the
     retry key on 422, H:39).
  b. Only revocation frees a grant's stages. A grant that dies by account recovery, reassignment, withdrawn issuer
     authority, release or fence change keeps its bytes until expiry (24 h at most). Bounded by 2a's 20 MB.
  c. A refusal at M:244-246 (rejected, wrong policy, old epoch) does not retire the stage. One rejected stage that
     was under scan while its slot filled stays and counts against the grant's cap for its other slot (M:199-205);
     that contact is then refused there until expiry. Needs two simultaneous uploads to one slot; self-inflicted.
  d. A contact with a live session can still take both process-wide upload slots (H:135) with two slow uploads and
     keep other contacts at 429. It now needs a real, named, revocable contact. Smallest fix: one active upload per
     grant. Each refused attempt on a dead grant also writes one 'refuse' event (M:298), as slice 1's read does.

NOTE 3 (DEFECT 2) - closed. H:114-134.
  Session, live grant and the requested slot are resolved by contact_upload_status before the slot counter and
  before the first body byte (H:128-133). A forged pair finds no session; an expired session or a view/decide
  grant returns no rows (M:139, M:146-147); a revoked or otherwise dead grant returns no rows (M:297-298). All get
  403 with the body unread and no slot taken. The read stops at the slot's own size (H:134, H:147). Test T:1193-1225
  holds two forged requests open and still uploads. Gaps: no test sends a file larger than the slot (no 413 case),
  and an anonymous request now costs one indexed session lookup instead of memory.

NOTE 4 (NOTE 8 controls) - each kills what it declares; logs of 47624620968 read for all six new controls and
  for access-audit and reader-scope: "killed with the declared reason ... restored green" at b2b93ea2c. All 23
  jobs succeeded. Every control string occurs exactly once in its file.
  - slot-unique: the mutant is stopped by the table's primary key (M:35), so the test fails on a publish error,
    not on a second submission. The control proves the check is reached; the key is the real backstop.
  - customer-category on the compiler (packages/compiler/src/documents.ts:61): right place. The SQL check (M:99-101)
    can only be reached by a release naming an internal category, which the compiler refuses to build.
  - demo-policy and scan-policy: exact. scan-policy exercises the policy half; the digest half is already forced
    by the table check in 0048:23-27.
  - staff-reserve and forged-session: exact (pool filled to 38 MB, then three rejected contact files; two held
    forged requests).
  - Policy-epoch test (T:959-973): a real epoch bump refuses publish, and the same session then submits normally,
    so the refusal is the epoch. It is a test, not a mutation control.
  - Re-pointed x14-access-audit, x14-reader-scope, x14-read-address: their text now sits in 0127's contact_read
    (M:441-460), which is the live definition; left on 0116 they would have mutated dead text.

NOTE 5 (NOTE 12.1-2) - done. contact_read differs from 0116:222-241 by one clause, "OR g.version_id IS NULL"
  (M:454), placed after the live-grant check; a file request returns no row, tested at T:488-493. M:180 uses
  IS NOT TRUE, so a NULL category is refused there.

NOTE 6 (assertions) - one changed in kind, none removed. The old "two uploads race for one slot" test published
  both keys at the same moment; the new one (T:737-813) publishes them one after the other with a scan held. The
  outcome is still guarded three ways, but two publishes running at once are no longer exercised. Smallest fix:
  add a Promise.all publish of two clean stages beside it. Everything else is added or split (the unit test's
  two refusals are now asserted separately).

NOTE 7 (CI) - confirmed on GitHub: full CI 47631121797 success, 82 jobs, at b2b93ea2c; files run 47624618931
  success; snapshot run 47624617267 success; all on branch packet/X14-CUSTOMER-LINKS-S2.

NOTE 8 (S3 integration) - no semantic conflict, but more than renumbering. S3 read at branch head 31af61181.
  - SQL: S3 replaces only contact_recipient; S2's copy is S3's text plus 'submitFiles' (one-line difference), and
    S2's event list includes 'decide'. S3 does not touch contact_staff_terms, contact_read, contact_live_grant or
    contact_outstanding_grants, and S2's copies treat a decide link exactly like a view link. S3's decision_open
    refuses a file-request grant before its NOT NULL insert. The revoke trigger does nothing for a decide grant.
    S3's decide locks account, grant, then record, the same order as S2. None of S3's 14 controls mutates text
    that S2 replaces. S2 must land after S3; the reverse order would drop 'submitFiles' and 'submit'.
  - Besides the migration number and rung: 12 files are changed by both and need both sides kept, not one picked:
    apps/api/src/contact-http.ts, apps/web/src/customize-screen.ts, db/schema.snapshot.json (regenerate),
    packages/canonical-model/src/{document-template-schema,documents,reader-rungs}.ts,
    packages/compiler/src/{documents,projections}.ts, packages/customization/src/{customer-link,targets}.ts,
    test/architecture/expected-red-live-target.test.ts (CLASSIFIED: S3 589, S2 584 - recount),
    test/architecture/tenant-completeness.manifest.json (table count - recount).
  - The new file name must be updated in both evidence files (23 entries point at 0127_customer_link_uploads.sql)
    and in the comment at M:5. Re-run the 23 controls after the merge, because the compiler control's line
    (documents.ts:61) sits next to S3's added block.

Could not verify:
- Nothing was run locally: no tests, no database, no concurrency. Lock and race findings are from reading the SQL.
- PR #198's metadata (the command was not permitted). S3 was read at its branch head 31af61181; re-check if it moves.
- The snapshot's contents and the x14-read-address log line: only the job conclusions were seen.
- That document_record_revision's row lock is FOR SHARE (taken from my round-1 reading of 0060:58, not re-read).
- The merged result of S3 + S2: I compared the two branches; I did not build or test a merge.
- Behaviour of the HTTP server when a refused request leaves its body unsent (socket held to the 15 s timeout).
```
