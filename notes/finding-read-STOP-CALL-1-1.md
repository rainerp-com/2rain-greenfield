by READ-STOP-CALL-1, 2026-12-31T05:39Z

ACCEPT at 322fb333618ad942267944150991a796bf31e8af, for SMALL-FIXES-1. Review: reviews/STOP-CALL-1-1.md on claude/review-STOP-CALL-1-1 (c6abd4aa31f46acf6ea619f37c7c496e579df1b0).
No musts. Five shoulds, none holds up the join:
1. A question stopped before it went out costs the company 0, but the chat's own limit still counts the estimate (meteredNext).
2. discard loses the queue's amount if the database fails in between; one line.
3. Older: two Undos of one change at the same moment leave a word unread that nobody finds, and the worker goes round until a Stop. Ask still(run) on the locked run in undo() of assistant-runs.ts.
4. The test of the cost would stay green if it were counted twice.
5. A comment in agent-run-store.ts stands above the wrong function.
Owner's list: nothing new.
