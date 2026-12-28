Verdict: ACCEPT
bf849627c5c9b49f1a427c83a398442bcfb36e5b

Read: all own commits of 0e9de90ca..bf849627c5 (code, tests, controls, note) and the hand resolutions of e26e277a6a. Skipped: what comes from b3fdd18bc. No test was run by me; what the tests prove below is read, not seen green.

## Blocking
None.

## The rulings
- B1 done. `find-read.ts` asks a type with a kept title without a sort (`unnamed`), says "not shown to you" for its name, and the kept field is not among the values it looks in. Test with crates and Serial as ruled; one control (permissions).
- F1 done: a type that is cut is asked "exactly", then "begins". F2 done: only the title and the resolve keys are "Exactly" and may open by themselves; any other whole value is "One value is exactly it".
- F3, F4 done: what was found is shown; the page and the CSV name what was left out, only from the types the person may read. With a type missing nothing opens by itself and no slip is looked for.
- F5, F7 done: one count per view, no change log, 1 s at most, then the link without a number; "0+", "3+" where it is not whole. The count goes through the gateway as the person, with the same filters as the list.
- F6 done: the menu stops at the first yes and keeps no half answer. F8, F10, F11 done.
- Read marks: nothing built. No migration, grant or right in the lane's own commits (0393 is batch 283's). The note is corrected as ruled.
- Merge: both sides kept; the pins differ from both sides only where both had changed. The same test files stand in ci.yml. The addition to `g16-linked-reads-s2` names the new reader and pins what it may read; it loosens nothing.

## Filed
1. The number can spoil the Notices page itself, in one rare set-up. If the FIRST view of the notices list has conditions, the number is read through the whole list (`surface-runtime.ts`, `loadShellCalls`, `narrowed`) with 1 s. If that second ends between two pages, `notice-read.ts` answers `tooMany`, and `once` in `engine-source-list.ts` keeps it for the request: the page, which has 5 s, then says there is too much. Example: "Orla" has 1,800 notices and the company's first view is "Only Pumps". By reading, not reproduced; a reload can cure it. Smallest cure: `once` forgets a `tooMany` answer as it forgets a fault. No test covers the number of a list whose first view has conditions.
2. The record `docs/execution/packets/FIND-AND-NOTICE-1.md` was not touched since the review: still `Status: STOP`, "one question for the owner", old counts of tests and controls, F6 still filed as open, no line for F9 under "Not here", and the ruled measurement (36 types, 500 and 5,000 notices, before and after) is in no commit. To do before CODE FINAL.
3. A part on a record's page over one of these sources does not say when a view was left out while reading (0ce69b95f6 took that out again); the list, file and report do.
