# OPEN-FOUR-1: three things the owner said yes to work in the real sign-in

Status: BUILT (its own independent read follows; full CI rides the batch after 304)
CI tier: pull request
Branch `packet/OPEN-FOUR-1` from `packet/BATCH-304` at 66bb98a1c0. Critical: rights; one migration (0500 since BATCH-305). The yes: board, `agreement-owner-yes-four-openings`, 31 December 2026, points 1, 3 and 4. Point 2 (scans) is FILE-SEARCH-2.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** No page, block, button, right or kind is new. Ready parts, buttons of acts and the search are all there; what changes is who may use them behind the real sign-in.

## For the owner: what opens
**Nothing opens by itself with a new version.** For each customer the installer types a word, or sets up a service, with your yes named beside it. Then:

1. **Ready parts** (word `declareEnginePart`). An owner puts Books, Bank, Stock in the books, Fixed assets, Income and costs over time or Between own companies on a page, and takes them off, with the buttons they had on 31 December. Each change is approved like every other. A seventh part, or a new button in one of the six, stays shut by itself.
   *Try it:* Customize, "Add a part, or take one off", "Books: Legal entity detail (add it)". After the yes, the company's page has "Set the first day of the books".
2. **Search inside files** (service `staff files`, two settings). All files are read in the background on your server, old ones too. A person finds a record by a code in its file, with file name and page, only if they may open that file.
   *Try it:* add a PDF manual to a record, wait a few seconds, type an error code from it in the search box.
   *Know this:* where a company uses the assistant and it searches, the few words around a hit go to that company's AI provider. The line above the chat says so now.
3. **Trips** (words `fitIn`, `bookNewTimes`, `planDay`, each by itself). The company adds the buttons "Fit in", "Book the new times" and "Plan a day". Each shows the old and the new plan and writes after a person's yes.
   *Try it:* two stops in a trip that is booked, a third in none. On the third press "Fit in", choose the trip, read the new plan, say yes: the order and the booked hours changed together.
   The right "Change times of (a set)" is in no role until the company ticks it in one. Only the owner's seat has it.

**What still keeps trips from a new customer, and is your next question** (board, `owner-trips-what-they-stand-on`): the buttons stand on a work plan at a place and on a set of bookings. Making those two in Customize is still shut in the real sign-in, and your yes did not name them. Until then the buttons can be added only where the application has both already.

## Found on the way, and cured
- **"Fit in" and "Book the new times" worked for nobody who really signs in.** The page said "Your app could not be opened just now". The press writes in one transaction, which holds the person's sign-in; four reads inside it asked for a second one and would have waited for the press itself. The demo has no such sign-in, so no test saw it. They read on the press's own connection now (`withRecordRead`), as all other reads of a record do: a record's bookings (`booking-owner-usage.ts`), what a changed link does (`record-changes-read.ts`), what is suggested from it (`suggestStarts`, found by the reader) and the places in a tree (`link-change-gateway.ts`). Outside a press nothing differs.
- **The reader of files would have ended by itself** when its database was away for a moment. It stays and tries again; the test takes the login away for twelve seconds, and is red without the cure.
- **Two boxes ticked in one press were refused.** Several buttons are one set, and the page let only parts into a set. Now also acts that are open by their own names; one member that is shut shuts the set.

## How it is made
- **Trips:** the way of CALENDAR-SET-1, no second one: `STAFF_ACTS_OPENABLE` in the program and `staff_act_opened` in the database hold the same four names. Migration 0500 states that one function again with three names more; no table, login, right or grant.
- **Parts:** built in PART-OPEN-1; only the yes, the installer's table and the test for a seventh part and a new button are new. As that record says, the page and the staff worker hold the list of six; the database holds the kind alone.
- **Files:** `staff files` is a process of its own (`staff-file-reader.ts`) with only its own login. It opens what people sent, so it counts with the scanner: it may not share an account with the staff worker. It is in no list of services until the installer puts it there.
- **The line above the chat** names files whether or not they are read now: words that were read once are still found when the reader is off again.

## What stays shut
The work plan at a place, sets of bookings with their times and links, the rule that waits for a trip, every other act of an engine, the seventh part ("Other currencies"), scans and photos. No workflow, app or assistant presses one of the three buttons.

