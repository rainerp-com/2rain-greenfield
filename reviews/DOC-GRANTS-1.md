Verdict: REVISE
4c03a51356f7446ebdbe848ba1e15864c9e46502

## What the owner would be agreeing to
"The one person in the owner seat, and nobody else, gets these rights by themselves, in every company of the business: open, download, add and create documents on every kind of record they can already read; void a customer's signature (with a written reason and a passkey); and, once an approved design contains a customer link, enroll that customer and send them the link, whether it is to read, decide, upload files or sign, showing the company name and exactly the fields that design prints. Nobody presses 'give this right': approving such a design gives it at go-live. If you are the only person who can approve, you alone can design it, approve it and send it, with no second look. No screen lets you hand these rights to a colleague, and none takes them away. Only the hosting company can remove one, by hand in the database, and it then stays off. Removing a right also stops links already sent, but not a PDF the customer already saved, and it does not undo a signature. Retiring a link stops the link, but the rights it brought stay with you."

The mechanism is right: the rights match the design and no way was found for anyone else to gain one. REVISE is for two wording defects: the approver is not told of the grant (B1), and the record tells the owner two untrue things about undoing it (B2). Both fixes are small and touch no SQL behaviour.

## Every right it adds (`0223:15-36`), against the design (P1)
| Right | On | When | In the design |
|---|---|---|---|
| `northstar.documents:permission.view`, `.download`, `.upload`, `.void-signature` | `resource.attachments` | always | yes |
| `<app>:permission.document_attach_<type>` | each active record type, 40 today (counted in `app.authored.json`; the record's list is right) | always, new types at their go-live | yes |
| `northstar.contacts:permission.issue`, `.enroll` | `resource.links` | from the first go-live with a customer link | yes |
| `northstar.app:permission.customer_disclose_legal_entity_name` | the company name | same | yes |
| `<app>:permission.customer_disclose_<field>` | each field in a link's `disclosedFieldIds` | same | yes |

Nothing extra, nothing missing. No table grant, EXECUTE grant or role. Statement-issue and template rights are not given, and the SQL still refuses to issue a statement without its own right (0124:155-170, 198). Two things the short names hide:
- `issue` covers all four link kinds (view, decide, submit files, sign: 0130:241), not only contracts.
- `view` and `download` also satisfy the document part of the check on stored customer statements (0124:163-170); the source-data checks still apply.

## Can anyone else gain one? No way found
- **Admin's "all"**: it is built from the design's own `permissions` (`staff_selected_grants`, 0216). These IDs are not in that list. Tested with the published Admin grants, held and refused.
- **A copied or owner-made role**: its key is always `staff-business:<key>:<version>` (0118), so it never equals `staff-owner`; its grants are sealed at first use.
- **A second owner**: bootstrap runs once per company and invitations give only `staff-member` (0045). No path was found that seats another owner.
- **Demo roles**: they hold document rights already through the demo runtime. This packet does not touch them.
- **AI and automation**: separate accounts without the seat. An AI employee may not write grants (0156). No assistant tool that sends a link was found.
- **Another tenant**: the predicate is unchanged from 0192 and its control is re-pointed with the same mutation.
- **Upgrade of a running company**: only its owner seat gains, at the next go-live, whatever that go-live was about. No backfill. The record says this.

## Can it be taken back?
- By hand in the database only. The row then stays off at later go-lives (primary key plus `ON CONFLICT DO NOTHING`; tested, control genuine). No screen turns it back on either.
- **Links already sent**: every open and every read asks again for the SENDER's rights (`contact_live_grant` -> `contact_recipient`, `contact_version_allowed`, 0116 and 0130). Without `issue`, `view`, `download` or any printed field's disclose right, the next open is refused, also in a session already open, and a pending signature cannot be given.
- The link is refused, not withdrawn: if the right comes back before the link expires, the link works again. Without `issue` the owner can no longer withdraw it.
- Taking `enroll` stops open enrollment links; enrolled customers stay enrolled. Taking `void-signature` or `upload` changes nothing already sent. Given signatures stand.
- `customer-link-views` tests this for one disclosed field on a demo role; no test does it for the owner seat.

## Together with CONTRACT-DRAFT-1
- A link must list exactly the fields its template reads (`compiler/src/documents.ts:100`), and this packet gives the owner a disclose right for exactly that list. So for the owner the disclose right is no longer a second check: **whatever the design prints, the owner may show, from go-live.** The remaining checks are the words the author and approver read, and the rule that `confidential` and `restricted` fields cannot be printed (`document-templates.ts:199`).
- CONTRACT-DRAFT-1's B1 (the first text field was printed unasked) was therefore harmless on an installed company until now, because nobody could send it. With both packets it would have reached the customer. Do not put this packet live with CONTRACT-DRAFT-1 at 93d886456. Its newer tip 772d270ae says it fixes that; I have not reviewed it.
- Its claim 5, "the customer still reads nothing until each printed field's own disclose permission is granted", is true but misleading once joined: the grant is automatic. It should say so.

## Blocking

### B1. Approving a design with an outside link gives a right, and the approver is not told
`packages/customization/src/render.ts:1009-1030` (and `:989-1005` for file requests). The text names the link, document, hours, company name and fields, then says "**Staff** can issue the published ...". It never says that go-live gives the owner the right to do it. "Staff" is also wrong on an installed company: only the owner can.
Scenario: a colleague named as reviewer approves "Contract to sign". They read that staff can send it and expect somebody will still have to give that right. At go-live the owner holds enroll, issue and the disclose rights, for good. The colleague approved a permission change that the page did not mention. Elsewhere this same file names a new right and who gets it ("New permission: ... Roles with every permission receive it", `:432`, `:476`, `:496`; "Access change: ...", `:3575-3594`).
Fix: one sentence per added or changed link, for example "Access change: when this goes live, the owner may enroll this customer, send this link and show these fields. No other role receives this, and the owner keeps the right if the link is retired." Leave the fields out for a file request. Replace "Staff can" with "A person with the right can".
Test: the rendered text of a design with a view, a sign and a file-request link contains the sentence, and a design without a link does not. Add a control that drops it.

### B2. The words the owner is asked to confirm are not true about undoing it
`docs/execution/packets/DOC-GRANTS-1.md`, "Owner may change".
1. Items 3 and 4 say "**Only while** the live design has a customer link". The seat is add-only, so `issue`, `enroll` and every disclose right stay after the last link is retired. "Not verified" admits this for disclosure only, not for issue and enroll. (Without a link they do nothing, so this is a false statement, not an open door.)
2. "Reverting that commit takes the whole change out" is true of the code only. The commit has no step that removes rows, so a company that already received the rights keeps them. After the join renumbers 0223 the revert will not apply cleanly either.
Scenario: the owner agrees because it is described as temporary and reversible. After a trial they retire the link and the commit is reverted; the rights are still there.
Fix: write "from the first go-live with a customer link, and kept afterwards"; say that undoing it needs a new migration that revokes these rows; say no screen removes or restores one right. The paragraph at the top of this review can be used as it stands.

## Non-blocking
- N1. `customerLinks: []` can remain after a template is retired (`apply/document.ts:67`). `releasePolicyBindings` tests only that the list exists, so it still names the contact rights and the company name; the SQL does not. No harm, but claim 3 ("equal") is not exact there.
- N2. Taking away `issue` leaves sent links shown by nobody and withdrawn by nobody until they expire. Say in `staff-signin.md`: withdraw the links first, then take the right.
- N3. No test voids a signature as the owner, or takes a right from the seat and opens a sent link. One assertion in the new test would cover the second.
- N4. The design's P10 (rights for a colleague) matters more now: until it exists, only the owner can open any document, so staff cannot see the files on their own records.

## Migration, older tests and controls
- `staff_owner_seat_sync` was compared with 0192 line by line: the only change is the added `|| staff_owner_document_grants(app.definition)`. SECURITY DEFINER, search_path, tenant, role and revoked filters are kept. The helper is not SECURITY DEFINER and is revoked from PUBLIC. The trigger fires only on a verified go-live, so a draft or a refused design gives nothing.
- No older permission test is weakened. `staff-owner-seat-journey` still compares the whole seat exactly; it expects the new rights from the TypeScript list and also asserts there is no customer link. The seat-boundary tests are untouched. The other test and CI edits are a count and a shard's position.
- All four new controls remove the protection they name, and each `original` occurs once.

## Join notes
- 0223 clashes: BATCH-252 uses 0223-0226 and BATCH-253 uses 0227-0228; SIGNED-MOVE-1 also wants 0227. Renumber the file and re-point five controls (four here, `owner-seat-tenant-predicate` in OWNER-SEAT-1).
- `CLASSIFIED` is 1545 here and 1563 on BATCH-253: add 4 to the joined number. The snapshot must be captured again.
- Neither batch replaces `staff_owner_seat_sync`, so nothing is lost at the join today; check again if a later packet does.

## Not verified
- Nothing was run; all counts are the lane's. The 45 or so PostgreSQL files that install an owner were not run by the lane either.
- That no hosting tool can change one grant rests on a search of `apps`, `packages`, `scripts` and the migrations.
- No browser has shown the documents section or the Sign page to a seated owner.
