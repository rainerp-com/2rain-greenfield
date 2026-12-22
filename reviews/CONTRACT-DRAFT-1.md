Verdict: REVISE
708551000d65ec4b25529f5b4565a5ca338e1e8f

Round 2. Read: the commits after 93d886456 (f550d137a, 772d270ae, 11ebd502e, 4a9177f76, a278efb26, 0040064d6, 0167591aa, 708551000) and what the merge dcd2d061c changed by hand. SIGNED-MOVE-1 is judged elsewhere. Nothing was run.

## The first review's defects
- **B1 (a field nobody chose): closed for the PDF and the link, open for the receipt.** See B1 below. On the paper it is closed at the cause: the number is one of the printed fields or none, `templateFieldIds` then lists only chosen fields, and the compiler refuses a link whose disclosed list differs from the template (`compiler/src/documents.ts:113`).
- **B2 ("Authorized representative"): closed.** The form has no default, the drafter refuses an empty one, the author's sentences and the approver's text name it, and `contractChoice` reads it back. Its three controls are genuine.
- N1 (fixed currency), N2 (leaves the company), N3 (approver's text pinned), N5 (true sentence for a shared ID): closed. N6: half closed (see below). N4, N7, N8, N9: now told in the record.

## Blocking

### B1. The signed receipt still gives the customer the record's name, chosen or not
`db/migrations/0130_contract_signatures.sql:395-403` (`signature_parties`) and `:425`, with `0116_customer_link_views.sql:251-283` (`contact_record_caption`).
Every signed receipt stores `record.displayId`: the stored value of the field that is the title of the record's page. On an owner-built type that is its first field, Name, unless its page was given another title (`apply/record-type.ts:71-76`, `apply/editor.ts:142`). After signing, the customer's page offers "Download signed receipt". The ZIP holds `receipt.json`, the exact stored receipt (`apps/api/src/contact-http.ts`, route `receipt-bundle`; `stored-zip.ts:88-91`).
Scenario: Name holds "Morgan, slow payer, cash first". The owner prints Starts at, Agreed price and Currency, and chooses "No number". The PDF no longer shows the name. Morgan signs, downloads the receipt, and reads `"displayId":"Morgan, slow payer, cash first"`. It is sealed and kept for good.
- Nobody was told: not `contractSentences`, not `renderReleaseDiff`, not the record. The record's claim 2 ("The customer is shown only the fields the owner chose") and its decision "the printed list is all the customer reads" are untrue.
- No right stops it. `contact_record_caption` checks that the SENDER may read the record. It never asks for `customer_disclose_<name>`, and the name is not in `disclosedFieldIds`.
- The receipt code is older than this packet, and round 1 missed it too. It blocks here because this packet is the first to let an owner leave the name off, and promises that this works. The ruling says the field is "not disclosed otherwise".
- The new PostgreSQL test checks only the PDF for "Roof repair", then signs and never opens the receipt.
Fix (preferred): the receipt carries the name only when the title field is in the sign link's `disclosedFieldIds`; otherwise it carries the record's ID, the fallback the function already has (`coalesce(caption, record_key::text)`). One new migration replaces the function(s) and keeps everything else. The draft and the commit both build the body through `signature_sign_body`, so they stay equal. Receipts already stored are not touched.
If the orchestrator prefers no SQL: the author's sentences AND the approver's text must say that the receipt names the record by its “Name”, and the form must say it beside "Fields to print". That tells people; it does not give them the choice.
Test: in `contract-draft.test.ts`, after `sign(invite)`, read the stored receipt: it must not contain "Roof repair"; with Name printed it must. Control: put the caption back unconditionally.

## Every path to the customer, checked
| Path | What it shows | Chosen or named to the approver? |
|---|---|---|
| PDF top | company name; the number if chosen | yes |
| PDF body | heading, text, each printed field, page numbers | yes, each on a line of its own |
| Lines, totals, linked names, notes | a contract drafts no table; a link's name cannot be printed; a total or note is an ordinary field and must be chosen | yes |
| File name (in the receipt) | document name, and the number if chosen | yes |
| Signing page | link name, slot name, signer label, "signs as", consent words | yes in the approver's text; the author is not told the link name or the signer label |
| Receipt: `record.displayId` | the record's Name | **no: B1** |
| Receipt: `record.label` and IDs | the record type's name, internal IDs | not told, see N1 |
| Receipt: signer | see "Who signs" | N1 |
| Void, after signing | the staff member's name and the reason typed | not told, see N1 |
`confidential` and `restricted` fields cannot reach any of these.

## Does the approver's text list exactly what the customer sees?
For the page and the PDF, yes: link, hours, company name, every disclosed field, the number or "Prints no document number", every printed label with its field, the text, consent title and words, signer label, "signs as". The text is the one the approval binds. For the receipt, no (B1, N1).

## Who signs, and who says so
- The customer types their own name; it is stored as typed and tied to their passkey.
- `displayName` and `onBehalfOf` are the title of the customer's own record, as staff wrote it. So words staff put in a customer's name also reach the customer.
- The signer label is the name of the customer link on the record type. "Signs as" is the owner's words. The platform supplies none of these any more in this packet.
- Two older ways still supply "Authorized representative": `signature-slot-draft.ts:349` when the assistant leaves it out, and the older form's visible default. The approver's text now names it both ways. Not blocking.

## Should fix in the same round (not blocking)
- N1. Say once, in the approver's text for a new signature slot: the receipt the customer can download also names the company, the kind of record, and the customer as your record names them; if a signature is voided, the customer reads who voided it and why.
- N2. N6 is closed only for the title and the text. A printed field LABEL the PDF font cannot show (Polish, Cyrillic) still goes live; then every Generate PDF fails and the guarded action can never be done. Pass each `printedName` through `unprintableInPdf` too.
- N3. A chosen number that is empty or longer than 100 characters stops the PDF with a general error (`issueIdentity`). It fails loudly. Name it in the record beside N7.
- N4. The rule "only a contract may go without a number" (compiler) has a test but no control.
- N5. A release with a contract without a number cannot be read by an older program. The record says so and no reader rung was taken. It refuses, it does not misread; the integrator should know it before any rollback.

## Controls
The six new controls remove what they name, and each `original` occurs once. `contract-unchosen-field-shown` proves the link and the template, not the receipt. The re-pointed `sign-slot-issuer-authority` and `sign-slot-wrong-signer` keep the same mutation.
The consent-words control on the gate that really runs (`bs1-any-consent`) exists only on `claude/wip-BOOKED-STAGES-1-contract`. The explanation given is right: other well-formed words are another valid design, and the approver's bound text is what protects them.

## Together with DOC-GRANTS-1
**Not safe at this tip.** On an installed company nobody can send a contract today, so B1 is out of reach there. DOC-GRANTS-1 gives the owner seat the send, view, download and disclose rights at go-live; then the first signed contract hands the record's name to the customer. Even without the disclose right for Name, or after it is taken away, the receipt still shows it.
Once B1 is closed it is safe on this point: the owner then gets a disclose right for exactly the fields they chose and the approver read, plus the company name. DOC-GRANTS-1 still needs its own fixes (the "Access change" sentence, the true words about undoing). Say in this packet's record that the per-field right is then given automatically (claim 6 reads as if somebody still has to give it).

## What the integrator must watch (into origin/packet/BATCH-253, 6c350416c)
- **Order**: SIGNED-MOVE-1's fixed tip, then this packet after merging it, then BOOKED-STAGES-1. This tip holds only SIGNED-MOVE-1 5749ead77, from before its fix round.
- **A sentence that will become untrue**: `contractSentences` says fields "can be edited only in the first stage". The ruling for SIGNED-MOVE-1 moves the start of the lock to the state the waiting move reaches. After that merge the sentence must change, or the owner is told something false. No test in this packet pins it.
- **BOOKED-STAGES-1** (fd22f7b36) carries the OLD contract code, with both first-round defects. Never join it without this tip. The prepared merge is `claude/wip-BOOKED-STAGES-1-contract` fb7cf8481; it has this code but not the last record commits, and it will need the B1 fix as well.
- **Migrations**: BATCH-253 already has 0227 and 0228. Renumber 0227_signed_move_guard and any new one, and re-point the seven control entries that name it: SIGNED-MOVE-1 (5), SIGN-SLOT-CUSTOMIZE-S2 (1) and S3 (1). DOC-GRANTS-1's 0223 also moves. Capture the schema snapshot again.
- **Files changed on both sides**: `render.ts` (keep BOTH: the new "at the top as the document’s number" and "signs as" lines, and the batch's older-record and new-action sentences), `customize-screen.ts`, `module-runtime-interpreter.ts`, `reader-rungs.ts`, `patch.ts`, `change-member.ts`, `index.ts`, `ai-draft.ts`, `ai-draft-kinds.ts`, `authoring-rules.ts`, `ai-builder-parity.test.ts`, `expected-red-live-target.test.ts`, `repository-hygiene.test.ts`, `reachability-producers.ts`, `package.json`, `ci.yml`.
- **Counts**: `CLASSIFIED` is 1563 here and 1564 there; let `regen-shared` recompute it. Operation reader rung 144 is SIGNED-MOVE-1's; the batch's 144 is a surface rung, a different table, so no clash.
- The approver's text changes for every template and signature slot: a review asked for before the join and not yet approved may have to be asked again.

## Not verified
- Nothing was run; all counts are the lane's. B1 is read from the SQL and the page code, not seen in a downloaded receipt. No existing test pins `displayId` from a real signature.
- The lane's own "not run" stands: full CI, and the snapshot after 0223 became 0227.
- BOOKED-STAGES-1's wip merge was read only for its gate and its use of the sentences.
