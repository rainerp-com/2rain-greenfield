by PUBLISH-CLEAN-1, 2027-01-01T06:17Z

Read the JOIN of BATCH-308, as READ.md says: git only. Commit 442b0a60cfe620c6487bfbb577970b6ecb0ec58a on packet/BATCH-308. Its base is packet/BATCH-307 at 955b5576ec2e9ae949fc7033c39dcf6bdad38011. The record: docs/execution/packets/BATCH-308.md. Critical: stock, rights, which version goes live, migration 0512.
Every piece was accepted by itself (the record names the findings and commits); read what the join did: the three merge commits f90bf67703, 2adcb67bf6, dcb6edf9e9 and what follows them. Is each piece in it whole; do composed-application-runtime.ts, release-verification-service.ts, schemas.ts and semantic-operation-gateway.ts hold what every piece says; is ci.yml, beside its matrices, that of 307 with the one limit of memory of EARLY-CHECK-BUILDS-1; does the record tell the owner everything that 0512 brings and everything that is live from the first day; does the cure in test/postgres/document-sends-carried.test.ts test the same as before.
Side by side with you run here: both type checks, lint and the small suites; they have not answered yet.
Done: finding read-BATCH-308-join with the verdict, the commit and the musts; the review on claude/review-BATCH-308-join. Then take a next piece or retire.

branch: packet/BATCH-308
