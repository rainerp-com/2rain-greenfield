# STEP-REQUIRED-1 — A move that does a step on a linked record goes live when that link is required

Status: BUILDING
CI tier: pending full
Lane 2026-12-26, `packet/STEP-REQUIRED-1` from `packet/BATCH-277` 13bc904ac. Critical: `release-verification-service.ts`. No migration, permission, role, account or tax rule. Finding: TASKS-RENTAL F2. Trades: deliveries of a hirer, repair visits.

## Traced
- **Hand over, take back.** The go-live check makes a job and, because the link is required, a hire. `booking_linked_state` (last text 0347) asks the database for the right to read hires. A type that is new in this change gets its rights only when it goes live, so the database refuses the checking person: `booking.endpointUnavailable`, read as `unavailable`. With a hire type that was live before, the same check passes.
- **Move.** With a required link the linked record stands in its first stage, so the step can run, and the review rightly gives a token. The check only knew "link empty".
- **Make, bill, set a field, clock.** Never run by the check; no token. Right as it is.

## Reused
The scenario, the verifier's own records (required fields, links of their own, numbers, hidden fields), the review, `stepOutcome`, the cleanup.

## New
1. `linked-step-witness.ts`: for each step ONE right answer, worked out from facts the check reads itself: does the link name a record, may the checking person read that type in the database, in which stage does a new record stand, does its move need an approval. Any other answer stops the go-live, `unavailable` with the right in hand too.
2. No ordinary grant and no review through another channel: asked first and exactly as before, for every design.
3. A token is right only when every step is a move that can run on the new record, and then names exactly that step, record, revision and outcome. The check never uses it. In every other case a token stops the go-live, as before.
4. A list with a company rule whose rules were not asked (only the check does that) gives no token.
5. Two required links that need each other, and a required link to a type only the system writes, cannot be checked (and the first can never be filled). They are refused when the change is saved, before anybody approves: which link, on which type, what to do.
6. The refusal at go-live names the action, the step, the link and the type.

## Doors and functions that change
`#linkedStepWitness` (release-verification-service), `#reviewMove` (gateway, point 4), `applyCustomizationPatches` (point 5, new changes only; a stored one replays as it was).

## Where it meets the neighbours
LINK-SET-LATER-S3 and LOST-SAYS-1 change linked steps themselves. A new outcome of a review line needs its right answer in `linked-step-witness.ts`; without one the go-live stops.

## Questions
None.
