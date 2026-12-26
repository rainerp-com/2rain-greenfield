# STEP-REQUIRED-1 — A move that does a step on a linked record goes live when that link is required

Status: BUILDING
CI tier: pending full
Lane 2026-12-26, `packet/STEP-REQUIRED-1` from `packet/BATCH-277` 13bc904ac. Critical: `release-verification-service.ts`. No migration, permission, role, account or tax rule. Finding: TASKS-RENTAL F2. Trades: deliveries of a hirer, repair visits.

## Traced
- **Hand over, take back.** The go-live check makes a job and, because the link is required, a hire. `booking_linked_state` (last text 0347) asks the database for the right to read hires. A type that is new in this change gets its rights only when it goes live, so the database refuses the checking person: `booking.endpointUnavailable`, read as `unavailable`. With hires that were live before, the check passed.
- **The same with a booking role that is new on a type in use:** the right to press it is new, and the answer is `permission`.
- **Move.** With a required link the linked record stands in its first stage, so the step can run and the review rightly comes to a token. The check only knew "link empty".
- **Make, bill, set a field, clock.** Never run by the check, no token: right as it was.

## Claims
1. `linked-step-witness.ts`: for each step ONE right answer on a new record, from facts the check reads itself: the link the create was given, the database's rights of the checking person (the two questions of `booking_require_permission`), the first stage in the design, an approval of the linked move. Any other answer stops the go-live, `unavailable` with the right in hand too, and an outcome nobody named.
2. No ordinary grant and no review through another channel: asked first and as before, for every such move.
3. Before, any token stopped the go-live. Now one is right when every step is a move that can run on the new record, nobody's approval is missing and no company rule proposes a step; it must name exactly that step, record, revision and outcome, and the check never uses it. Every other token stops the go-live.
4. A list with a company rule whose rules were not asked (only the check does that) comes to no token, in the gateway.
5. Two required links that need each other (no first record could ever be made), and a required link to a type only the system writes (the check cannot make one), are refused when the change is saved, before anybody approves: the links, the types, and which to make optional. A recorded change is not asked again.
6. The refusal at go-live names the action, the type, the link and the linked type, the wrong and the right answer, and the way out.

## Decisions
- No right is given early and no database function is opened for the check: it expects the refusal it must get.
- A link that is filled by itself from another link is not among the values entered; the record the review names then has to be one the check made.
- A linked record that can go another way than the step's own (it stands in a stage that stops bookings from the start) may answer "let go" or "moved"; the token must agree with it.

## Where it meets the neighbours
LINK-SET-LATER-S3 and LOST-SAYS-1 change linked steps themselves. A new outcome of a review line needs its right answer in `linked-step-witness.ts`; without one the go-live stops.

## Controls (`test/evidence/STEP-REQUIRED-1.expected-red.json`)
Five, each run red here and restored: `step-required-silent-answer`, `step-required-token`, `step-required-token-names-record` (unit); `step-required-ordinary-grant`, `step-required-wrong-answer-stops` (PostgreSQL: the product is made wrong and the go-live stops with the sentence of claim 6). The ordinary-grant check of the go-live had no control before. No older control names a text that changed (`expected-red validate`, 8,080 entries).

## Tests
`linked-step-witness` (unit, 7): right and wrong answers, tokens, required links refused at save. `step-required` (PostgreSQL, 1): hires with a required customer and yard, the yard with a required figure and a number; hand over, take back, a job finished, a report made, a bill, a company rule on a required loader; later a delivery on hires already in use, and a new role "Lent machine" on jobs already in use. All live; nothing booked and no record left by the check; then the steps pressed: out, back, finished, written up.

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8)
Typecheck, eslint, prettier, `regen-shared --check`, `pack-postgres-shards --check`: green. Still running: the unit files, 27 PostgreSQL files of linked steps, the compiler, integration and architecture tests; counts follow.

## Not verified
Hosted CI; the real sign-in; a click. A field hidden from a role was not put in the database test: the check reads as nobody's role, so it plays no part. The bill step is live, but no visit was billed in the new test (`step-actions` bills by the same step). The refusal of a link to a type only the system writes is tested when it is saved, not at a go-live.

## Filed
None.

## Test it yourself
1. Customize: a type "Deliveries" with a required link to a hire that has a booked machine; its action "Delivered" also does "Hand over". Send the types and the step in one change, approve, activate: it is live.
2. Make a delivery for a hire without a booking and press "Delivered": the page says why, and offers no yes. Book and confirm a machine, wait for its hour, press again: the machine is out.
3. Two new types with a required link to each other: saving says which links, and to make one optional.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/step-required.test.ts` (5 minutes).
