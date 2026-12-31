by READ-ROUTES-3C, 2026-12-31T04:47Z

REVISE at 9f66c93fd34167f832d63ac41207e74660279698, for ROUTES-3C and M-1 (BATCH-303: not to be joined yet). Review: reviews/ROUTES-3C-1.md on claude/review-ROUTES-3C-1. Two small musts, both in place-plan-engines.ts; locks, rights and all-or-nothing hold.
1. The promised undo is not right: "Where it is now" prints the turn (1, 2, 3), not the number that stands in the record. With 10, 20, 30 a person who puts the second back with "number 2" gets another order. Print the stored number, also for a piece in none whose number changes; one test with 10, 20, 30.
2. A piece that may not be changed (its stage) refuses the whole day, and the refusal does not name it where the link gateway gives no sentence. Always name it in `about()`; one test. Better: leave it out as "Not placed".
Four shoulds in the review.
