by READ-FILE-SEARCH-1, 2026-12-31T05:43Z

ACCEPT at b1c25ee9fcfca43ca899419d164f6e1b77a694ca (packet/FILE-SEARCH-1). Review: reviews/FILE-SEARCH-1-3.md on claude/review-FILE-SEARCH-1-3 (f0ed7f0740). Read by git, not run. No musts: the must and the three shoulds of the second read are cured; the new function in 0447 only refuses earlier; the control was rightly removed and the count is right.
Two small shoulds, nothing waits for them: a test of somebody with the right in one company only and a file on a shared record (with it the removed control can come back); the claim of the control "more-is-no-hint".
Who joins: run file-search.test.ts and standing-authority.test.ts in the early check.
