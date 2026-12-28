# FIND-AND-NOTICE-1 — one box that finds everything, and a notice to a person

Status: STOP (marking a notice as read needs two new database grants: the owner decides; everything else is built)
CI tier: pull request
Branch `packet/FIND-AND-NOTICE-1` from `462244ce2`. Critical: what a person may not see. No migration, grant, right, role or background job.

**The test of RULE ZERO.** The blocks are the List and its saved views, over two entries of `engine-sources.ts`; yes, a company makes, names, filters, moves and takes off both in Customize without us, on types nobody named. No page of ours.

## For the owner: one question
May the login that serves the pages run two new functions, which read and write only the signed-in person's own "I have read this" marks? Exactly which, where and why: `docs/design-notes/NOTICE-READ-MARKS.md`. Until then a notice has no "read": it stands as long as it is true, and the number on every page is how many stand now, not how many are new.

## Where this stands
Points 1 and 3 are done. Point 2 is done but for "marked read" and "what is new". Next: the owner's answer, then the one code review. Nothing is half done.

## What existed, what was missing
| | By set-up alone before | Built |
|---|---|---|
| Search | each list searches itself; the box of every page opens a number the start page names | one source over all lists, a slip, the best first; the box leads to it |
| Notice | a saved view "mine", in a stage, before today | the words a view tells; one list of them; their number on every page |

## 1. One search (`find-source.ts`, `find-read.ts`)
- A list "Find anything" is ready in Customize; once a company takes it, the box of every page leads there. A company without it keeps its box and every byte of its pages but the stylesheet's address.
- It searches nothing itself: it asks each type's own list, through the gateway, as the person. 36 types of the shipped application and all of the company's own; a line comes after the thing itself. A type, a record, a field or a company that is kept is not asked, so nothing is counted or told apart.
- Exactly, begins with, has it in it; only when nothing is found, nearly: one letter more, less, another, or two changed over. One exact answer alone opens at once, a near one never. At most 50 of a type, and the page says when there are more.
- New in the shared blocks: a list may be asked how a text `begins` or what is `nearly` it (`search-key-predicate.ts`), a source may answer typed words (`answersText`) or call for the person (`calls`).
- **Join with SCAN-1:** `recordsNamed` is not in this base. At the join `find-read.ts` asks it first and puts its records on top as "Exactly"; that brings codes. No second lookup was made here. Both lanes edit the box in `surface-runtime.ts`.

**Measured on 100,000 records of one type** (4 at a time, sandbox, search key as in a real company; whole page): a hit 0.8 to 1.0 s, a word in some 16,000 of them 1.1 to 1.2 s, with a slip 1.4 s, nothing found 1.8 s. A value hidden from a role takes as long as one that is not there (1.62 to 1.71 s against 1.77 to 1.82 s). No limit was raised.

## 2. A notice (`notice-source.ts`, `notice-read.ts`)
- `saveListView` is widened by `tells`, the words. The view already says which records (stage, conditions, before today) and whom: the link that is the person looking. No new change kind; the assistant drafts it too.
- It is worked out when the person looks, from each such view, as that person. Nothing is stored, sent or done by itself, so nobody is told what was true for somebody else.
- "Waits for this person's yes" is a condition on the figure of SOURCES-MORE-1 ("Waits for approval"), which is not in this base: it can be chosen once that lane is joined.
- 500 notices: the list 0.4 s, another page with their number 0.3 to 0.7 s.

## 3. Look only
`docs/design-notes/MONDAY-REPORT-AND-PEOPLE.md`.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- PostgreSQL, all green: `find-anything` 16, `notice-to-a-person` 11, `find-and-notice-clicks` 7 (Chromium), `source-lists` 12, `source-list-clicks` 6, `source-rights-everywhere` 2, `list-search-key` 5.
- 219 unit, compiler and integration files that read what was touched, and the 52 architecture files: green, but for six cases that need Docker or a user who is not root: `dependency-boundaries` 3, `repository-hygiene` 1 ("matrix lock and legacy-process waits"), `test-lock-observability` 2 (an unwritable lease). The orchestrator runs these.
- Types, lint, prettier, `regen-shared --check` green.
- **Not verified:** full CI; the other PostgreSQL files; a run by a real model; the assistant's own first call against its limit beyond the tests above.

## Controls (`test/evidence/FIND-AND-NOTICE-1.expected-red.json`)
`notice-tells-only-the-person`, `slip-reads-only-readable-segments`: both red as declared (5 tests and 1) and restored in the sandbox.

## Decisions
- A number typed with a slip is found too, always marked "Nearly" and never opened by itself. A word of three letters or fewer has no slip; one or two letters find what begins with them.
- A slip is looked for only when nothing else is found, so a right word is never "corrected".
- Pinned again on purpose: what Customize offers (`company-rule-pins.json`), the address of the stylesheet (golden pages; nothing else in them changed). `staff-kind-fields.json` says that `tells` starts nothing by itself. Reader 277 and shards 840 to 842 are provisional (SCAN-1 has 277 too).

## Filed
- With the search list, every page asks the person's right to each type for its menu: about 90 ms more a page. It could stop at the first yes.
- A role that sees a shared record only by a tick does not find it yet (ROLE-SHARED-2 has that right); as in SCAN-1.
- The list page of a type with totals reads the whole type at 100,000 records and did not finish in minutes. Not from here.
- "Last changed" goes by fields and links, not by a figure of an engine.

## Test it yourself
1. Customize, "New list: Find anything", take the ready one, approve, activate. In the box of any page type a customer's name with one letter wrong; then a number exactly.
2. Customize, a view of a type of yours: tick "Only records where … is the person looking", choose a stage, fill "Tell that person", approve. Then take "New list: What you are told".
3. Give a record to yourself and move it to that stage: the number stands beside "Notices" on every page. Move it on: it is gone.
4. Hide a field from a role, sign in with it, and search for a value of that field: nothing is found.
