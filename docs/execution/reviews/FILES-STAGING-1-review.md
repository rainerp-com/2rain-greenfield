VERDICT: FIX
Three production items, none of them a wrong claim. I found no path where a stage is claimed by the wrong record, field, uploader, company or tenant, no form stage published as an attach or the reverse, no grant wider than north_star_runtime, and no RLS gap. Item 1 (a quota seam with X14-S2) carries the verdict and needs an orchestrator ruling. Item 2 is a tenant-wide stall, latent until slice 2 wires staging. Item 3 is a weakened check on the existing attach entry point that no caller reaches today. All three are small SQL changes.

Line numbers: db/migrations/0136_files_form_staging.sql at 82efc421c ("0128:n"); S2 = db/migrations/0128_customer_link_uploads.sql at origin/packet/X14-CUSTOMER-LINKS-S2 3bf4be634 ("S2:n").

PRODUCTION

1. Quota seam with X14-S2: idle form stages block every contact upload, and contact stages plus form stages block staff uploads and PDFs. (0128:160-175 with S2:206-209)
   S2 refuses a contact upload when the sum over ALL stages plus the payload exceeds 20 MiB (S2:208-209, silent: the function returns no row). This packet adds up to 20 MiB of form stages that live 2 hours, and they are in that sum.
   Scenario A (forms first): two staff each leave 10 MiB of photos on unsaved forms. The form pool is 20 MiB. Every contact upload in that business now returns nothing, for up to 2 hours. Before this packet only seconds-long staff uploads sat in that sum.
   Scenario B (contacts first): contacts hold 19 MiB of staged files (they live up to 24 h or the grant's life). Staff forms then stage 20 MiB: the form pool check counts form kinds only (0128:165-167, 20 <= 20) and the tenant check passes (0128:170-171, 39 <= 40). A 2 MiB detail-page upload or an invoice PDF now gets "The upload staging quota is full." This is exactly what C19 says cannot happen ("idle form stages never block uploads or PDFs"); S2 alone kept 20 MiB for staff, this packet alone keeps 20 MiB for staff, both together keep 1 MiB.
   The ruling as written is met (contact stages are 'attach', inside the 40 MiB cap, outside the form pool and the per-uploader cap). The record's trial merge only tried contact-first with 1 MiB files, then stopped; it never tried a contact upload under a full form pool, nor a staff upload under both.
   Needs a ruling, because three reservations do not fit in 40 MiB. Two ways: (a) admit a form stage only while the sum over all kinds plus the payload stays within 20 MiB (forms and contacts then share one 20 MiB and staff always keep 20; cost: contact stages, and a staff upload in flight, can hold forms out); or (b) accept A and B and say so in ADR-0078 and in C19's claim. Either way add the two missing steps to the S2 test at integration.

2. The create-form retire rule waits on a stage row that a running scan holds, while holding the tenant documents lock. (0128:147-153; the same wait in unstage, 0128:385-391)
   Both scanner paths keep the stage row FOR UPDATE for the whole scan: packages/postgres-provider/src/document-scan-stage.ts:52-78 and apps/api/src/staged-scanner-worker.ts:57-86 (up to 25 s, and the worker does not stop when the browser goes away). The retire UPDATE runs after the tenant advisory lock is taken (0128:108) and touches the person's other create-form stages of that record type, scanned or not.
   Scenario: Dana drops a large photo on a New equipment form; its scan starts. She reloads (or has a second New equipment tab) and drops a photo there. That second request takes the tenant documents lock, then its retire UPDATE waits for the first photo's scan. Until that scan ends, every stage, every detail-page publish, every invoice PDF issue and every Save with files in that business queues behind her, each against its own 30 s deadline. It needs no stage id, so any person who may create and attach can script it and repeat it at will (two stage requests with two record ids).
   Unstage has the same wait (advisory lock, then the row FOR UPDATE) but is harder to reach: the tile learns its stage id only from the 201 that follows the scan (note section 4.1), so it bites only a caller that already holds the id of a stage being scanned again. Hardening there.
   It is a stall, not a deadlock: the scanner never takes the advisory lock, and pointer and epoch are FOR SHARE on both sides (0033:723-727). The existing kernel only meets this for a stage that expires mid-scan. S2 met the same case and skips the locked row (S2:192-198, "one held by a running scan is skipped").
   Fix: the retire UPDATE selects its rows FOR UPDATE SKIP LOCKED as S2 does (a skipped stage stays counted and expires); unstage takes the row NOWAIT or SKIP LOCKED and answers a retryable refusal. Latent until slice 2 wires mode=stage/unstage, but both functions ship here and are granted here.

3. publish_document_upload no longer refuses a NULL revision. (0128:239-240, passed through at 0128:301) Production, low.
   On main (0060:548) "stored_revision IS DISTINCT FROM revision" refused a NULL revision with "The document record changed." The core now skips the comparison when the expected revision is NULL, and the attach wrapper passes the caller's value straight through. So the existing serving entry point publishes with no revision check when handed NULL.
   No caller sends NULL today: document-attachments.ts:776 passes record.revision (typed number, :98) and 0124:366 passes 1. But a caller bug that used to be refused out loud (pg sends undefined as NULL) now publishes onto a record that changed. This is the one behaviour change I found for existing attach callers.
   Fix: in the wrapper, raise the same D0409 when revision IS NULL; or give the core an explicit "check revision" flag that only apply_form_documents turns off.

NITS

4. Record claim 7 is not fully true: some form refusals carry no FILES_* key. 0128:92 (formEdit, record gone or archived), :125 (retried tile after a release or policy change), :126 (retried tile after a rejected scan: D0422 with the old sentence, not FILES_SCAN_REJECTED), :128 (retried tile after expiry, unstage or the reload rule: "This staged upload expired.", not FILES_STAGE_GONE), :25 (probe raise), :320 and :342 in the claim. All loud; slice 2 maps by hint and will have nothing to map.
5. Control C8 exercises the policy epoch only. A release activation between stage and Save (the fence half, and 0128:371 "active_release IS DISTINCT FROM release_now") has no test, so a mutation dropping only the fence term stays green.
6. C12 covers one of three absent-record probes. The scanner's (0128:202-203) and the replay branch's (0128:129) have no test; either could be swapped back to document_record_revision unseen.
7. C17's single mutation drops kind and field together and dies at the first assertion (field). The kind half is tested but never shown red on its own; "a generated stage offered as a claim" is not tested (it is refused: field_id NULL).
8. C7 accepts any D0404 (test :641). The control does go red for the right reason; asserting the hint FILES_FIELD_UNAVAILABLE would pin it.
9. No test that a person without the create permission cannot stage formCreate (0128:88, document_create_granted). If that function always answered true every test stays green.
10. Receipt-first in the claim (0128:353-357) answers before the kind check and before any authority check. An already published stage of this same person, record and field returns its receipt whatever its kind, and to a person who has since lost documents view. Nothing new attaches; the kernel's own receipt branch checks document_fields first (0128:226-234).
11. Claim validation (0128:325-327) lets a claim without fieldId or stageId through (NULL in the OR). The loop then refuses it FILES_STAGE_GONE (:349, :360), so it fails closed.
12. A formCreate stage's owner_scope is never checked to be a company: a tenant-wide member can stage with any text as scope. It can never be claimed (FILES_WRONG_COMPANY) and is bounded by the caps.
13. Design note section 10 says slice 1 confirms with a test who owns the definer functions and whether that owner bypasses RLS. Neither the test file nor the record's Owed carries it. C3's premise rests on it.
14. C19: the PDF half is owed (the record says so). The design's wording of the control was changed; the new one is discriminating.

CHECKED AND CLEAN

- Baseline: 0060 holds the live stage_document_upload, document_scan_stage and publish_document_upload; no later migration redefines them or grants the dropped 10-argument signature to another role. A plain search of all 128 migrations of the branch finds the three names only in 0048, 0060, 0116 (a call), 0124 (a call) and 0128, and no ALTER DEFAULT PRIVILEGES anywhere. The 10-argument call in document-attachments.ts:701 resolves to the new function with kind 'attach'.
- stage_document_upload for 'attach' and generated stages: same record rule, same lock order, same messages and codes, same 40 MiB arithmetic, 24 h expiry; stage_kind added to the same-input tuple. Customer statements (0124) take the same branch.
- document_scan_stage: unchanged for 'attach' and 'formEdit'; signature and grants kept, so 0116's document_scan_content and S2's scanner path are untouched.
- publish_document_upload: same locks in the same order, refuses non-'attach' stages, core body identical to 0060 apart from item 3 and the added hints.
- The claim: stage looked up by tenant, environment, the caller's own principal and upload id; kind, entity, field and record compared; company read from the stored row under its lock, never from the request; verdict compared with the writer's scanner policy; fence, epoch, attach authority, quota and counts in the core. Lock order pointer, epoch, record row, advisory lock, stage rows, as publication.
- Caps: per-uploader and form pool count form kinds only and only live stages, after expired stages are retired, all under the tenant documents lock; the 40 MiB cap counts every kind. Contact stages (S2) default to 'attach', sit in the 40 MiB cap and in neither form sum.
- Expiry: 2 h for form kinds, 24 h for attach; enforced in the claim (0128:358) and again in the core (0128:244).
- Create-form retire rule: only the caller's own principal, same record type, kind formCreate, another record id, unclaimed. It cannot touch another person's, an edit form's, a detail-page or a contact stage; a refusal after it rolls it back.
- unstage: caller's own, form kinds only, unclaimed; second call is a no-op; everything else the same not found.
- FILES_REMOVE_NOT_YET: a non-empty list is refused before the empty-claims return (0128:318-324); a removals value that is not an array is refused too (D0404); nothing is ignored.
- Grants: the three entry points to north_star_runtime only; the five internals revoked from PUBLIC with no grant; CREATE OR REPLACE keeps the old ACLs. No new table, so no new RLS surface.
- S2 once both are applied: no function of S2 is redefined or dropped here; S2's direct inserts satisfy the two new constraints; S2's pool test (S2 test :869-915) inserts 'attach' filler and is unaffected. Item 1 is the only seam.
- Controls C1, C2, C3, C5, C6, C7, C8, C12, C17, C18, C19: each mutation's original text occurs once, and I traced each mutated run to the named assertion failing for the stated reason.

COULD NOT VERIFY

- Nothing was run: no database, no tests. Judgements are from reading; the CI runs are taken from the record.
- Not read: the schema snapshot, the CI shard change, the architecture test edits, the ADR line, and the seven retargeted DOCS-1 controls.
- document_create_granted's reading of the operation shape (tier 'o0', createRecordEffect) is confirmed only by the test passing for a Customize type.
- From check 3: whether any create surface makes several records of one type in one form. If one does, the retire rule retires row 1's files when row 2 stages (loud at Save).

READ
0136_files_form_staging.sql, the test, the expected-red file, the packet record and the design note at 82efc421c; 0044, 0048, 0060, 0124, parts of 0116 and 0033; S2's migration and its pool test at 3bf4be634; document-attachments.ts :690-790, document-scan-stage.ts, staged-scanner-worker.ts; my check 3 result in full, the first read and the confirming read by their openings only (their findings are mapped in note section 10, which I read). Read-only: nothing edited, committed or pushed, no pnpm, no checkout. Two git archive extracts sit in the session scratchpad.
