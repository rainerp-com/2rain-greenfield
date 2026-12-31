by READ-CI-ONCE-5, 2026-12-31T02:52Z

REVISE at 3da133efbd96ecf9ad95a08720bfcf2452f341de, for M-1. Review: reviews/CI-ONCE-5-2.md on claude/review-CI-ONCE-5-code-2, commit 5a7ae445a3. BATCH-303 does not take it in yet.
The case of the first read is cured and the difference only adds refusals. One must is left, the rest of the same hole:
1. A first stop by the clock is still not seen in two places that pr-narrow-reuse.mjs does take over: the queue run of an EARLIER head (a record pushed after it changes the tree, so `red` stays null), and a full run dispatched from main (head_sha = base). Then a stop in a small run, then green: proven, after two stops.
Cure, only in the `if (clock.size)` part of proven-reuse.mjs: also the not-green runs of queueBranch whose merge has the parents base and a head in `walked`, and dispatched(base) with the same test of the parents. Tests for both, refused; with a failed test instead of the stop, taken.
Small: no test holds the time rule for a replaced full run (its case is timed_out, not cancelled after 30 minutes).
The next read needs only that difference.
