Verdict: ACCEPT
fa97730fced062c42e0caa1cf4c7394984da7f74

Read: what the join did, with git only (`5402467863..fa97730fce`, the three merges, each piece's own difference). I ran nothing. The join lost nothing and I found no fault in the program. **Two unit tests will be red in the full run; both are lists that need new lines (part 1). Cure them before the run.** The reds of batch 286 itself are left out, as asked.

## 1. Tests that will be red with these three pieces
1. **`test/unit/line-host.test.ts`** (the list `joined`, compared with every reader number from 191 up). CASH-BASIS-1 adds page reader 292 and the list does not have it. Everything else in it agrees; I compared both sides number by number. Cure: import `SOURCE_CHOICE_SURFACE_READER` from `source-report-body.js` and add it under "CASH-BASIS-1, in the family of pages".
2. **`test/unit/staff-review-kinds.test.ts`**, "every field of every kind that may ever open has an answer, open or closed". The change `addReportRevision` holds three new fields: `chosen`, `choiceId`, `optionId`. None is in `test/helpers/staff-kind-fields.json` or among the closed parts. Cure: add the three words to that line. They open nothing: a report over an engine stays closed for a signed-in owner by its part `sourceId`, so `STAFF_PARTS_CLOSED` and the SQL list need no change.

Both come from CASH-BASIS-1 itself, not from the join: they are missing at `5c0960e02` too.

**Red now, green after 286's cure:** `test/unit/unit-parts.test.ts` allows 10 unit files without a measured time. 286 has 12; this batch adds `design-writes` and `source-report-choice`, so 14. When 286 brings its times, 2 are left. Give these two a time in the same step.

**Looked for and not found:**
- Old addresses and buttons: no new or changed test of the pieces uses what 286 moved (the merge address, the page of approvals, "Issued, not sent", "Fill lines").
- Old words: "Not paid yet" stands nowhere without "or written off".
- Old counts: the names read beside the shared place agree file by file (`record-names`); CLASSIFIED 2642 is what the record derives; no test counts the ready reports or the sources exactly.
- Stand-ins: every test that gives its own `names` to the changed facts has the members they ask for.
- All 8,710 control entries: names once each, and every quoted text stands exactly once in its file.
This is by reading. A red that shows only when a page is opened or a time is measured can still come.

## 2. The conflicts
All read against both sides. In `run-matrix.sh`, `package.json`, the hygiene list, the producers and seven suite headers, 286's places are kept and the pieces' files added. `ai-draft-kinds.ts` holds 286's words about charts and CASH-BASIS-1's about the choice ("never pick one yourself"). `company-rule-pins.json`: four new digests; I could not work them out by reading. No conflict mark is left.

## 3. Nothing lost
Each piece's own added and removed lines were compared with the head. What differs is meant: the number 0404, reader 292, suite numbers, `ownRecordsAsOpened`, and the write-off.

## 4. The rulings
- **Written off:** counts on neither paper; both papers stay open against each other, so no income, no cost, no share of tax. The mark is the same one `isWriteOff` goes by, and a test holds the two together. Taken back and paid later: it counts then.
- **Turned-back journals** count on their own day. **Money between own accounts** never counts. Both are in the cases by hand and in the drawn ones.
- **Own names in the lists of SOURCES-MORE-1:** three go through `typedRecords`, which asks whose the record is; the fourth lists only types that post, which no role can be kept to its own of. A type all companies share is asked in every company, as its page asks: never more is told than that page shows.
- **The 27 steps of 286:** the reasons agree with what I read of these steps in batch 286. Only `fillLines` copies amounts, and it is followed.
- The recorded limit (an invoice that also bears money for somebody else, written off) is said openly and shows no wrong name or right.

## 5. Migrations, readers, rights
- One new migration, 0404, after 0403; no number twice; nothing points at its old number. The picture of the database only gains `ledger_cash_*`.
- 292 is in the list of readers, the compiler and the check of a stored release, once each.
- **New rights: exactly two**, EXECUTE on `ledger_cash_lines` and `ledger_cash_steps` for `north_star_module_runtime`. The seven helpers are the owner's alone. PUBLIC has only the usual USAGE on one row type, which holds nothing.
- Both new refusals have their sentence.

## 6. Shared lists
853 suites: each number once in `ci.yml`, `package.json` and `run-matrix.sh`. 41 jobs, none twice. New unit files stand in one part each.

## 7. For the next step
When 286's cures come in, its new times may move files between parts and shards. Make the shared lists anew once after that merge, and check again that no job and no number stands twice in `ci.yml`.
