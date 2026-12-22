Verdict: REVISE
93d886456a3201cd736ac5ab2fbe2a28a51e1dab

Read: the packet's own commits (3b1e33627, d9b2e10e7, b70fed49e, 18074cdcd, 93d886456) and what its merges changed by hand. SIGNED-MOVE-1 is judged elsewhere. Nothing was run.

## The five questions, short
- **Does the approver's bound text name everything?** The outside link: yes. The approval binds `releaseDiffBinding` -> `renderCompiledDiff` -> `renderReleaseDiff`, and `render.ts:1015-1030` prints the link name, the document, the contact link, "for up to 8 hours", the company name and every disclosed field. The consent words, the signer, the guard and the edit lock are there too. One thing is missing: what the customer signs *as* (B2). The sentences the AUTHOR confirms say less than that text (B1, B2, N2).
- **Can the guarded move be reached without a signature?** No way found. `guardMove` binds every move into the same target state, action names are unique on a record type, and the guard is always drafted and always compared in the rebuild. This rests on SIGNED-MOVE-1.
- **Can the paper differ from the record?** Printed values cannot: the guard compares the printed revision with the stored one (0227). But the paper prints a field nobody chose (B1), and in one case leaves the currency out (N1).
- **Does it grant anything?** No grant, role or migration of its own. As with every customer link, each disclosed field becomes a declared `customer_disclose_*` permission (`serving-gateways.ts:1159-1187`). That now includes B1's unchosen field and date-times, and DOC-GRANTS-1 (P1) plans to give exactly that list to the owner seat.
- **Generic?** Yes. No industry word in `contract-draft.ts`, `staff-contract-fields.ts` or the `date-time-field.ts` line.

## Blocking

### B1. The document prints, and shows the customer, a field the author did not choose
`packages/customization/src/contract-draft.ts:158-166`, `:385-386`.
The "issued number" is silently the record's FIRST text or whole-number field. It is printed in bold at the top of the PDF (`document-pdf-worker.ts:142`), and `templateFieldIds` (`document-template-schema.ts:153`) adds it to what the link discloses. `contractSentences` tells the author "It prints: ..." with only the chosen fields.
Scenario, reachable from BOOKED-STAGES-1's form, where the printed fields are an editable list: Name holds "Morgan, slow payer, cash first". The owner removes Name from "Fields to print" and leaves Starts at, Agreed price and Currency. The confirmation lists those three. The customer opens the link and reads the Name line in bold above them. The approver's text does list Name; the author's does not. (A direct caller with a type whose first field is "Internal note" would send that note out.)
Fix: take the issued number from the chosen fields and refuse in one sentence when none is text or a whole number; or make it a named choice, say it in `contractSentences`, and read it back in `contractChoice`.
Test: choose fields without Name; the link's `disclosedFieldIds` must equal the chosen fields, or the sentences must name the extra one. Add a control. Today every successful test includes Name.

### B2. What the customer signs as is fixed, stored for good, and told to nobody
`contract-draft.ts:222-229` passes no `capacityLabel`; the default is at `signature-slot-draft.ts:349`.
Every contract makes the customer sign as "Authorized representative". The signing page shows it (`contact-http.ts:78`) and the permanent receipt stores it, "on behalf of" the customer's own name (0130:433). The older demo form has an editable "Signs as" box (`customize-screen.ts:2421`); the new form drops it. It is not in `contractSentences` and not in the record's list of fixed choices.
Scenario: a private person signs their own agreement, and the permanent receipt says they signed as an authorized representative. Neither the owner nor the approver ever read those words.
Fix, this packet: put it in the choice, the form (a visible default is fine), `contractSentences` and the record. `render.ts:1354-1367` also leaves it out of the approver's text; that gap is older, but it is one phrase and should be closed with this or at the join.
Test: the sentences contain the capacity; another capacity drafts and reads back.

