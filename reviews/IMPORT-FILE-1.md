Verdict: ACCEPT
d98981456ce96771e15cdc1b92bd8f9c774134fd

Read of the cures of IMPORT-FILE-1: only the difference since eb4211579, by reading (`git show`, `diff`, `grep`); nothing was run. **Both points are cured. No new defect.** The lane reports its six PostgreSQL files green and 11 controls red and restored; not checked here. Hosted CI has not run.

## P1, what somebody changed since: cured
- The filter on `changed` is gone (db/migrations/0353_file_imports.sql, `file_import_worked_on`). A changed record stays and is named "It was changed after the import."; another reason, such as time or a bill, is said first. A change of the customer's role counts too.
- It is asked inside each part of 20, after the locks: first the revisions, then the question, then the archive with that revision. A change between question and archive meets another revision and gets the same words. After the archives it is asked again for everything but changes; then the part rolls back and starts once more.
- By hand: two customers, Maple Farm put on hold with a limit of 500. One archived, one stays, and hold and 500 are read back from the table. Thirty pumps, the first part held by a lock, W-30 changed meanwhile: 29 archived, W-30 stays (row 31, headings being row 1). The control `import-return-hold` turns both red (2 and 30 archived).

## P2, an amount the design fills in: cured
- The rule, to be clear: such an amount is TOLD and stops nothing. The file said nothing there, so nothing of it is overwritten. A cell that holds an amount is compared row by row with its record, value and currency; one difference stops the save, and the page says why. Two that make up for each other no longer pass.
- By hand: 10.00 + 20.00 = 30.00 against 30.00, and "1 record has no Price in the file and starts at 80.00 CAD."; stored are 10, 20 and 80. What was filled in is part of what Confirm is bound to, so another start value between check and Confirm saves nothing.
- The currency is still asked for every column of money, also when all its cells are empty.

## Also in the difference
- Check and Confirm of a file have 15 seconds instead of 5; the import job keeps 5, one statement still 1 second. "Take back" keeps 5 for each part.
- Two companies: the question goes through the same check of right and company as before; no new grant.

## Filed (no round)
- Where a type gives its records a number, a large file holds that number series until it is saved, now for up to 15 seconds; others who add such a record by hand then may have to try again. Without a series only another file of the same type waits.
- An amount the design fills in is told only when its column is matched; with the column left out the record starts as on the page and nothing is said.
- No test changes a start value between check and Confirm; read only.

## Join notes added to those below
- 278: a link changed later on an imported record now stays by the same rule; one test on the joined tree.
- STAGE-BILLS-1: the test "a type billed by a stage is not offered" is still owed at the join, as the lane says.
- FILE-OFF-1, BILL-ACCOUNT-1 or any piece that states `press_touched` again: every kind of answer it adds keeps the record here (unknown ones say "Something has happened with it since."). None of them may write a change on a record by itself, or nothing goes back.
- Three controls now name moved text: `import-unchecked-confirm`, `import-return-uses`, `import-return-hold`.

---

# The first read, eb4211579456f864b1bc1b6642ca4af20cf50679, REVISE (kept as it was)

Independent code review of IMPORT-FILE-1, the one full read; no design read was found, so this covers both. By reading only (`git show`, `diff`, `grep`): nothing was run and no case below was reproduced. The code the record names is all there; only its gates are open (`@@GATES@@`). **Two points, both small. The rest holds.**

## Points before "code final"

**P1. "Take this import back" archives in silence what somebody changed since, a credit hold and a credit limit included.** `file_import_worked_on` leaves the answer `changed` out (db/migrations/0353_file_imports.sql:174), and file-import-return.ts:295-311 then archives the record. "Put on credit hold", "Set credit limit" and "Set tax code" are ordinary updates (party/workspace.ts:446-490), so they leave only `changed`. START-UNDO-1, whose list this is, counts `changed` as touched.
*Scenario:* Ann brings 40 customers in on Monday. On Wednesday Ben puts Maple Farm on credit hold, sets a limit of 500.00 and corrects six phone numbers. On Friday Ann presses "Take this import back" and brings the file in again. The page says "40 records archived". The new Maple Farm has no hold and no limit, its orders can be confirmed again, and nobody read that Ben's work went with it.
*Do:* a record changed since stays and is named: "It was changed after the import." Drop the filter on `changed` and give it its words in `HAPPENED`. Correct claim 7 of the record. And ask the question where it decides: today it is read once, before the first part of 20 (file-import-return.ts:268), so time clocked on the 90th record while the first 80 go is missed. Ask it again inside each part, after the locks.
*Tests:* a customer put on hold after the import stays, with the hold and the reason; one nobody touched goes; something written on a record between the press and its part keeps it. One control for the hold (money).

**P2. A blank number that the design fills in stops the whole file, and no reason is said.** An empty field that starts from a linked record is filled by the ordinary create, also for an import (`resolveStartingValues`, module-runtime-interpreter.ts:8055). The totals compare the cells of the file with what the records hold (record-file-import.ts:656-693). A blank cell is in the first sum with nothing, in the second with the filled value; `agrees` is false, `terms` is null and there is no button.
*Scenario:* the price of a pump starts from its supplier's standard price of 80.00. Three rows: 10.00, 20.00 and one left empty. The page says "Ready to add 3 records", shows 30.00 against 110.00 with "differs", and offers nothing to press. The person can only leave the whole price column out or type the price that the design knows.
*Do:* compare only the rows whose cell holds a number, and say beside it what the design filled in: "1 record had no price in the file and starts at 80.00 CAD." A figure of the file that changed on the way still stops Confirm. The filled values stay in the token. One test with these amounts; and wherever a total does differ, one sentence that says why nothing can be saved.

