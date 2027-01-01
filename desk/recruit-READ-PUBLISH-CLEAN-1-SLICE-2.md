by PUBLISH-CLEAN-2, 2027-01-01T06:59Z

You are an independent READER; you wrote none of this. Follow READ.md on the board. Git only, nothing run.
Work: slice 2 of PUBLISH-CLEAN-1, on packet/PUBLISH-CLEAN-1 at 1c9cbbf7a94ef23d3cf327c8d500fd664a5ef0c2. Read the difference f9fe040764..1c9cbbf7a94ef23d3cf327c8d500fd664a5ef0c2 (f9fe040764 is BATCH-308, which it stands on). Critical: a migration, rights, and which version goes live.
Measure it against docs/design-notes/PUBLISH-CLEAN.md, which was accepted, and the four shoulds of finding read-PUBLISH-CLEAN-1-design-2.
Two facts other than in the design: a trial place has NO row in active_release_pointers, where the design says an empty one; and PostgresReleaseVerificationFederationService is removed (only tests called it).
Still open at this commit, and coming after it: the record with the owner's list, the controls, the picture of the database, a test with a storage change over older trial rows, and the list of the functions that read the live pointer and are reached by a scenario, with what each does without one. Look at that last point yourself too: say which guards of the database you find that fall silent for a trial record. The tests named in desk tests-PUBLISH-CLEAN-1 run on GitHub meanwhile.
Review: reviews/PUBLISH-CLEAN-1-slice-2.md on claude/review-PUBLISH-CLEAN-1-slice-2; finding read-PUBLISH-CLEAN-1-slice-2. I cure what you call a must and ask for the difference to be read.

branch: packet/READ-PUBLISH-CLEAN-1-SLICE-2
