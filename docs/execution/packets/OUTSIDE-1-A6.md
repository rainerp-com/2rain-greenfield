# OUTSIDE-1-A6 — The button that makes a record takes the files along

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-A6` from `packet/OUTSIDE-1-A5` 9fd1701639 (accepted). Row A6 of `OUTSIDE-1-SITE.md`, sections 11 (point 2) and 16. **Critical**: files, rights, a migration.

## FOR THE OWNER
- **No new login, role, right, table or setting, and no way outward.** A person needs what they need today: to open a file, and to add one to the new record.
- **One new function,** `carry_record_files`: it links the files to the record that the same press makes, all or none. Only the server's own login may call it, as with adding a file.
- **One new column,** `carried_from` of `document_versions`: which file this one was linked from; with it an index, so one file is on one record once.
- **Three changed functions.** `press_touched` ("undo this press"): files that came with the press do not stop it. `staff_member_closed_part` and `staff_part_waits`: both close one thing more.
- **What stays closed:** taking files along waits in the real sign-in under a word of its own, `files`, alone and inside a set, in the program and in the database. No company, seed or demo gets it.
- **What a company can do once it is open:** say for a button which files go: from which place for files, or from one kind in it, of the record or of its lines, and into which place of what is made. One order from a request, with its photos and papers.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The button "makes a record from this one" (`documentGenerations`, `create`), widened. No new block, page or change kind. It reads the places for files of any types; the tests stand on made-up ones (zibbet, quillon, gaffle).

## How it is
- **Said by a change of its own** on a button that is there (`kind: files`), as "what the answers become" is, so an older button can have it too. The form "Files that go along", the assistant (`buttonFiles`) and the member come to the same. The approver reads each place, what the link means, who can then open it, and what a press does when a file cannot go.
- **A link of its own, no copy.** In `document_versions` a link and a version are one row, and signatures, customer links and emails find their record by the version. So the new record gets a row of its own (own link, own version number) that names the same checked bytes in `document_blobs`. No byte is written.
- **What then happens to each side.** Taken off, or put back, on one: the other stays as it is. What holds a file (a signature, an invoice, a customer's link) holds it on its own record only. How long it is kept is said by the place it stands in. An action that needs a file finds it.
- **What does not go, and is said by number and reason, never by name:** a file the presser may not open; one that was taken off; one that is not checked yet; one that did not pass; one they may not add to the new record.
- **Stop is the start value.** "Go on" makes the record and says how many stayed behind. No room in the new place, or in the store, always stops: it is refused by hand as well.
- **All in one deed:** linked in the transaction that makes the record, after its lines, under the lock of files. The function takes only a record made in that very transaction and company.
- **One for each line or linked record:** each gets the files of its own; with linked ones also those that the linked record's own button takes.

## Reused
The question "may open" and "may add" (`document_fields`), "fits here" (`document_file_policy`), "is it off" (`document_link_off`), the count of the store, the press of A5 with its lock and once-store. A5 touched only where a new line now gets its number before it is made, and where a copied line names the line it came from.

## Decided here
- **A file that was taken off stops the press too,** as the order says. With "stop", a record that ever had one taken off cannot be pressed until it is put back or the button goes on. **For the orchestrator:** say if such a file should only be told and never stop; it is one line in 0421.
- A file that was sent and refused by the check counts for the 24 hours it is kept.
- Files waiting on somebody's unsaved form are not on the record yet, and are not counted.
- A press sent again after its answer was lost says that it was made before, and to look at the new record; what stayed behind is not kept.
- **The number is 0421, not 0440:** the loader refuses a gap.
- The two staff functions are changed in place, so that the join does not lose what others put in; it stops loudly if the text is another. `lastFunctionText` in the tests now reads such changes.

## Checked
CHECKED_HERE

## Limits
- Papers made here (PDFs) do not go. A file of a line whose list does not go stays with it.
- For erasing (piece E): bytes may now stand behind two links; they go only with the last one.
- **For the join:** the migration after A5's; reader number 310; pins, schema picture and shared lists made again.
