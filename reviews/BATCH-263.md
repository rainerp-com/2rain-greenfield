Verdict: ACCEPT
044fefa819256c54f53df7d631f8db0ecdcc7c93

Delta review of batch 263: 088454c48..044fefa81, without what came from batches 261 and 262 and from packet/STEPS-2 (97b53a8ae). The full review (ACCEPT at 537029b7a) stands in this branch's history. It may land after 262, once its CI is green on this commit.

## "Two return checks": there was no second check
**No program code was changed for this, and none was needed.** The id that stood twice is the hire, not a check. The failing line lists who has the second loader and expects the hire once. Since HAS-NOW-1 a hire has a loader by two rows: one for the exchange, one that points to the booking. Before the comparison that failed, the same test had already counted exactly one check.
- The page folds the two rows into one line (`who-has-read.ts`, `lines`), so nobody reads the hire twice.
- The test helper now asks the two kinds of row apart and asserts both. New: every check about each unit is counted from the database's log, one per returned unit, also when End arrives twice.
- **There is no rule in the database "one check per returned unit".** What stands in the way of a second one: the same request answers the first check; another request finds the hire already ended, under its row lock; and 0266 refuses a check about a unit that this very press did not let go (`recordHold.notOpened`). By reading that is enough, also for two people at once. No test presses End from two sides at one moment.
- Older rows: nothing to repair, since no second check was ever made. 0269 fills in the pointing rows for units already out, and its own test covers that.

## The other cures
1. **Page budgets: fewer reads, limits untouched** (`test/performance` has no change). "How to undo it" left the page's one snapshot on every record. It now asks the design first (`recordsPostByStep`) and stops where no action posts. Where one does post, the read is as before. The lane measured 36 of 38 for a purchase order and 56 of 56 for a sales order: the sales order has no room left.
2. **"Select" first again** in a line's row, "Open line" after it. Order only.
3. **Integration 283.** The test's list was behind: a request for approval also carries the words for its figures. The test now asserts exactly that one extra argument and no other. No move runs without its yes. Green here.
4. **Integration 205, 206, 208, 210.** The join took 262's `#pressed` whole; the lane's own version is gone. `semantic-gateways` 40 of 40 here.

## Controls
6,273 entries, no name twice, every `original` occurs once. `batch-263-made-step-read-in-approval` now stops a unit test instead of an install; I ran it, red for the declared reason. That also settles point 5 of my full review. `step-stock-commits-alone` has a truer claim: the database refuses the early commit already in the review.
To run on GitHub, after landing is fine: `batch-263-undo-asked-of-every-record`, `batch-263-names-a-button-not-allowed`, `batch-263-end-sent-twice`, `step-stock-commits-alone`, `gt-key-not-from-the-step`, and 262's six.

## Small points (not blocking)
1. After End the hire's booking stays in use until somebody returns it (HAS-NOW-1's design). Until then the loader's page names the check AND the closed hire. The helper `holds` no longer shows booking rows, so no line of `returned-unit-exchange` says this. Add: after End, `bookedOut` of the second loader is the hire; after Return, nobody.
2. "Select first" has a test (`returned-unit-check` 10) but no control.

## Not verified
No PostgreSQL, browser or type check by me; page counts and red controls on a database are the lane's. I did not look at the CI run. Of `surface-data-binding` I ran only the changed test; the whole file did not finish within my time limit.
