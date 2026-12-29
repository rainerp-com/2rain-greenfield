Verdict: REVISE
19913401e93d6063041e8979d97b3b10a4a3f8b3

One security read of `git diff 9ac35638e0..19913401e9`, with git reads only. No run by this reader: sizes marked "reckoned" come from the record's one measurement and the text of the SQL.
**No hole was found: nothing goes out that should not.** What blocks is the load on a real shop, and the sentence "within a minute". Nothing opens at the merge, so nobody is harmed today; it must be cured before the word `outsideDoor` is stored for anybody, and it is cheapest now, while `0397` is on no installation.

## Blocking
**1. Each look of the worker works out everything again, for all companies, and its cost has no bound** (`0397_outside_pictures.sql:222-262`, `:264-272`, `staff-sweeps.ts:79`).
- `outside_picture_due` walks every picture of every open door each 5 seconds, also when nothing changed. `outside_picture_keep` walks all of it again to keep ONE copy.
- The delete (`:256-257`) grows faster than that. Because of `w.r IS NULL OR ...`, PostgreSQL can match the two lists by company alone, so inside one company each copy is held against each wanted picture, half of them on average.
- While copies are missing, the loop goes on without any pause.
- Measured: 0.33 s for 5,000 records, half of them shown. Reckoned, a distributor with 20,000 items and 10,000 shown: 1.3 s for the walk and some seconds for the delete, so a good part of one processor for ever, and about half a day without pause for the first copies. With 50,000 shown: over a minute for each look, no rest, and a first run of more than a week.
- During a look the record tables are held for reading. A change of design that must alter such a table waits at most 5 seconds for it, then tries again a few times and gives up (`module-storage-materializer.ts:72`); staff who come after it wait too.
- "Gone within a minute" is then untrue (record, line 32; `staff-sweeps.ts:58-60`). It is also untrue when one door fails: one error ends the whole look, for every tenant.
- **Smallest cure, all inside `0397` and the loop:**
  a. `keep` asks for that one door's company, record and field only.
  b. Two deletes in place of the OR: one by company, one by equal keys, so both are found by key.
  c. A look takes one door, or a fixed number of records (say 500), and goes on from there at the next; one door's error is set aside and the others go on.
  d. After a look the loop rests at least ten times as long as the look took, also while copies are missing.
  e. One measurement with 100,000 records, 50,000 shown, and three doors: the time of one look has a fixed ceiling. Then say to the owner what is true: a copy is out of reach **at once**, and its row is taken away later, with the time measured.

## Small (none blocks)
1. The owner's sentence "originals of pictures that a page shows, and of no other" leaves out one case the record names lower down: pages an owner wrote down for signing in the last hour. Add "or would show, for an hour after an owner prepared it".
2. The check of 24 bytes proves how a copy begins, not what follows; the comment at `:12-13` says more than that. What keeps notes out is the program, and it does. Say so there.
3. The process that opens the file has no network code, but nothing forbids it the network or the files of its user. It is the same as for PDF today. Fine for this piece; a limit by the system would be better before strangers can send files.
4. The owner should also read that opening a page with a picture rests on the right to see and open files: who loses it closes the page.

## Answers in order
1. **`outside_which` and `outside_read`:** the same condition, word for word in effect: tenant, environment, company, not archived, yes, stage. Each part changed alone turns a test red: company (a control), archived, yes and stage by the number of copies left; the tenant is also held by the reader's policy. If the two ever part, a visitor still sees nothing more, for `outside_picture` asks `outside_read` itself; the worker would make a copy too many. Two texts are acceptable. A field taken off, a page closed and a company archived are decided by door and plan before either is asked.
2. **Without a tenant:** tenant, environment and company are taken from the door's row for each door and stand in every lookup, also of the file's bytes. An error ends the whole statement and leaves no setting behind. So nothing of one reaches another; only the failure does (Blocking 1).
3. **The preview:** no. The person must be of that company, the file must be of that company or of a kind all share, and `read_document_version` is asked for the very file, with the person's own rights. For a shared record they learn at most whether their own company's page has a copy.
4. **The hostile file:** size, points and unpacked bytes are refused before unpacking; PNG checksums are asked; a JPEG that states two sizes is refused. Limits: 1.5 GB of addresses, 20 s of work, 40 s of waiting, no settings, no login. The copy is built from width, height and points alone, so place, device, comment, profile and inner preview stay behind; a control proves it. What is **in** the picture (a number plate, a face, a street sign) does go out; no program can know that.
5. **The worker's right:** true in SQL. The login has no right on the tables; the function picks the picture itself and takes no argument. See Small 1 for the exact words.
6. **100,000 records:** Blocking 1.
7. **Taken off the page:** no longer given from that commit on, also when the worker stands still, for each question compares the picture that stands there now. Until the worker comes back only the row stays, which no login may read. A kept address is asked anew each time. The preview answers with `private, no-store`. No address exists for visitors yet; the five minutes in a browser belong to slice 6.
8. **`noTotals`:** no permission rests on a total. A total a person may not see was only left out before, and never refused the record. Record, company, revision and right are still asked. Papers and downloads still work totals out as before.
9. **The owner's table:** true but for "within a minute" (which stands further down) and Small 1; complete with Small 4.

Rule zero is kept: any kind of record with a files field for one picture. The count of controls is right (2,712 = 2,666 + 46), and each original stands once in its file.

## Not read
The snapshot line by line, `jpeg-js` itself, the changed browser test, the CI lists. The joined tree: number and order of the migrations are as in the visitor's read; `outside_pictures` is a new table, so after DOOR-1 this migration too must end with `program_guard_tables()`.
