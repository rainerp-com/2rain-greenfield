# FILES-STAGING-design-confirm (Mythos confirming read)

```text
VERDICT: AMEND AGAIN
Read: docs/design-notes/FILES-STAGING.md at 187772b4b ("note:"), first read at e264dc280, both amendment commits (78318ebc0 note only, 187772b4b packet record only), code from git archive of the tip. Read-only; nothing edited, no pnpm, no checkout.
The re-amend is small and needs no third full read. Neither item 1 nor 2 is silent: both are loud, but one is permanent and one misleads. Items 3-6 are controls, sequencing and wording.

MUST FIX IN THE NOTE
1. The "live move approval" refusal can lock a record's files for ever. note:370-373, C14 note:503. This is the first read correcting itself: Finding 1 asked for it (read:11) and the note did as told.
   Code: an APPROVED request cannot be declined (0119:264-267 answers alreadyDecided; trigger 0119:111-112 allows only APPROVED -> APPROVED or CONSUMED) and is consumed only while image_digest equals the current image (0119:380-382). No later migration adds a cancel or expiry (0120 is a worklist read only; 0121-0126 do not touch the table). A PENDING one stays until a decider declines it.
   Scenario: a move is approved, someone corrects a field, the move is never run. From then on no file on that record can be removed, including files added later, and "an approval relied on it" (note:320) is untrue.
   The refusal is not needed: once the 0119 reader skips retired links (note:404), a removal changes the image, so decide answers stale (0119:276) and consume finds nothing (0119:382; interpreter :4178-4201 refuses the move out loud).
   Amendment: drop the live-approval refusal, keep the consumed-approval and guard markers (D10 unchanged); or refuse only when the request's image_digest equals the record's current image. Re-aim C14.
2. The 10 MiB per-person cap (note:274-276; the pool is the owner's ruling, the figure 10 is the note's own) has two bad cases.
   a) It is below the largest allowed file: documents.ts:14 (DOCUMENT_BLOB_MAX_BYTES 20 MiB), field maxBytes at 0060:342. A 12 MB PDF the field allows can never be added in a form; the tile says "You have too many files waiting" (note:310) when none are.
   b) Reload: two 5 MB photos (the note's own size, note:560), then a reload. The old stages cannot be unstaged from the page (note:106-108) and hold the whole 10 MiB for 2 hours; the person cannot add any file to any form, and the sentence tells them to "save or remove" files they cannot reach.
   Amendment: a file larger than the cap gets its own sentence ("Too large to add before saving. Save first, then add it on the record."); and a way out of (b): staging for a new form record id by the same person on the same surface retires that person's older unclaimed stages there, or a "clear my waiting files" action. Ordinary tests for both.
3. Removal authority has weak controls. (a) C16 (note:505) removes only the executor permission check; retire_document_link also checks document_fields(...,'upload') (note:365), so the test likely stays green. Name both mutations. (b) Edit-form removals skip the gateway (note:415-417): add "may update, may not attach, sends files-remove -> whole Save refused". (c) Nothing proves a removal names a link of THIS record, field and company (note:150, :363): add "link of another record or company -> refused, no retirement row"; mutation: drop that predicate.
4. Removals straddle the slices. apply_form_documents takes removals in slice 1 (note:439-442, :455) and the gateway passes them in slice 2 (note:525), but retire_document_link and its table are slice 4 (note:445, :539). The note is silent on the gap. State: until slice 4 a non-empty removals list is refused, never ignored; move "replace the only image" to slice 4.
5. Wording, Finding 8: note:164-168 cites interpreter :5249-5262 as the staging path; those lines are the APPLY of a decided change. Staging never passes the gateway (surface-composition.ts:3141-3152 -> serving-gateways.ts:387-397 -> move-approval-service.ts:690-701, which refuses any key but recordId, expectedRevision, patch), and an edit Save on a gated record is refused whole (interpreter :4222-4227). Nothing is dropped silently; aim C20's third case at the apply invocation (move-approval-service.ts:1165).
6. Wording: note:365, :393-396 say the record row is taken FOR UPDATE; document_record_revision(lock_row) takes FOR SHARE (0060:58). That still conflicts with the move's FOR UPDATE (move-approval.ts:97), so the claim holds; name the mode. Say mode=detach is UI-channel only, as attach is (document-publication.ts:63).

CONFIRMED ADDRESSED (not papered over)
7. Finding 1 otherwise: markers in the move's own transaction; guards are transition-only (interpreter :4102-4109); evidence read :4498-4523; both readers excluded with a reason; C13, C15. Note the width: a guard pins every uploaded file of the field, and a consumed approval pins every file on the record (note:383-387). Loud, and a one-way door (D10) the owner must accept knowingly.
8. Finding 2: digest fold follows the recordCompanyId pattern (semantic-operation-gateway.ts:1424-1433); key at interpreter :1754-1757; "changed" test surface-runtime.ts:2829-2831; C11.
9. Finding 3: retirement row is the audit record; detach through the gateway as attach (document-publication.ts:44-72).
10. Findings 4, 5: no re-scan, C6 mutation discriminates; probe replaces the NULL test (0060:39-61), C12. Finding 6: reload claim dropped; component-registry.ts:2063 confirmed.
11. Findings 7, 9: removals before claims (count at 0060:563-568); lock order matches publish (0060:523-534), stage calls retire under the advisory lock (0060:408, :433).
12. Finding 8 otherwise: trusted calls after the module role is reset, same client and transaction (interpreter :1850, :2278-2282), UI and non-sentinel gated (:2283-2286). No module-role grant.
13. Findings 10 (pool, C19; 0060:434-435), 11 (C3, C5, C7 re-aimed; C17, C18 added), 12, 13, 14: as asked.
14. No finding was rejected (note:588-589 "all fourteen hold"), so there is no rejection to check.
15. Owner rulings: generic building block, Customize types get it through the field and the derived detach operation (documents.ts:33-36 pattern); sentences are plain; claims are UI-only, so the assistant cannot attach or remove through a Save. The 2 h, 20/10 MiB and "who may attach may remove" are platform constants (Q2-Q4, D5), not per-business settings: the owner should accept that knowingly.

COULD NOT VERIFY
- Nothing was run: no database, no tests. Lock, deadlock and "stays green" judgements are from reading.
- Whether the guard's field list can be handed out of withModuleRuntimeRole to the marker call (the note names a fallback).
- What sentence insertRecord (:5603) gives on a duplicate recordId (plain INSERT; the 23505 mapping at :13311 covers scoped-unique indexes only).
- Who owns the definer functions; 0044, 0048, 0116 cites taken from the first read; FORMS-UX and ADR-0078 not re-read; the amendment diff was read as the whole tip note, not line by line against the old one.
```
