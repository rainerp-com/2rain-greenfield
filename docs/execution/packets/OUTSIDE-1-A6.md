# OUTSIDE-1-A6 — The button that makes a record takes the files along

Status: BUILT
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
- **What does not go, and is said by number and reason, never by name:** a file the presser may not open; one that was taken off; one that is not checked yet; one that did not pass; one they may not add to the new record. Whoever may not open files there is told only that.
- **Stop is the start value**, and one that was taken off or did not pass never stops: nobody can put it right, so it is told and the record is made. What stops is a file the presser may not open or may not add, one that the new place does not take, or one not checked yet. The refusal counts only those. "Go on" makes the record and says how many stayed behind. No room in the new place, or in the store, always stops: it is refused by hand as well.
- **All in one deed:** linked in the transaction that makes the record, after its lines, under the lock of files. The function takes only a record made in that very transaction and company.
- **One for each line or linked record:** each gets the files of its own; with linked ones also those that the linked record's own button takes.

## Reused
The question "may open" and "may add" (`document_fields`), "fits here" (`document_file_policy`), "is it off" (`document_link_off`), the count of the store, the press of A5 with its lock and once-store. A5 touched only where a new line now gets its number before it is made, and where a copied line names the line it came from.

## Decided here
- **Ruled after the first read:** a file taken off, or refused by the check, is told by number and never stops, also for somebody who may not open it.
- Of files that were sent and are not on the record only two kinds count, for the 24 hours they are kept: not checked yet, and refused. One that passed and was never put there is no file of the record. A first try counts no more once the same bytes stand in that place, or were put there after it was sent. The refusal says that a file not checked yet was sent within the last day and that it passes by itself.
- Files waiting on somebody's unsaved form are not on the record yet, and are not counted.
- A press sent again after its answer was lost says that it was made before, and to look at the new record; what stayed behind is not kept.
- **The number is 0421, not 0440:** the loader refuses a gap.
- The two staff functions are changed in place, so that the join does not lose what others put in; it stops loudly if the text is another. `lastFunctionText` in the tests now reads such changes.

## Checked
- **PostgreSQL, on made-up types.** `button-files` (17 cases): each file to its own place, no byte twice, each side on its own, what does not go, no room in the place and in the store, three presses at once, the same press again, rights, an error between two files, 99 lines with a file each, a second company, an upload that is over, and the function called for a record that stands or with a source or target of another company. `button-files-on` (3): one press for each linked record, an action that presses the button, a press taken back, and not when a file was added since. `button-files-clicks` (2) in a real browser.
- **30 neighbours green,** among them grants, migrations, trust-substrate, document-attachments, -form-staging and -templates, file-off, customer-link-uploads, contract-signatures, outside-pictures, start-undo (4), docgen-raise, staff-open-kinds, closed-parts-in-sets, and all of A5.
- **216 unit files** that draft, show, replay or bind buttons: four red at first, cured or for want of an old commit in the sandbox, and green since. Before that two more in `staff-review-kinds`, cured.
- **Controls:** all ten of this packet, and `a5-half-of-the-lines-stay` (its line changed), run red and restored.
- Both type projects, the declaration build, lint of changed files, prettier, boundaries, document names, language coverage, shipped release, `regen-shared --check`, `check-expected-red.sh`; the schema picture differs only by what stands above.
- **Architecture:** 542 green, six red for the sandbox alone, the same as A5's (a real Docker, or a user who is not root).
- **How long a press takes:** 99 lines without a file 677 to 701 ms, with one file on each line 723 to 766 ms. A button without files asks the database nothing more than before; A5's 100 lines took 472 ms here, 337 to 426 in its own record, on another day.
- Not checked: no live model wrote a draft; a button that makes one record for each line was not pressed with files, only read. The whole suites are the full run's.

- **After the first read (claude/review-OUTSIDE-1-A6-code-1), both musts and shoulds 1 to 5 cured.** Run on the cured lines: the three `button-files` files; ten neighbours (button-lists, -edges, start-undo, file-off, document-attachments, -form-staging, docgen-raise, application-grants, migrations, trust-substrate); 31 unit files (977 tests); all 14 controls of this packet, four of them new, red and restored; both type projects, eslint, prettier, declarations, `check-expected-red.sh`, and preflight's steps but the lock's. 99 lines: 401 ms without files, 452 ms with one each.
- **Architecture after the cure:** all files run; red are the four that want a real Docker and one in `test-lock-observability` that wants a user who is not root, red before too. That file then hung here after 14 of its tests, so its last ones did not run; nothing of this packet touches the lock.

## Limits
- Papers made here (PDFs) do not go. A file of a line whose list does not go stays with it.
- **For erasing (piece E, for E2's order):** bytes may now stand behind two links and go only with the last one. A file that went along has a `version_id` of its own, so whoever erases, or holds, must follow `carried_from`, both ways and over several steps: by the version alone the second link is missed.
- If a page for people outside shows the place on the new record, it shows a file that went along too; the approver reads it.
- **For the join:** the migration after A5's; reader number 310; pins, schema picture and shared lists made again.