## Should fix in the same round (not blocking)
- N1. **An amount with a FIXED currency prints as a bare number.** `contract-draft.ts:128-145` checks only `kind === 'stored'`. An owner-built amount fixed in USD is also an exact decimal (`record-field.ts:129-141`, `field-definition.ts:115`), so nothing is refused, the paper says "Security deposit: 300" with no currency, and the template and the approver's text say CAD. Not reachable today: BOOKED-STAGES-1 passes stored currencies only. It must be closed before any second caller, and claim 4 and the test name "an amount never prints without its currency" are too wide until then.
- N2. `contractSentences` never says the document leaves the company: no link name, no 8 hours, no company name. "The customer is asked to sign" also reads as automatic, but a person sends each invitation. Its comment says "a reviewer reads" these words; the reviewer reads `render.ts`.
- N3. No test pins the approver's text for a contract. Add one over the whole change set: link, hours, fields, consent words, guard.
- N4. `date-time-field.ts:474` admits a date-time in EVERY customer link's disclosed fields (share an update, decide, sign), not only signing, which the record does not say. Same PDF and per-field permission, so no harm found; only signing is tested, and there is no control.
- N5. A title with no Latin letters gives the slug `field`, and slugs stop at 40 characters (`record-field.ts:13`), so a second such document is refused with "already has a document named X", which is untrue.
- N6. A title or text the PDF font cannot print (Polish, Cyrillic) is accepted and goes live; then every Generate PDF fails, the guarded action can never be done, and no way to remove a rule exists. Refuse it while drafting.
- N7. An empty optional amount stops the PDF with a general error (`formatField` refuses null). By reading, a choice field prints its stored option ID, not its label. Both are older template behaviour.
- N8. The PostgreSQL test gives itself view, download and disclose permissions by SQL. On an installed company nobody holds them until P1. The record should list that; its "By clicking" step cannot be finished without it.
- N9. Record claim 6 ("same bytes"): the template parity row overwrites the assistant's `templateId` and `revisionId` before comparing, so it is the same apart from those two IDs.

## Controls
All four remove the protection they name and their `original` text occurs once.
- `contract-any-consent-words` tests `matchesContract`, which no runtime code calls. BOOKED-STAGES-1 (44a30abdc) admits a saved change through its own `matchesBookedRecord` rebuild, so it needs the same control on that gate.
- `contract-bare-amount` proves the stored case only (N1).
- `contract-without-guard` also counts a TypeError ("undefined") and the bare word "null" as kills; its guard test is the real one.
- Nothing covers what is disclosed (B1) or the date-time admission (N4).

## Depends on SIGNED-MOVE-1
- It cannot land without it: `guardMove` with `signed`, that member inside a change set, reader rung 144 and migration 0227 all come from there. That packet is still PARTIAL, at the merged tip ac26059ea and at its newer tip 5749ead77.
- True only if that packet holds: "refused until signed", "a voided signature does not count", "fields can be edited only in the first stage". Its lock keeps an edit rule a type already has, so the last sentence can be wrong on an existing type; it is right for P2's new types.

## Join notes
- The red `expected-red-live-target` test named in the record is fixed on SIGNED-MOVE-1 by 5749ead77 (one control is in SIGN-SLOT-CUSTOMIZE-S3, not S2 as the record says). That commit is not merged here, and it names 0223, so it must be re-pointed to 0227 at the join.
- 0223 became 0227 by hand here: file bytes unchanged, its controls re-pointed, no code still names 0223. The schema snapshot was not re-run.
- Shared lists will clash: `package.json`, the `ci.yml` shard order, `reachability-producers.ts`, `repository-hygiene.test.ts`, `CLASSIFIED = 1563`.

## Not verified
- Nothing was run; all test and control counts are the lane's. B1 and N1 are read from the template engine, not seen on a PDF.
- SIGNED-MOVE-1's SQL was read only as far as this packet leans on it. No browser has driven the form or the signing page here.
