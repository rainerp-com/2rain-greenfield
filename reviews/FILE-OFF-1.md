Verdict: ACCEPT
8f46c02453e22d85eda53cefcd194356c2da31d8

FILE-OFF-1, full review by reading only (git show, diff, grep). Base 13bc904ac. No test was run here. No blocking point.

## What was traced
- **Who may.** `turn_document_link` (0353) asks `document_fields(scope,entity,'upload')` under the live release and the locked rights, and then: this person added the file, or `document_files_owner`. The last asks view, download, upload, the attach right of the type and `void-signature`, all for this company. `void-signature` is given to the owner's seat only (0233, 0324); `roleChoiceGrants` never gives it, and it stands in no design, so "all rights" of a role does not bring it either. A person whose right to add ended is refused, for their own file too.
- **Every door to a file.** All SQL that names `document_versions` was gone through; the TypeScript side reads files only through functions. List, limits (staff and customer), the photo a stage needs and the image of an approval leave out a file that is off. `read_document_version` still opens it, under the same check as before, so nobody reads more than yesterday. The customer's page shows papers made here and the receipt of what was sent, never the files of the record. The five functions stated again were compared line by line with their last text: each gains the one condition and nothing else changed.
- **What holds.** Links, signatures and emails can only be made with a paper made here (`contact_version_allowed` 0349, `signature` 0138, `document_email_apply` 0284), and such a paper is always held; the tables are asked as well. An invoice cannot be issued without a row in `open_item_issued_numbers`: the series is obligatory in the design and the posting refuses without the row. If the revision of the issue is not known, every file is held.
- **The same moment.** The press holds the record `FOR SHARE` until it commits, an issue or a move holds it `FOR UPDATE`. What holds a file is asked in a new statement after the wait, so it sees the issue that went first. A move reads the photo after it has locked the record, in a statement of its own. Two presses are put in order by the documents lock and the number of changes seen. The order of the locks is that of a publication.
- **Two companies.** The file must stand on this record in this company; a stranger gets the words of a record that does not exist. Who is named follows `record_change_people` (0298).
- **Closed** until `takeOffFiles` is opened, asked by the door, the list and the page. It is not part of a design, so an older server or an older release has nothing to refuse.

## Tests owed (none blocks)
- The 19 older controls named in the record, run once at the join, after the numbers are final.
- One test in which the issue of an invoice waits for a press, and one the other way round. The lock is proved today with a bare `FOR UPDATE`, not with an issue.

## Join notes
- **280, ROLE-PDF-1: the one place where text can be lost without a conflict.** Both state `document_publish_stage` again from 0136. The last text needs both: `AND NOT platform.document_link_off(...)` in the count of the place, and ROLE-PDF-1's `document_paper_fields` and `document_paper_allowed`. If only one text stays, either a freed place stays full or a role with the tick cannot make a paper; both refuse, nothing leaks. `test/postgres/file-off.test.ts` ("a full field has room again") and `role-papers.test.ts` must both be green on the joined tree. The controls of DOCS-1 and FILES-STAGING-1 that both lanes moved must point at the last text. `list_document_papers` and `read_document_paper` need no change: a paper made here is never off.
- **280, READ-LINK-90-1:** no function in common. The hold asks `contact_grants` whatever the days or the state of the link, so a file behind a link of 90 days stays held, also after the link has ended.
- **280, ONE-SHOP-ROLE-1:** no function in common; `staff-open-kinds.ts`, `staff-review-kinds.ts`, `component-registry.ts`, `surface-runtime.ts` and the pinned count of controls meet textually.
- **278:** 0353 to 0355 are taken there, so this migration moves; its number also stands in the controls, in `staff-review-kinds.ts` and in the record. LINK-SET-LATER-S3 states `contact_upload_allowed`, `contact_version_allowed` and `contact_publications` again, this piece none of them. `contact_upload_publish` must be the text of this piece; it asks 278's rule through `contact_live_grant`.
- **279, RENT-STOPS-1:** no function in common. Its branch stands on an older base, so take the union in `tenant-completeness.manifest.json`, `merge-points-at.test.ts` and the count of controls, and write the schema snapshot again.

## Filed
- The record still says `@@GATES@@`; the gates belong there before the join.
- A supplier's bill that is held also reads "invoice ... was issued with it".
- An open bill carried in from an old system has no number of its own here, so it does not hold its files; nothing was issued here with them.
- "Take off" also stands beside a file that is held; the reason is typed before the refusal is read.
- If the list of what was taken off cannot be read, the page says nothing and shows no buttons.
- A customer's place in a link stays used after the owner took their file off; for another file a new link is sent. The record says so.
