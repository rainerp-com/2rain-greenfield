Verdict: ACCEPT
cc2ab43ba29801090c7c75d216098c193dca8013

Round 2. Round 1 read 4c03a5135 and asked for B1 and B2. Both are closed at the cause. No new blocking defect. The packet stays HELD until the owner's own yes; this verdict does not lift that, nor the rule about CONTRACT-DRAFT-1 (its published review still says REVISE).

## What the owner would be agreeing to (record, line 9; identical to round 1's text)
"The one person in the owner seat, and nobody else, gets these rights by themselves, in every company of the business: open, download, add and create documents on every kind of record they can already read; void a customer's signature (with a written reason and a passkey); and, once an approved design contains a customer link, enroll that customer and send them the link, whether it is to read, decide, upload files or sign, showing the company name and exactly the fields that design prints. Nobody presses 'give this right': approving such a design gives it at go-live. If you are the only person who can approve, you alone can design it, approve it and send it, with no second look. No screen lets you hand these rights to a colleague, and none takes them away. Only the hosting company can remove one, by hand in the database, and it then stays off. Removing a right also stops links already sent, but not a PDF the customer already saved, and it does not undo a signature. Retiring a link stops the link, but the rights it brought stay with you."

## The rights list is exactly what round 1 read
- `db/migrations/0231_owner_document_grants.sql` is the same file, byte for byte, as 0223 at 4c03a5135 (same git object 946e06e4e). The number is 0231, not the reserved 0240: the loader refuses a gap after 0230. The record says so.
- Compared again with 0192 line by line: the only change to `staff_owner_seat_sync` is the added `|| staff_owner_document_grants(app.definition)`. SECURITY DEFINER, search_path, tenant and environment filter, `role_key='staff-owner'`, not revoked, add-only: all kept. The helper is revoked from PUBLIC.
- Migrations 0223 to 0230 of the batch replace none of `staff_owner_seat_sync`, `staff_selected_grants`, `staff_verified_app`, and add no text naming the owner seat. `releasePolicyBindings` and the document bindings, which the test compares the list with, did not change either.
- Schema snapshot against the merged base: one new function, its owner-only EXECUTE entry, and the changed sync body. No new table grant, role or seat.
- Merges: two conflicts, both by meaning (shard list, `CLASSIFIED` 1571 + 4 = 1575). No guard, test or control of either side was dropped.

## B1 closed
- One text feeds every place: `renderReleaseDiff` -> `releaseDiffBinding` gives the draft page, the review page for a second person, the stored `reviewed_diff` shown on the staff decision page, and the approval digest. The stored copy is compared with a new rendering at approval. The assistant and the command line show the same text. No place cuts it short.
- `render.ts:1030` and `:1053`: exactly one sentence for each added or changed link; none for an unchanged link or a design without one. The pages that also show a change set step by step repeat it once in the step that adds the link, as they repeat every other line.
- True on an installed company: the owner seat gets it at go-live; enroll, send, the company name and the link's own `disclosedFieldIds` match the SQL; a file request names only the company name, which is all the SQL gives; no staff role gets it; it stays after the link is retired.
- "Staff can" is gone from both link sentences.
- The test covers a sign, a view and a file-request link, an unchanged link and no link. The two new controls each remove one of the two calls, occur once in the source, and make that test fail with the declared message.

## B2 closed
- Items 3 and 4 now say "from the first go-live ... and kept after the link is retired"; no "only while" is left.
- "Undoing it" says a company that already received the rights keeps them after a revert and that a new migration must revoke them. The owner's statement stands at the top.

## Non-blocking
- N1 (please fix the sentence before the owner is asked). "Reverting the code ... stops new grants only" is true only for a database that never ran 0231. Where it ran, the migration runner refuses to continue without the file (`migrations.ts`, "database records migration ..., but no checked-in file exists"), and the installed function stays and would still add rights at a later go-live. So the undoing migration must do two things: put back the 0192 text of `staff_owner_seat_sync`, and revoke the rows. Revoking the rows alone leaves new record types and newly printed fields being granted. This does not change the main message (rights are not taken back by a revert), so it does not block.
- N2. Fields are named by label only, so a document that prints "Name" of the record and "Name" of a line reads "Name, Name". The line above it ("The PDF shows ...") already did this. Adding the record type's name would make "exactly these fields" exact.
- N3. A rollback uses the same text under "Roll back this change:", so it also says the owner "gets the right". Rolling back takes no right away; the text does not say that.
- N4. In the local demo there is no owner seat, and the demo's full role does receive these rights, so "No other role gets this right" is not true there. An installed company is not affected.
- N5. Approving a new record type gives the owner the right to add documents to it; the approval text does not say so. The owner's statement covers it ("every kind of record").
- N6. Round 1's N2 and N3 are listed in the record as not built. `staff-signin.md` now says to withdraw sent links before taking the issue right away.

## Join notes
- 0231 clashes with APPROVAL-FORM-2 (0231, 0232): renumber, then re-point five controls (four here, `owner-seat-tenant-predicate` in OWNER-SEAT-1), and capture the snapshot again. Two text places in the record name 0231.
- `CLASSIFIED`: add 4 to the joined number. `render.ts` is also changed by APPROVAL-FORM-2, MENU-VISIBILITY-1, CONTRACT-DRAFT-1 and SIGNED-MOVE-1. CONTRACT-DRAFT-1 still holds the old "Staff can" lines: keep this packet's.
- No other packet branch replaces `staff_owner_seat_sync` today; check again at the join.

## Not verified
- Nothing was run. Test counts and red runs are the lane's.
- After the merge the lane did not run again: seat-boundaries, engine-grants, by-name, published-assignment and staff-signin. Full CI must cover them.
- No browser has shown the sentence, the documents section or the Sign page to a seated owner.
