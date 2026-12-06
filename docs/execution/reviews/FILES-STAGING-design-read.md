# FILES-STAGING — Critical design read (Mythos 5.2, 2026-12-06)

```text
VERDICT: BUILD WITH AMENDMENTS
Read: docs/design-notes/FILES-STAGING.md at d5d046c05 ("note:"), code at origin/main 3ce189bc5. Read-only; nothing edited, no pnpm, no checkout.
Kernel reuse (one publication core, uploader/tenant/company binding, in-transaction claim) holds against the code. Findings 1-6 are silent harm and must be fixed in the note before slice 1.

FINDING 1 (f) Removing a file silently un-does or hides guard and approval evidence. note:291-292 lists only list/read/contact readers.
  Code: db/migrations/0087_transition_guard_evidence.sql:6-7,13-24 ("never deleted, so presence is monotone"; live caller module-runtime-interpreter.ts:4512); 0119_record_move_approvals.sql:157-167 (attachments are part of the approval image; live caller move-approval.ts:175).
  Scenario: a move needs a signed delivery photo; anyone with attach rights removes it afterwards, the record stays moved and nobody can see what was shown. Or the reverse: the guard still passes on a removed photo.
  Amendment: both functions exclude retired links; refuse removal of an uploaded file that a completed guard or a pending/granted approval relied on (or rule it out explicitly, owner call); add a red control for each.
FINDING 2 (b) Claims are outside the idempotency digest. note:126-128 ("not operation arguments").
  Code: trust/postgres-trust-service.ts:223-252 replays on inputDigest; interpreter :1754-1757; surface-runtime.ts:2829-2831 reuses the key when the submission is "unchanged".
  Scenario: Save succeeds but the response is lost; the person adds a photo and saves again with the same key: "Saved", photo never attached, stage expires.
  Amendment: documentClaims and documentRemovals are part of the digested input and of the form's "changed" test; red control: same key plus one extra claim must refuse, not replay.
FINDING 3 (f) Detach has no audit home and no gateway path. note:286-287, 294.
  Code: 0044_document_attachments.sql:76-84 (audit PK is link_id, so a second row for the link cannot exist), 0048:34-35 (immutable); attach today goes through the operation gateway (document-publication.ts:44-72), mode=detach is not said to.
  Amendment: the retirement row is the audit record (who, when, operation id, record revision); mode=detach invokes the detach operation through the gateway like attach (trust audit, policy-version check); red control: detach by someone without document_attach_<type> is refused.
FINDING 4 (c) The pre-claim re-scan cannot run as written. note:191-194 vs note:91.
  Code: document-scan-stage.ts:31-66 scans bytes passed in by the upload request; at Save the web layer has none, and the note forbids a stage byte read.
  Amendment: no re-scan; a scanner-policy change makes the stage stale (FILES_STAGE_STALE, add the file again). Name where the record writer gets the current scanner policy version (today scanner.policyVersion, document-attachments.ts:774); it must never be read from the stage row. C6 red control must cover "verdict under an old policy".
FINDING 5 (a,b) "Record must not exist" fails open. note:103, 187-189.
  Code: 0060_generated_document_sources.sql:43-46,61: document_record_revision returns NULL for absent, archived, other company, unknown entity and missing table alike.
  Amendment: a dedicated existence probe by tenant+entity+id that ignores company and archive and refuses unknown entities; red control: stage formCreate against an id that exists in another company or is archived must refuse.
FINDING 6 (a) "Stage survives reload" is false and implies an uncontrolled read. note:49, 93-95.
  Code: apps/web/src/component-registry.ts:2063 makes a fresh recordId on every render, so a reload orphans stages (they still eat the allowance for 2 h). Showing name/size after re-render needs a stage metadata read that the note neither designs nor tests.
  Amendment: design that read (uploader-only, same 404 for foreign ids, no bytes) with a red control, or drop the reload claim; keep the submitted recordId on refused re-render (already filed, note:176-179).
FINDING 7 (b,i) Replace on a full field always refuses. note:297-298 runs removals after claims; the core counts per claim (0060:563-568), so a maxCount 1 Image field refuses FILES_FIELD_FULL.
  Amendment: removals first, then claims, in one transaction; ordinary test "replace the only image in an edit form".
FINDING 8 (g,i) Wrong role for the claim grant. note:320, 327 grant north_star_runtime; the write runs as north_star_module_runtime (interpreter :1850, :2005, :12139; precedent 0087:27-29).
  Amendment: either grant claim_form_uploads/retire_document_link to north_star_module_runtime (a widening of the module DML role: name it as a door) or run the claim after RESET ROLE in the same transaction. Also refuse claims off the UI channel (workflow :1770, import, approval writer :5249-5262, verification sentinel).
FINDING 9 (b) Lock order differs from the kernel. note:142 locks the stage row first; publish takes the documents advisory lock, then the stage (0060:532-534), and stage calls run retire(NULL) under that lock (0060:408, 433). A stage expiring mid-claim can deadlock claim against another upload.
  Amendment: claim takes pointer, policy epoch, record row, advisory lock, then stage rows, as publish does.
FINDING 10 (d,e) Idle form stages can block today's uploads and invoice PDFs. note:205-210.
  Code: 0060:434-435 sums every stage, including generated PDFs, against 40 MiB. Today stages live seconds; form stages live 2 h, so two people at 20 MiB each refuse every upload and PDF issue in the business. The sentence "try again in a few minutes" is then wrong.
  Amendment: form kinds get their own pool (e.g. 20 MiB of the 40) so attach and generate keep headroom; the per-uploader cap applies to form kinds only (otherwise attach behaviour changes); control: full form pool does not refuse a detail-page upload or a PDF.
FINDING 11 (h) Red controls that would not turn red, and missing ones. note:353-362.
  C3: runtime has no table rights (0048:6-7) and every function filters on document_identity(); dropping the RLS policy likely stays green. Mutate the tenant predicate in the claim lookup instead.
  C5: a stage is bound to one record id and retired on publish (0060:581), so "another record" is refused by the record check, not the unique key; dropping the key stays green. Also note:142-143 ("retired: refuse") contradicts note:221-223 (replay returns the receipt; kernel order is receipt first, 0060:537-543). Fix the order, then make C5 "same stage twice on the same record gives one version".
  C7: the authority check lives in the core (0060:535), not the claim; name the mutation there.
  Missing controls: same uploader, right record, wrong field or wrong kind (attach or generated stage offered as a claim); unstage of another person's stage; expiry never touches a published version; stage_kind added to the same-input tuple (0060:412-413).
FINDING 12 (i) Slices. note:375-392. Slices 2 and 3 name no red control; C4 (atomic Save) can only be proven with the record writer, so it belongs to slice 2, not slice 1. Slice 2 needs a new surface resolver: withRecord accepts only surfaceRole 'record' (document-attachments.ts:857-862). Slice 4's reader changes (Finding 1) touch Critical SQL not listed in note:324-326.
FINDING 13 (j) One-way doors not named: the documentClaims/documentRemovals request shape and hidden-input names; the stage_kind vocabulary; the FILES_* reason keys; the immutable retirements table (cannot be reshaped later, 0048 trigger); the new grant to the module role (Finding 8).
FINDING 14 (minor) note:286 "signature evidence": no signature table exists in db/migrations, so that refusal has nothing to read; say so and add it with signatures. note:247 "Remove files" is wrong: removed bytes still count against storage (0060:556-561).
Checked and fine: (d) wrapper keeps publish_document_upload's checks, and refusing non-attach kinds stops an unscanned form stage leaking through upload; (g) ADD COLUMN ... DEFAULT 'attach' is safe on existing rows, number is provisional (latest on main is 0126); record write is READ COMMITTED with the principal set (request-context.ts:244, 993-995), as the kernel requires; expiry retires only unpublished stages (0044:131-153).

Q1 (claim at Save on edit): safe with Findings 2 and 7.
Q2 (2 hours): safe.
Q3 (20 MiB per person in 40 MiB): unsafe as written; safe with Finding 10.
Q4 (who may remove = who may attach): unsafe as written; safe with Findings 1 and 3.
Q5 (required does not block create): safe; matches ADR-0078 lines 122-123.
Q6 (issued/signed cannot be removed): safe for issued PDFs; extend to guard and approval evidence (Finding 1); "signed" is not checkable yet (Finding 14).
Q7 (removed files out of sight): safe only once the 0087 and 0119 readers are covered (Finding 1); customer links read generated PDFs only (0116:142-151), which cannot be removed.

Could not verify:
- Nothing was run: no database, no tests. Deadlock (9) and the C3/C5 control judgements are from reading the SQL.
- Who owns the definer functions and whether that owner bypasses RLS; whether north_star_module_runtime has USAGE on schema platform.
- insertRecord (:5603) behaviour on a client-chosen recordId that already exists; the approval-deferred update path with claims.
- Whether FILES-DROPZONE-1 ("Save first" tile) is on main; no such text found in apps/web/src at 3ce189bc5.
- FORMS-UX.md beyond the owner rulings and slice 8 summary; ADR-0078 beyond the staging, retention and requiredness lines.
```
