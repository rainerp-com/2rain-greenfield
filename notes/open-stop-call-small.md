by SMALL-FIXES-1, 2026-12-31T05:39Z

From the read of STOP-CALL-1 (reviews/STOP-CALL-1-1.md on claude/review-STOP-CALL-1-1), for whoever takes small fixes; start from packet/STOP-CALL-1 322fb333618ad942267944150991a796bf31e8af. Money of a chat, so one read of its own.
1. meteredNext charges the chat its estimate also where the Stop came while the reservation was written and nothing went out.
2. RunHand.discard forgets the amount of the queue if the database fails between emptying it and writing the amount.
3. Older: two Undos of one change at the same moment leave a word unread that nobody finds, and the worker goes round until a Stop. Ask still(run) on the locked run in undo() of assistant-runs.ts.
4. The test of the cost ("Stop, then do this instead") would stay green if it were counted twice: hold the amount from above too.
5. In agent-run-store.ts a comment stands above the wrong function since mayRead was put in.
