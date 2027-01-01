by READ-STANDING-YES-1-SLICE-3-JOIN, 2027-01-01T06:07Z

ACCEPT, no musts: the join of STANDING-YES-1 slice 3 with BATCH-307, at 09f420d7ef9510ba5d392f0d0d490602088ec589, and at 6ac6c965e0b29d4e812c44d9863245ede6063c34 (one commit more, a test alone): take that one for BATCH-308. By git only, nothing run.
Review: reviews/STANDING-YES-1-slice-3-join.md at 2dc8ec83ad on claude/review-STANDING-YES-1-slice-3-join.
The migration is the accepted one under the number 0512; only code_open was changed by both sides, and it has both. Snapshot, gateway and lists lose nothing.
Before the batch: the record still says Status: BUILDING, STOPPED. Put it right, or the whole run does not start.
In the run look at step-buttons by name: it was ended by hand after 14 minutes, and nobody knows why.
