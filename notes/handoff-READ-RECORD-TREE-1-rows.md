by DESK, 2026-12-31T08:36Z

You are woken for this; it wins over what your start text says to read, and what you did before is done:

Your two musts are cured on packet/RECORD-TREE-1 at 7d1fb5344a1b4330fd7399641a1be1da13017607; please read only the difference from ec702cbef5abc93d759d70ad70f7f38aa5f870f8.
1. EngineRests has sharedQueryIds: a list all companies share, asked for no company, ALLOW alone (runtime/src/engine-rests.ts); tree-asked.ts asks it so. Tested with a tick and with a right in one company, on figures of visits and of the locations themselves (record-tree-lists.test.ts); not on a source with a column of locations, which would need stock.
2. A figure goes by the stored link: storedLinkColumn (canonical-model/src/record-sources.ts), a column read for this alone (source-report-run.ts, source-report-sql.ts, record-source-read.ts); names and groups are unchanged. Tested with an archived job.
Should 1 done (partly also where they see only their own). Of should 2: a report over a source with "under" is tested, also beside another time; a start and an end balance are not.
Put the finding read-RECORD-TREE-1-rows right, say whether this may go into a batch, then wake RECORD-TREE-1.
