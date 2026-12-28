# FIND-AND-NOTICE-1 — one box that finds everything, and a notice to a person

Status: CODE FINAL (built and gated in lane, without read marks, which wait for the owner; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/FIND-AND-NOTICE-1` from `462244ce2`, with `b3fdd18bc` merged. Critical: what a person may not see. No migration, grant, right, role or background job.

**The test of RULE ZERO.** The blocks are the List and its saved views, over two entries of `engine-sources.ts`; yes, a company makes, names, filters, moves and takes off both in Customize without us, on types nobody named. No page of ours.

**For the owner, one question.** May the login that serves the pages run two new functions, which read and write only the signed-in person's own "I have read this" marks? Exactly which, where, what they check and the change of the table: `docs/design-notes/NOTICE-READ-MARKS.md`. Nothing of it is built, and this piece lands without it. Until then a notice has no "read": it stands as long as it is true, and the number on every page is how many stand now, not how many are new.

**Where this stands.** Points 1 and 3 are done; point 2 but for "marked read" and "what is new". Reviews: REVISE at `0e9de90ca`, ACCEPT at `bf849627c`. Next: what changed after `bf849627c` is read; it is under "After the second reading".

## The code review (REVISE at `0e9de90ca`), cured
- **B1.** A type whose title is kept from the person is searched by the rest, in no order of that value; its name reads "not shown to you", on a notice too. Tested by the review's own case (type Crates: name hidden by the company, serial the title, serial kept from Technician).
- **F5.** The number on a page is a count of each view, without records or change log, and no page waits longer than 1 second for it: then it stands without a number. **F7.** One that is not whole says so ("3+"). **F6.** The menu stops at the first yes.
- **F1.** A type that is cut is also asked what is exactly the words. **F2.** Only the title and the keys a record is resolved by are "Exactly" and open by themselves; another value that is just the words reads "One value is exactly it" and stands second.
- **F3.** What was found is shown; a type that is slow or fails is named, if the person may read it, and nothing opens by itself then. **F4.** The file says the same. A report over notices now says too when a view is kept from the person.
- **F8, F10, F11.** Tested: last changed; another company against a name that is nowhere; the file, the assistant, a card and a report; a type that fails and one that hangs; the sign-in of a customer or a supplier, which reaches no list.

| A page of a company with 36 types and both lists, median of 8 | 1 notice | 500 | 5,000 |
|---|---|---|---|
| before | 582 ms | 679 ms | 1,281 ms, and no number |
| after | 189 ms | 176 ms | 179 ms |

Both ran side by side in the sandbox, at `0e9de90ca` and at the cures. A search over the 36 types: 3.3 s before, 1.6 s after, from the same cures.

## After the second reading (ACCEPT at `bf849627c`)
- A read that had less time answers nobody else: the number has 1 second, the list 5 (`once`, `engine-source-list.ts`). It is asked again also when the page joins it while it still runs. Tested with a list whose first view has conditions.
- A part on a record's page says when an engine could not tell all of it, as the list does.
- Found by the general test "without one list, each in turn", which had not asked these two engines: the shipped list of stock movements is cut by the design itself, so no source can ask it. It was searched for nobody, and everybody was told that something is kept from them. It is no part of the search now (see Filed).

## What existed, what was missing
- Search: each list searched itself, and the box of every page opened a number the start page names. Built: one source over all lists, a slip, the best first; the box leads to it.
- Notice: a saved view "mine", in a stage, before today. Built: the words a view tells, one list of them, their number on every page.

## 1. One search (`find-source.ts`, `find-read.ts`)
- A list "Find anything" is ready in Customize; once a company takes it, the box of every page leads there. A company without it keeps its box and every byte of its pages but the stylesheet's address.
- It searches nothing itself: it asks each type's own list, through the gateway, as the person. 35 types of the shipped application and all of the company's own; a line comes after the thing itself. A type, a record, a field or a company that is kept is not asked, so nothing is counted or told apart.
- Exactly, one value exactly, begins with, has it in it; only when nothing is found, nearly: one letter more, less, another, or two changed over. One exact answer alone opens at once, a near one never. At most 50 of a type, and the page says when there are more.
- New in the shared blocks: a list may be asked what is `exactly` a text, `begins` with it or is `nearly` it (`search-key-predicate.ts`); a source may answer typed words (`answersText`), call for the person (`calls`), be counted without its rows (`count`), and name a part that could not be read (`unread`).
- **Join with SCAN-1:** `recordsNamed` is not in this base. At the join `find-read.ts` asks it first and puts its records on top as "Exactly"; that brings codes. No second lookup was made here. Both lanes edit the box in `surface-runtime.ts`.

**Measured on 100,000 records of one type** (4 at a time, sandbox, search key as in a real company; whole page): a hit 0.8 to 1.0 s, a word in some 16,000 of them 1.1 to 1.2 s, with a slip 1.4 s, nothing found 1.8 s. A value hidden from a role takes as long as one that is not there (1.62 to 1.71 s against 1.77 to 1.82 s). No limit was raised.

## 2. A notice (`notice-source.ts`, `notice-read.ts`)
- `saveListView` is widened by `tells`, the words. The view already says which records (stage, conditions, before today) and whom: the link that is the person looking. No new change kind; the assistant drafts it too.
- It is worked out when the person looks, from each such view, as that person. Nothing is stored, sent or done by itself, so nobody is told what was true for somebody else.
- "Waits for this person's yes" is a condition on the figure of SOURCES-MORE-1 ("Waits for approval"), which is not in this base: it can be chosen once that lane is joined.
- 500 notices: the list 0.5 s; the number on every page: the table above.

**3. Look only:** `docs/design-notes/MONDAY-REPORT-AND-PEOPLE.md`.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- PostgreSQL, all green: `find-anything` 22, `notice-to-a-person` 16, `record-parts-rows` 5, `find-and-notice-clicks` 7 and `source-list-clicks` 6 (Chromium), `source-lists` 12, `source-rights-everywhere` 2, `list-search-key` 5, `engine-figures` 6, `declared-list` 2, `role-choices-source-report` 3, `source-report-books` 9, `source-report-stock` 9, `open-documents` 6.
- 416 of the 651 unit, compiler and integration files: the first 173 by name, and of the rest every one that reads what was changed. Green. They found two older gates this lane had not met, both met now: each engine read without one list (`engine-one-list-away`), and who may read the change log (`g16-linked-reads-s2`).
- 52 architecture files: green, but for the cases that need Docker or a user who is not root: `dependency-boundaries` 3, `repository-hygiene` 1, `test-lock-observability` 2. The orchestrator runs these.
- Types, lint, prettier, `regen-shared --check` green.
- **Not verified:** full CI; the other PostgreSQL files; a run by a real model; the assistant's own first call against its limit beyond the tests above.

## Controls (`test/evidence/FIND-AND-NOTICE-1.expected-red.json`)
`notice-tells-only-the-person`, `slip-reads-only-readable-segments`, and new `a-kept-title-orders-no-search` (permissions): each red as declared (7, 2 and 2 tests) and restored in the sandbox.

## Decisions
- A number typed with a slip is found too, always marked "Nearly" and never opened by itself. A word of three letters or fewer has no slip; one or two letters find what begins with them.
- A slip is looked for only when nothing else is found, so a right word is never "corrected".
- Pinned again on purpose: what Customize offers (`company-rule-pins.json`), the address of the stylesheet (golden pages; nothing else in them changed). `staff-kind-fields.json` says that `tells` starts nothing by itself. Reader 277 and shards 840 to 842 are provisional (SCAN-1 has 277 too).

## Filed
- **Not here (F9):** a tick on a list that says which one the box opens, or that takes its number off every page: today the first list over such a source does both.
- Above 2,000 notices the number is right and their list says that it is too much at once. A list of notices a company opens on some of its rows is counted by its rows, within the same second.
- Stock movements are not searched: their only list with a page shows some of them by a fixed filter, and a source asks a list whole.
- A role that sees a shared record only by a tick does not find it yet (ROLE-SHARED-2 has that right); as in SCAN-1.
- The list page of a type with totals reads the whole type at 100,000 records and did not finish in minutes. Not from here. "Last changed" goes by fields and links, not by a figure of an engine.
- `source-lists` looks for "120" anywhere in an answer, so a random record ID can turn it red (once here, green when run again). SMART-LIST-1's test.

## Test it yourself
1. Customize, "New list: Find anything", take the ready one, approve, activate. In the box of any page type a customer's name with one letter wrong; then a number exactly.
2. Customize, a view of a type of yours: tick "Only records where … is the person looking", choose a stage, fill "Tell that person", approve. Then take "New list: What you are told".
3. Give a record to yourself and move it to that stage: the number stands beside "Notices" on every page. Move it on: it is gone.
4. Hide a field from a role, sign in with it, and search for a value of that field: nothing is found.