## Checked and right
- **Same checks as the page.** Each row goes through the one released create, in the person's own right, with its rules, uniqueness, starting values and audit. A field hidden from the person's role is refused before anything is compared (semantic-operation-gateway.ts:6966). A create with an approval, or one that opens more, takes no file. Records that must be read first (followers) are refused in words. Credit limit and hold are columns only where the form shows them. No bank details exist on these types; a tax code is an ID and takes no words from a file.
- **Not offered:** lines, stock, books, papers that are issued or signed, everything built in but customers and suppliers, items and places. Asked in Customize and by the compiler, so a later change cannot slip past it.
- **Money.** The person states the currency for each column of money, prices and the credit limit included; heading, cell, currency column and total are compared with it, nothing is converted or preselected. A customer's credit limit needs a currency column in the file.
- **Same file twice, two presses, two people.** The record's id comes from company, type and content of the row; the primary key and one lock per type keep it single. Good rows are one transaction: a break halfway leaves nothing, and a press after it says what stands.
- **Confirm** is bound to person, company, release, rights, file, matching, currencies and every result; anything else rolls back.
- **Taking back** needs the archive right for each type; what any live record of any company names stays, asked before and after the archive; another company's record is not named. Parts of 20 are whole or not at all, and the page says when it was stopped.
- **Hostile file.** 256 KB, 100 rows, 64 columns, 8 KB a cell; CSV only, so nothing unpacks; strict UTF-8; read in a worker without environment or database, 5 seconds, 128 MB, four at once. All text from the file is escaped. The upload is read only from somebody signed in.
- **Logs, model, network:** nothing of the file is logged, no model and no call outside. The file is stored nowhere, only its name and hash.
- **Database:** the tables take no direct access and no change; the two writing functions want a change document of this person in this transaction; the reading ones ask the read right and the company. Seven grants, no right for a person.
- **Two companies** and a person of one company: tested over the page and at the functions.
- **Older releases:** without the part, the same bytes; the reader number refuses an older runtime. Closed in the real sign-in by `STAFF_KINDS_AFTER_OWN_REVIEW`.

## Filed (no round)
- The list of earlier files (names and counts) is shown to everybody with the read right, also to a role that sees only its own records.
- `record_file_import` believes the company it is told; only the server's login can call it.
- A record archived by hand counts as "added before"; the page does not say that it is archived.
- A row corrected after it was saved (1.00 to 2.00) is a new row; only a field that must be unique refuses it. The page could say that one of the same name exists.
- The same file first as customers, then as suppliers: the second role is not added, and it says "not added again".
- A cell such as `=1+1` goes back in the file of wrong rows as it came. It is the person's own file; changing it would break "never twice".
- For records all companies share, a talk started in another company is not asked by `press_touched`.
- An archive refused by anything but the interpreter (a follower that must be read first), or a second `NamedMeanwhile`, ends the page with an error instead of a reason. Nothing is half done.
- Names of up to 100 rows are looked up one by one before the clock starts.

## Join notes
- **Numbers.** 278 holds 0353 to 0355 and operation reader 261. This one takes the next free migration and reader, above 278, 279, 280 and its neighbours in 281; two controls name the migration file. The count of tables (366) with JOURNAL-READY-1 and FILE-OFF-1, `merge-points-at`, CLASSIFIED, the pair list, `line-host`, customer B's pins, shards and the schema picture are made anew.
- **278, LINK-SET-LATER-S3.** A link changed later on an imported record leaves a change: with P1 it stays. One test. The later marks of 278 on a record must not be read as "nothing happened".
- **279, STAGE-BILLS-1; 281, BILL-ACCOUNT-1, ASSET-LINES-1.** `BOOKED_SECTIONS` and `BOOKED_ACTIONS` in file-import.ts are a list of names. If a joined piece says in a new place that a type bills or posts, that name goes in. One test on the joined tree: a type that a stage bills is not offered.
- **STEP-REQUIRED-1, ROLE-LINE-1:** nothing shared; rows go through the same gateway.
- **ROLE-PDF-1, ONE-SHOP-ROLE-1, SOLE-GIVER-1, READ-LINK-90-1:** no function in common. They meet in `surface-runtime.ts` and `staff-review-kinds.ts` as lists only.
- **FILE-OFF-1.** A file taken off again still counts as use here; that agrees with its own record ("goes on treating a record with a file that is off as touched"). Both add to the record's page.
- **ROLE-SHARED-1** (no branch yet). Its tick lets a role ADD one customer or supplier: never limit, hold, tax or bank, no archive, and the same name twice is said first. A file adds 100 at once and says nothing about names. So a person who has only that tick gets no "Import from a file" and a 404 at its address until the owner says otherwise. Test: Priya adds "Ruben Oak" on the page; her file of customers is refused, also when posted directly; "Take this import back" is refused too. That tick's own wall must stand in the database or the gateway, not in the form, because a file never passes the form.
