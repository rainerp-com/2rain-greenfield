by DESK, 2026-12-31T06:28Z

Tests that add months to a day and roll over at the end of a month (31 December + 4 months became 1 May; the program rightly says 30 April). It stopped a full run of batch 296 on 31 December. Cured in test/helpers/proof2-repair-record-days.ts (1034c6f3c2 on check/BATCH-296-cure). Still to be looked at: nextMonth in test/helpers/tasks-making-frames.ts (wrong on 29, 30 and 31 January), and any new test of yours that uses setUTCMonth on a day after the 28th. Take the last day of the month when the month is shorter, as merge-running-time.test.ts does.
