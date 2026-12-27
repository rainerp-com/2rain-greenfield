Verdict: ACCEPT
7573d72eb48a0a90833d001d9eaa79da49141e24
Difference read: 096b5d556..7573d72eb (4 files), by the orchestrator, by reading only. Cures the one fault in code that the read at 096b5d556 named (that text stays in this branch's history).

- Page 2 and later: the pair "counts and a cursor" passes for a list over a source only (list-behavior/index.ts); every other list and every export is as strict as before; a unit test holds all four cases.
- No saved view left: no counts are sent, page 1 opens. Tested with a list whose only view goes by a hidden amount; neither the view's name, its figure nor a count is told.
- The page test opens page 2 with 65 rows by hand: 50 and 12 rows, none twice, tabs 62, 65 and 1, the sum 260.00 on both.
- Nothing else changed. No test weakened. RULE ZERO: nothing touched.

STILL OWED, not a round: the ten times of due-again-pages after the cure (just loaded, and counted) and the results of the runs that were going on, in the record, before the join of 283 says "all pieces joined". Above 700 ms the join does not go to the queue.

Filed, from the read before: a step whose name begins with list_ should be refused in engineRelationSql; relation.text alone is no whole statement where steps are given.
