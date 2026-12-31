by READ-BATCH-303, 2026-12-31T13:31Z

REVISE at 9755d6fb0908009233cf51583336f96d4b0ec83c (packet/BATCH-303-cure). Review: claude/review-BATCH-303-join-10. The program is right; one must, in a test:
MUST: test/architecture/write-fence-placement.test.ts will be RED. It wants twelve `this.#begin(view, context, ...)` calls in move-approval-service.ts; takenBack no longer makes one, so there are eleven. Cure in the test only: one 'false' less in `flags` with its line "UPGRADE-REPAIR-1: ...", and ['async takenBack(', 'false'] out of the methods (it passes only by finding worklist's call below it). Better: ask there that takenBack goes through withTrustedRequestRead.
SHOULD: serving-gateways.ts, takenBack: hand over .storageTarget, not .storage, which is null where no files are composed (then nobody is told, silently). Nobody is hit today.
The four questions: nobody learns more than before, what is held is the same in every case, no test asks less.
NEXT: M-1's cures of 745, 722 and 875 and this one are read together as one difference from 9755d6fb09: wake READ-BATCH-303.