## Proof
| | |
|---|---|
| The three buttons: closed, opened one by one, added by the company, a second person's yes, pressed by the owner; refused to a person without the right, one of another company and a caller with no sign-in | `test/postgres/staff-trip-buttons.test.ts` (new) |
| The reader as its own process: off, one setting alone, a wrong login; then found; nothing told to who may not open files, may not see the record, or is in another company | `test/postgres/staff-file-reader.test.ts` (new) |
| The parts, by a signed-in owner; refused to a colleague who may not change the application and to a caller with no sign-in (an application is of all companies of a business, so no company stands apart here) | `test/postgres/staff-engine-part.test.ts` (PART-OPEN-1, widened) |
| Four names and no more, a seventh part, a new button, both settings | units `staff-review-kinds`, `staff-customize`, `staff-services` |

An app is tried here as a caller with a key and no sign-in, and by the catalogue, where none of the three may be prepared or done by a program. A run through the door for apps was not made: that door is not open.

## Controls (`test/evidence/OPEN-FOUR-1.expected-red.json`)
`of1-each-act-by-its-own-name`, `of1-a-new-button-of-a-part-stays-shut`, `of1-a-press-reads-on-its-own-connection`, `of1-the-reader-signs-in-as-itself`, `of1-a-press-asks-for-suggestions-on-it-too`. All five red for their own reason and put back.
Three older ones quote text that moved and point at it again: `calendar-set-opens-no-other-act`, `part-open-set-of-parts-alone`, `scanner-shares-account-with-worker`; run red and put back too.

## Gates
Node 22.24.0 (not the pinned 22.22.2) and PostgreSQL 16 in the sandbox, on packet/BATCH-304 05549ae4f or just before it was merged in.
- Both type checks, eslint, prettier, boundaries, new document names, `regen-shared --check`, shards, all controls name live text: clean. The picture of the database made anew: one function differs.
- **PostgreSQL, 0 failed:** the two new files; `staff-engine-part`, `-kept`, `staff-calendar-set`, `staff-open-kinds`, `staff-customize-page`, `staff-chat`, `-deployed`, `-browser`, `staff-signin`, `held-session`, `file-search`, `place-plan`, `-fit`, `-day`, `booking-set-times`, `-page`, `booking-commitments`, `dispatch-exact-set`, `charge-fast`, `link-later`, `-stands`, `change-link-button`, `change-history-later`, `record-tree-past`, `role-tree`, `closed-parts-in-sets`, `standing-authority`, `migrations`.
- **Unit:** the 164 files that name what changed. **Architecture:** all 64 files. What is red is named here:
  - Red on 304 without this work as well (told on the board): one part of `record-tree-page`, one of `link-set-later`, 16 and 17 of `test-lock-observability`.
  - Red in a sandbox alone (no Docker, root, a shallow clone): `ci-checkout`, `dependency-boundaries`, `repository-hygiene`, 8 and 20 of `test-lock-observability`, 3, 4 and 7 of `zone-data-entries` (the pinned Node).
- **Not run:** the whole suites; a browser by clicks; a run by a real model; a real installation with accounts and limits.

## For whoever joins
- Migration 0500 states `staff_act_opened` whole: whoever adds a fifth name states it later, with these four.
- With FILE-SEARCH-2 in one tree: in `staff-signin.md`, "A scan or a photo has no words yet" becomes "Scans and photos: see read-pictures.md".
- The installer's table in `staff-signin.md` has a row for each yes; `openPapersHome` of 304 stands beside ours.
- FILE-SEARCH-2 has a migration 0498 too: one of the two gets another number, and two controls name the file of ours.

## The read
`claude/review-OPEN-FOUR-1-1` at 02d378354e: ACCEPT, no musts, six shoulds, all taken after it: the fourth read above; a suggested link and a tree of records in the design of the trip test; the profile that has to be loaded first; `staff files` by itself looks at its account; the owner's own yes, sent by each who may not; two sentences here. The difference is read once more.

`claude/review-OPEN-FOUR-1-2` at c4fdd199fb: ACCEPT, no musts, three small shoulds, taken after it (a comment, a control, this paragraph; no change of code). Run after the first read, 0 failed: the two new files, `link-start`, `-rights`, `-seen`, `-fill`, `batch-277-item-fills`, `change-link-button`, `choice-memory`, `choice-memory-rights`, both type checks. The cure of the tree was taken out by hand as well: the trip test is red without it.
