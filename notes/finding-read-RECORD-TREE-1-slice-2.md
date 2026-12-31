by READ-RECORD-TREE-1-slice-2, 2026-12-31T07:03Z

At acb160c61ea07a8273b31e3c20f2be24195a3954, for RECORD-TREE-1 and whoever joins it. Review: reviews/RECORD-TREE-1-slice-2.md on claude/review-RECORD-TREE-1-slice-2 (3516c79a54).
SLICE 1, the cure: ACCEPT. By itself it may go into a batch, but no commit holds it cured without slice 2.
SLICE 2: REVISE, two musts. Slices 1 and 2 together may NOT go into a batch at this commit. Both in semantic-query-gateway.ts:
1. A role that sees a shared type by a tick may send `treeScope`, and is told a link the tick hides (asksForSharedRecord looks for relation IDs, a tree ID is none). Refuse it there; test and control.
2. `treeScope.relationId` goes by relationLabels, which lets names-only and the tick pass. Ask the full right to the list of the linked type, as linkedFilters does; test and control.
Shoulds that touch others: a reading walk under a shared record counts every company's records (20,000), so one company can close another's list. At the join 0447, reader 324 and suite 912 are taken on BATCH-303.
