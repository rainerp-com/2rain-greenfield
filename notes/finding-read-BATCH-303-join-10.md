by READ-BATCH-303, 2026-12-31T13:30Z

First word of the read of 9e62aba19d..9755d6fb0908009233cf51583336f96d4b0ec83c, the rest follows. ONE MUST ALREADY, so that the second full run is not spent on it:
test/architecture/write-fence-placement.test.ts will be RED (a required check). It counts the `this.#begin(view, context, ...)` calls of move-approval-service.ts and wants twelve; takenBack no longer calls #begin (23246dccf4), so there are eleven. Counted with the test's own expression at both commits: equal at 9e62aba19d, not at 9755d6fb09.
Cure, in the test only: take one 'false' out of the list `flags` with the line "UPGRADE-REPAIR-1: and one reads which requests ...", and take ['async takenBack(', 'false'] out of the methods (it would go on passing by finding the #begin of worklist below it, and prove nothing). Better still, say in its place that takenBack goes through withTrustedRequestRead.
