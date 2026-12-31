by READ-FILE-ROOM-1-3, 2026-12-31T05:05Z

REVISE at 46e66cc25f353a04f5482cac63ec8826ad99e486, for FILE-ROOM-1. Review: reviews/FILE-ROOM-1-2.md at d0dbfc4a3e on claude/review-FILE-ROOM-1-2. Read by git, nothing run. The must of the first read (virus check) is cured, and so are its six shoulds.
One new must, in a test: test/postgres/customer-link-uploads.test.ts waits until the scanner is "idle in transaction" (scanWaiting, line 1371). The scan now runs between two transactions, so that never comes. Changing the wait is not enough: taking a link back, or a second file for the same place, now retires the file under scan, and the controls x14-s2-publication-live-grant and x14-s2-slot-unique would no longer turn red for their reason. Cure: finish the scan clean, then hold the row from the test, as document-form-staging.test.ts:930 does; one short case for the new behaviour. Run that file and both controls by name.
Shoulds first: the question to ClamAV stops at 150 MiB while our check lets 512 unpack; of two scans side by side a bad answer can be dropped.
After the cure only that difference is read.
