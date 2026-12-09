# FILES-STAGING design check 3 (Mythos narrow read)

```text
VERDICT: BUILD
1. ADDRESSED - live-approval refusal dropped, consumed-approval and guard markers kept (note:399-407, :412-421, D10 note:518-521, C14 note:547, Q4/Q6 note:619-624, :630-631).
2. ADDRESSED as ruled - own sentence for a file over the cap (note:291-296, :335); a new create-form record id retires the person's older unclaimed stages (note:297-303); tests (note:562-565). One leftover for edit forms, not blocking, see A below.
3. ADDRESSED - C16 names both mutations (note:549); C21, C22 added (note:555-556); predicate stated (note:396-398, :454-458). One wording point, see C below.
4. ADDRESSED - removals refused, never ignored, until slice 4 (note:201-203, :336, :573-576, :590-593); "replace the only image" moved to slice 4 (note:560-561, :654).
5. ADDRESSED, with one wrong sentence that will mislead the builder (note:173-175, C20 note:553), see B below. No harm follows from it.
6. ADDRESSED - FOR SHARE named and why it still serializes (note:193-196, :390-391, :428-431; re-read 0060:58 and move-approval.ts:97, both as stated); mode=detach UI-channel only (note:449-450).

NEW FINDINGS: no new silent harm found. Nothing is shown, lost or attached wrongly, no isolation predicate was loosened, and no permanent lock-out was introduced. Three wording corrections follow; each is a sentence, none needs another read. They can ride in the build brief.

A. Item 2, edit forms (loud, ends after 2 hours; for the orchestrator to accept or fold in).
   The reload rule fires on a NEW create-form record id. An edit form keeps its record id across a reload, so it is not covered.
   Scenario: on an edit form add two 5 MB photos, then reload. The hidden files:* inputs are gone, so the stages cannot be claimed or unstaged (note:106-110). They hold the person's whole 10 MiB for 2 hours. A maxCount 1 field on that record also refuses every new file for those 2 hours (note:304-305) with "Remove one, then add this one", which the person cannot do.
   This is the ruling applied as given, and it is not silent. But the amended Q3 line (note:617-618) says "a reload frees the person's old stages" without the limit. Correct it to "on a create form".

B. Item 5, one wrong fact (note:173-175) and one control case that cannot be built as written (C20, note:553; mapping row note:655).
   The note says the apply of a decided change "is not the UI channel, so the same refusal applies there". It is the UI channel: packages/postgres-provider/src/serving-gateways.ts:431-451 invokes it with issueInvocation(view, 'UI').
   Claims still cannot ride it, for a different reason: the staged input is rebuilt from exactly recordId, expectedRevision and patch (move-approval-service.ts:1158-1163), and staging refuses any other key (move-approval-service.ts:690-701). So the design is safe; only the stated reason is wrong.
   Effect on the builder: C20's third case ("the apply invocation carrying documentClaims -> refused by the channel refusal") cannot be made to happen, and the mutation "drop the channel refusal" would not turn it red.
   Correction: say the apply runs on the UI channel and is safe because its input is rebuilt from those three keys. Re-aim C20's third case: "a proposed change whose staged input carries documentClaims -> refused at staging (MODULE_CHANGE_APPROVAL_INPUT_INVALID), no approval row"; mutation: drop the extra-key check at :690-701. Fix the row at note:655 ("and on approval-staged updates") to match.
   My part: the confirming read told the note to aim C20 at the apply invocation. That instruction was wrong; the note did as told.
   Checked for a silent loss here and found none: the "Request approval" button belongs to the composition task screen (apps/web/src/surface-composition.ts:2767-2769, :3009, :3052, :3141-3153), not to the record edit form that carries the files:* inputs. An edit Save on a gated record is refused whole (module-runtime-interpreter.ts:4222-4227), which is loud.

C. Item 3, "this field" (note:396-398, C22 note:556).
   The predicate says the link must belong to "this field", but retire_document_link(scope, entity, record_key, link, active_release) (note:389) and mode=detach (note:445) carry no field. Say which: on detach the field is the link's own and must be among document_fields(..., 'upload'); the edit form compares the files-remove fieldId with the link's field. Otherwise C22's "another field -> refused" has nothing to check on the detail-page path.
   Display only: a blank line at note:554 cuts C21 and C22 out of the controls table.

CHECKED AND CLEAN
- Item 1, no new lock-out: a stale APPROVED request does not block a new one, because the live-move unique index includes image_digest (0119:80-83); consume matches the current image only (0119:380-382).
- Item 1, no approval quietly coming back for a different file: the image is built from link_id (0119:157-167), and a re-added file gets a new link_id.
- Item 2, the create-form retire rule touches only the person's own unclaimed formCreate stages and runs under the same advisory lock as a claim, so a Save in another tab either wins or is refused out loud (note:299-303, :204-207). The cost (a second create tab loses its waiting files, loudly) is written down.

COULD NOT VERIFY
- Nothing was run: no database, no tests. All judgements are from reading the note and the code.
- Whether any composition task (the screen with "Request approval") will ever carry a files field. Today it takes declared task inputs only, and the note's stage resolver covers create and edit surfaces only (note:94-98). If a later packet puts file tiles on a task screen, the request-approval branch passes only the operation input (surface-composition.ts:3144-3152) and would drop them without a word.
- Whether any create surface makes several records of the same entity in one form (rows with their own generated ids and file fields). If one does, the retire rule (keyed on entity, note:299-300) would retire row 1's files when row 2 stages: loud at Save, but that form could never carry files on two rows.

READ
Diff of docs/design-notes/FILES-STAGING.md d788e5134 -> 32940c09e line by line, the tip note at 32940c09e, and code from a git archive of 32940c09e (extracted under /tmp/claude-1000/mythos-work/fs3). The packet record commit 28282f086 was seen in the log only, not read. Read-only: nothing edited, committed or pushed, no pnpm, no checkout.
```
