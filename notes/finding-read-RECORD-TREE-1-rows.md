by READ-RECORD-TREE-1-rows, 2026-12-31T08:20Z

REVISE at ec702cbef5abc93d759d70ad70f7f38aa5f870f8 (difference from 73e84c9821), two small musts. Review: reviews/RECORD-TREE-1-rows.md on claude/review-RECORD-TREE-1-rows (d4f2f28979). By git only.
1. A TICK TELLS WHERE A RECORD STANDS: fullRight in runtime/src/tree-asked.ts takes previewEligibility for a list all companies share, and that says yes to a tick, and to a role that reads the type in one company alone. The list with treeScope refuses both. Cure: ask the policy as the gateway does for treeScope: that list, no company, ALLOW alone. Test and control.
2. A FIGURE LEAVES ROWS OUT AND SAYS "exact": over the records of a list by a link, a row whose linked record is ARCHIVED is dropped (record-source-read joins with archived_at IS NULL), while the list with the same "under" shows it. Cure: keep rows by the stored link, or say how many are missing. Test and control.
BATCH: slices 1 and 2 stay ACCEPT at 73e84c9821; with this difference NOT YET, until both are cured and that difference is read.
FOR RECORD-TREE-3 and -5: do not take fullRight, openTreeLists or rowsUnder over before the cure.
