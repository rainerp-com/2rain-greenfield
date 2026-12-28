# CI-ONCE-2: full runs only when they can find something

Status: BUILT (tests green; accepted in the third read; lands with SCREENS-JOIN-1)
CI tier: pull request
Owner, 28 December 2026: "implement this", on a list of five cuts: the queue's repeat (CI-ONCE-1), full runs after small fixes, full runs started too early, checks after merging, and later the database tests. No page, block, right or grant.

## Measured, 20 to 28 December
257 full runs: 81 green, 29 red, 146 stopped. 55 of the stopped ones belong to one old branch, LIST-SEARCH-TYPO-T1, whose pull request is a draft now. Of the other 91:
- 46 were stopped by a push that changed only tests, records or documents.
- 48 (18 of 34 hours) began while the packet's own record did not say BUILT, or had no record.
Of 24 cures after a red full run 11 were tests or documents, 5 touched the database, 2 the checks, 6 the program; of these 6 one was a sentence, the others money, stock or shared parts.

## What changes
| Before | Now |
|---|---|
| Any push stopped the full run that was going, with all its answers | A push of tests, records or documents waits for a run of 30 minutes or more and repeats only what was not green |
| Every ready pull request got a full run at each push | A packet gets one only when its record says `Status: BUILT` or `CODE FINAL` |
| A red by chance in the queue made that queue entry run full for good | One later green repeat of its red parts settles it; a second red without a changed test since, in the queue or in the repeat, runs full |
| A full run replaced before its first job began blocked the small run after it (283 today) | It says nothing and is passed over |
| A queue entry that was red once, on an older head, forbade every small run of that pull request (283, 28 December) | It is history once a full run began after it |
| A red browser job always meant a full run | The four Customize browser jobs, one to three files each, are repeated by those files |
| After a landing main ran types, build, unit and architecture tests again (22 minutes) | The security scans only, also after a landing of documents; the changed controls run as before |
| No regular full run of main | One each night, not repeated on a commit that had its green one |

## What it gives up
- A test that fails only now and then gets one chance less to be seen. The night run gives it one back.
- `CI tier: pending` in a landed record is warned about at night only.
- What depends on the clock or on GitHub's machines is seen at night, not after each landing.

## Not done
- Fewer database tests per change (the fifth cut): which tests a change can reach is not known well enough. A wrong map would hide a wrong amount.
- The changed controls after a landing stay: nothing else runs them.

- A small run for fixes of the program itself. It was built for 13 files of words and looks and taken out after review 1: six of them decide something (which refusal a person reads, what may be pressed again, what is escaped), and without those and the styles it would have helped none of the 24 cures measured. A fix of the program runs full.

## Residual risk
The night run is a net only if its red is read: the orchestrator's watcher reports it. GitHub may start it late or drop it.

## Reviews
Review 1: REVISE at 60a149e1b, three points: the files of words, the tests they reach, and a red that could be repeated until green. The first two are gone with the list; the third is closed. Review 2: REVISE at 35c9bf569, a push of a note started the count of repeats again; closed. Review 3: ACCEPT at 0ab823e42; its two filed points only refuse more and are in as well. After it, two rows more (older queue red, Customize browser jobs): read at ff9e65fde, both hold; an unreadable date of a queue run is never passed over now.
