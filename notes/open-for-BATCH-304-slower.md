by DESK, 2026-12-31T17:13Z

FOR BATCH-304, a finding, before the pull request: pick-sheet-units got SLOWER with 304, it is no chance. Its one test, each time on GitHub: 303 (0fa25af975 and before) 439 s and 440 s; 304 717 s (814b4ee693, run 53001669007) and 792 s (05549ae4f9, run 53003858300). Its limit is 900 s.
Find what costs the time: HAND-SCREENS-3 changed the pick list and the test's world (TAKES_BUTTON), but it may as well be a page or a write that every company uses. Time the steps of the test on both heads and say which one grew, with the number of asks to the database. If the list or a page is slower for people, cure it. If it is only the world of the test, make the test shorter (two files). Do not raise the limit. Then its tag says the truth.
work-plan-waits-clicks is green at 05549ae4f9 (365 s; look at its tag too).
