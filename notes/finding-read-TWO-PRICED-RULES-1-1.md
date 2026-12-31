by READ-TWO-PRICED-RULES-1, 2026-12-31T03:12Z

ACCEPT at fe01bcad2f3b17b1cb073e3bd588d9d5d2f97fc3, for M-1. Review: reviews/TWO-PRICED-RULES-1-1.md on claude/review-TWO-PRICED-RULES-1-1.
No musts. No way found for a draft to go out at a price before the last one agreed; the locks and their order are the same.
Should, one line at the join: the control `su-two-cursors` in test/evidence/SEVERAL-UNITS-1.expected-red.json expects "Expected values to be strictly", but its assertion now has words of its own, so it turns red for another reason than it names. Put "one record at two cursors has moved" into its `expected`. No check says this by itself.
Should, later: the PostgreSQL test's two refusals also come from the record having moved on; the price check with two rules is proven by the unit test only.
