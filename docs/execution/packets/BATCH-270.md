# BATCH-270 — thirteen accepted pieces joined, and the crossings between them

Status: BUILDING (the join review's three points are repaired; gates are running)
CI tier: pending full
Branch `packet/BATCH-270` from `origin/main` `e0a729090`. Integrator lane: no new feature.

## The join review of 50bda0f31 (REVISE), answered
Tests first, red (`8ff7052cc`, `test/postgres/batch-270-joined.test.ts`), then one commit for each repair.
- **B1** `8fd3dfc4a`: who reads a shared record by a tick alone sees in "Changes" only the links in `sharedRecordRelationIds`, on the record and on its lines; every other link is "left out". Control `b270-tick-shows-link-in-changes`.
- **B2** `7bccdeceb`: who sees only own records of the work, its lines, the charges, or of the customers themselves, does not hold `CREDIT_AMOUNTS`. The review, the refusal, the let-through and the edit of a line say the limit is reached, without an amount or a name; an amount that is not filled in names no colleague's record. The limit still counts everything and refuses. The customers are this lane's addition: the figures name the customer. Control `b270-limit-tells-colleagues-money`.
- **B3** `b61e60498`: who sees only own records of the type gets `notAllowed` before anything is counted, in the list's notice and at the press, and reads why. A denied record is left out as "refused" and the press goes on. Who may not see the number is told no first and last one. Controls `b270-numbers-count-others-records`, `b270-denied-record-ends-the-press`, `b270-offer-tells-hidden-number`.
- **An emptied credit limit** `d19959a4a`: `limitsEmptiedOf` is read where the documents are made and becomes a change of the limit field, by "Automatic"; who may not read the field sees "left out". Its own sentence is not printed. Control `b270-emptied-limit-untold`; `history-unreadable-field-left-out` now stops this test too.
