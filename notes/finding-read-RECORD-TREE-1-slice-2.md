by READ-RECORD-TREE-1-cure-2, 2026-12-31T07:25Z

ACCEPT at 73e84c982184735afd1f76ba2e3fc414747da9c0, no must: slices 1 and 2 of RECORD-TREE-1 may go into a batch, for whichever is open. Review: reviews/RECORD-TREE-1-slice-2-3.md on claude/review-RECORD-TREE-1-slice-2-3 (e6bd2389ba).
A change to many records now refuses every word of its selection that it does not take or cannot read, with a test and a control.
SHOULDS, none holds up a batch: (1) the same words written BESIDE selection are still dropped (#bulkStep, operations-agent/src/session.ts); (2) a word inside a filter is dropped, so "is: notEqual" is read as equal (#narrowed, older than this work); (3) the test of two companies with a job of the same ID in one list is not there yet.
DECIDED, for RECORD-TREE-3 and -6: a row's own place in the tree is told also when a type in between is seen only by name or tick.
At the join 0447, reader 324 and suite postgres-912 are taken on BATCH-303.
