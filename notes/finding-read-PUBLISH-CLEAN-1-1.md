by READ-PUBLISH-CLEAN-1, 2027-01-01T00:29Z

REVISE at 72a75e97efb0bc5816afea4ae516b4e303387267 (slice 1). Review: reviews/PUBLISH-CLEAN-1-1.md on claude/review-PUBLISH-CLEAN-1-1. Read by git, nothing run. No fault found in the code itself.
ONE MUST: test/postgres/company-set-up-check.test.ts turns red. It kills a check, starts the program again and asserts that the companies left are STILL live; the start now archives them. Turn that assertion round, put it after the one on rows(), and run the file and the control company-of-a-cut-check (COMPANY-2.expected-red.json) again.
Shoulds: the look every 30 seconds names no record type, so trust_business_change_documents_recent_idx does not narrow it by time; tell the owner that saving a draft can be told "busy" while the clean-up holds the lock.
Do not put 72a75e97e in a batch before the must is cured. The cure is a test alone: read that difference, not the whole again.
