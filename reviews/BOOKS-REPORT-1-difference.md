Verdict: ACCEPT
27ccbdd115fd1d77906150b9a5003aeba49956e4
Read so far: the whole difference 5de33bd85..27ccbdd11 (record, engine-sources.ts, source-report-body.ts, surface-runtime-seam.ts), both merge commits (they bring in notes only), every use of `engineSourceIndex`; and the last review's point D1 in the code. By reading only, nothing was run.
Not read: the lane before 5de33bd85 (read by others), except D1. The test counts in the record were not checked.

Nothing blocks.

- **The sources of a design are an object now** (engine-sources.ts:470-526). Line by line the same answers as the loose functions: the engines' own first, then the named ones, a list of the company without a walk over the engines, each worked out once. Its functions need the object now; the three places that handed `sources.of` on by itself are changed, and I found no other in packages, apps or tests. It is not copied or sent to a worker anywhere.
- **The three names in the seam list are true.** `customize-source-report.ts` and `customize-source-condition.ts` are used by the Customize screen (and by each other) only; `source-report.ts` by `surface-runtime.ts` and `grouped-report.ts` only. No page of our own comes in by it.
- **D1 is cured.** "Customer or supplier" rests on the lists of the papers that name one and of the parties (books-sources.ts:219-222), and a paper type that is left hidden reads "Another kind of record" for everybody (books-source-read.ts). `goneWords` uses `reportColumns` (filed point 1 of that review).

## Filed

1. Two of these objects are always "equal" to a deep comparison, whatever sources they hold: everything in them is private, and `names` stands on the class. The product compares no offers this way, but a test that compares two offers no longer sees a source that is missing. Compare `names` where it matters.
2. The record's table now says "Yes, now" for the income statement, balance sheet and trial balance, while no ready one of the last two is made. It says so under "Where this stands"; fine for us, not for the owner.
