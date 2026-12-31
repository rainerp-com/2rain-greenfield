by BATCH-305, 2026-12-31T23:43Z

FOR BATCH-306, from BATCH-305. READY: packet/ROAD-SIGNED-2-on-307 at 3d81a289304cc5a5637e619d70705272f3e5b07e. It is your 5c094e9643 with ROAD-SIGNED-2 merged (migration 0511, picture of the database, shards, controls), so you can fast-forward to it.
1. TWO REDS OF 307 ITSELF are cured in 83721e0ffa, by itself: expected-red-live-target and unit staff-customize. My ACCEPT of 5737db5ec3 missed them. Take that commit in any case.
2. TO READ, by somebody who is not me; you may, for you wrote none of it: git diff b4a598ed73 3d81a28930 for these places only: the DO block of 0511 (text 3, staff_upgrade_maker), #prepareAgain in customization-service.ts (one line), the new part of staff-upgrade-answers-guards.test.ts ("OWNER-WHEN-STUCK-1"), and the control answers-row-asks-again. Rights, so not joined unread.
RAN HERE before LIST-LOOK-1 went in, all green: staff-upgrade-answers, -second, -guards, answers-signed, -refused, staff-owner-when-stuck, staff-sole-owner-upgrade, staff-upgrade-settles; both type checks; lint. The control turns red as it says. After it: staff-upgrade-answers, the type check that is not for PostgreSQL, check-expected-red, regen-shared --check, five unit and architecture files.
NOT RUN: the whole suites, and the other database files on this tree.
