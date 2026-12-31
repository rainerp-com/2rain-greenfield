Verdict: REVISE
49b6ac83db1bd405a9686de3379cc735e1f9d8be

**For the owner**
- The first page is right: with a second company it opens in the last one used, else the main one. It can go on as it is.
- The plan to set a company up whole is right in its order: part 1 can go alone, and it moves no day of money or stock.
- One mistake must be cured first: our own check of a new version makes trial companies, and the plan would treat them as yours. They would get stock settings, or the check, and with it an installation, would stop.
- The plan also has to say how "these people see it at once" is shown on every way a company is made. There is one way more than it counted: a "copy" button on Companies.
- A new company gets the stock rules of your first one. As we ship it: nothing below zero, seven days back.

Everything below is READ with git at this commit, in `origin/packet/BATCH-303` 11df449c3e and `-304` d5a70d4e5b. Nothing was run.

## Musts for part 1
1. **The set-up does not recognise our own check of a version.** Design section 2 lets `SYSTEM_EXECUTION_PRINCIPAL` pass by. The check never runs as that one: it runs as the ordinary person of the installation (`composed-application-runtime.ts:708, 1465, 1509`; `verification-leftovers.ts:9-12`, "a HUMAN execution principal"). It makes, archives and restores companies through `insertRecord` and `setArchiveState` (`release-verification-service.ts:2780-2797, 4751-4766`) while its version is not live yet (`:730-732`). So each trial company gets a stock row at every version; or, where the live plan does not have the company table yet, `company_set_up` refuses and the installation stops. Asking for that person instead is no cure: in the demo it is also the buyer (`:866-868`), whose real companies would then get nothing.
   *Cure:* the interpreter decides, not the database: no call when the mode is `verificationSentinel`, as `linksJudged(mode)` does. `insertRecord` has the mode; `setArchiveState` must be given it. `companies_set_up_missing` passes by a company that an unfinished check left unarchived, by the proof of `verification-leftovers.ts`; the start after a failed check runs it too (`:1645`). Tests: a new installation and a new version leave exactly the stock rows of real companies; a check cut in the middle, then a start; the buyer of the demo makes a company and takes goods in.
2. **The sentence "Seen at once by ..." has no block, no reader and only one way.** Section 6 puts it on "the form of a new company". That is a wire between rights and one page (RULE ZERO 4c, 5), and it tells the names of people and helpers to whoever may add a company, also to somebody who may not read who has which role.
   *Cure:* one entry in the shared catalogue of facts, asked by the mark of the storage plan and shown by the general form and by the general "read it and say yes" step. Say who may read the names; anybody else reads "everybody who may see all companies". It stands on every way: the form, the assistant's yes, a restore, and the copy below. Its proof is on a design where the company type has another name.
3. **There is a fourth way to make a company.** Section 1.2 and the table say that no own button can. `declareRecordCopy` takes any type with a page and one plain create: `recordCopyRefusal` (`record-copy.ts:210`) finds nothing against Companies, and the copy asks for the code. The 968 offers looked through were of a design that has no copy yet. It writes through `insertRecord`, so the set-up reaches it, but no test and no sentence does.
   *Cure:* put it in the table and in the tests (copy a company, take 10 in). Or refuse it by the mark of the plan and say so. An app's role may also hold this create and ask a person for it (`askableActs`, `app-alone.ts:171`): name it.

## Musts for later parts (they do not hold part 1)
- **Part 2:** the old function cannot be dropped while the check of a movement table names it, and that check is written from the stored plan (`module-storage-materializer.ts:3596, 7223`). *Cure:* say that the migration itself changes the check on every movement table that stands, in the same transaction, and what a tenant on an older version then compares with.

## Shoulds
- **`xmin` does not hold in a savepoint** (the design says so, without a cure). Records made one by one inside a press do have one (`record-writer-transaction.ts:295, 355`), also when a refused copy is looked at again (`record-with-lines.ts:1216`): a second, false reason would be told. A list that is kept whole has none, and an update in the same press is fine. Use `age(xmin)<=0`, as `0242:109` does. It lets a company through that somebody else finished a moment ago, which only adds what is lacking.
- **Ask for the clock only when there is a stock row to copy.** As written, an installation without stock settings can no longer make a company at all (`calendar.undeclared`); today it can.
- `company_set_up` runs with the rights of its owner and a fixed search path: say it. Its EXECUTE opens little: at most one missing stock row, with the settings of the first company.
- The program's own writer leaves `insertRecord` early (`module-runtime-interpreter.ts:20084`). "Passes the same write" is not true there, so the test of "any other place that writes" must see `program_act_write` as well.
- Settings: should the first company ever allow stock below zero, a new one should still begin with `reject`. It is the one setting that does harm unasked, and it also bars the books of stock (`0146`).
- First page: `toRead` also holds when a page is drawn as the answer to a press (`surface-runtime.ts:14712-14741, 17451`). A press without a company then ends in an empty page or without its message, where it had a sentence. Nothing is saved and no company is given. Pass `toRead: !feedback`.
- Part 2: exchanges take their day from "the calendar of the bookings themselves" (`opened-records.ts:441`), and bookings stay on the clock of the business: leave them off the list. The 17 calls in 12 files hold and include the posting and the check; BATCH-304 adds two (`0493:228, 240`).

## Found right
- First page: no press is sent a company; only companies this person may open are offered; a record that all share still asks. A file, a workflow by itself and a merge make none; the first company comes from the installer.
- Locks: a write holds the live version until its end, so no root of a version that is gone is left. The upgrade moves the rows of archived companies too. "Oldest row" is stable: nothing changes `updated_at`. No older company lacks its row by anybody's choice.
- Part 2 moves no day while no company has a clock of its own, and nobody can set one. Part 1 alone leaves nothing half done.

**NOT CHECKED:** the 75 and 7 places of part 4; the clock's trial figures (RUN by the lane); a copy of a company pressed for real; how long the set-up takes.
