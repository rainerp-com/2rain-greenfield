# CI-ONCE-2: full runs only when they can find something

Status: BUILT (tests green; the independent read is open)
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
| Any push stopped the full run that was going, with all its answers | A push of tests, records, documents or words waits for a run of 30 minutes or more and repeats only what was not green |
| Every ready pull request got a full run at each push | A packet gets one only when its record says `Status: BUILT` |
| A wrong sentence in the program: full | 13 listed files of words and looks: the tests that name them or quote the old words, and the quick jobs |
| A red by chance in the queue made that queue entry run full for good | One later green repeat of its red parts settles it; a second red of the same files runs full |
| A full run replaced before its first job began blocked the small run after it (283 today) | It says nothing and is passed over |
| After a landing main ran types, build, unit and architecture tests again (22 minutes) | The security scans only; the changed controls run as before |
| No regular full run of main | One each night, not repeated on a commit that had its green one |

## What it gives up
- A test that reads a changed sentence only in pieces is found by the next batch's full run or at night, not by the small run.
- A test that fails only now and then gets one chance less to be seen. The night run gives it one back.
- What depends on the clock or on GitHub's machines is seen at night, not after each landing.

## Not done
- Fewer database tests per change (the fifth cut): which tests a change can reach is not known well enough. A wrong map would hide a wrong amount.
- The changed controls after a landing stay: nothing else runs them.

## Residual risk
A listed file could be given logic later; its reviewer must take it off the list. The list is closed and a test asks that each file exists.
