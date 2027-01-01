Verdict: REVISE
581089d59f73e11c006c4ae2ce77b9c7571e3d60

Independent Git read of the isolated staff warning on GATE-1 at 4207958898. No execution on this lane.

## Must

A second owner can hide the loss of the last approver. Give one of two owners an older Keeper role with no approval. Widen Keeper later. A third person takes that version and is the only Keeper with approval. Remove that person. In `config-check.ts` lines 894–903 and 933–948 the owner passes the permission check through the seat, and the old Keeper passes the name check. So the warning can disappear.

Migration 0301 keeps older roles when the new version gains rights. In 0300 lines 22–41 the exact named role must itself hold the grant on that resource. The two owners rule out the sole-owner exception. Test that case and require the grant on the matching held role. Keep the unnamed and owner steps separate. Carry the same check through CHECK-JOIN-2 without adding newer role choices to a sealed version.

## Before joining

The unit list still omits `staff-people-check.test.ts`. Generate it and restore the missing timings. There are already 27 untimed files on this base. The PostgreSQL proof is explicit and needs its own run. The 10,410 control targets each match once in Git and name existing files. The four new changes test owner, hidden work, wrong company and wrong resource. PostgreSQL shards and 114 coverage pins match.

## For the owner

Only a test reader connects these warnings to Staff, Decisions and a review. The account decision and challenge are separate. It reads active staff and owner status, company assignments, exact permissions, release, fence and policy. It checks the existing right to manage someone before a departure. The worker receives anonymous seats. Only visible warnings return. No new login, database function, grant, role, table or migration. The risk is losing a warning about a required approval. The real sign-in stays closed to this check.
