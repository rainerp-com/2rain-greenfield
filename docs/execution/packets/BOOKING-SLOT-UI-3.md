# BOOKING-SLOT-UI-3 — each business decides when a booking role may be booked

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48539545726

Tier Critical (bookings; migration `0138`, next contiguous on main — orchestrator renumbers). Design `docs/design-notes/BOOKING-SLOT-UI.md` slice 3 (§2.1 T5, §3.5, §3.6, §3.7). Base `origin/main` `931bf915`. Owner rule 2026-12-06: a rental books only at contract, never at quote (closes BOOKING-SLOT-UI-1 "Owed" line 1). Stops: none. Reader rung: `BOOKING_STATE_LIMIT_OPERATION_READER = 107` (operation family; `scripts/renumber-rungs.mjs` moves it at merge). PG shard 92.

## Claims

1. `limitBookingStates {slotId, revision, choices: {stateField, states} | null}` (hash domain `booking.states/v1`; a rule member, never in the role's revision) writes `anyPredicate` of state equalities on the role's Hold, Confirm and Change hours operations, never Cancel; `null` opens the limit and writes `true` back (bytes equal the unlimited release). One active limit per role; changing it drafts open + limit as one change.
2. Compiler (`bookingDeclarationProblem`): the only non-true booking precondition admitted is that shape, on a unit `booking.commitment/v1` hold/confirm/changeInterval, over the owner's active lifecycle field, listing states of that machine. A limit on Cancel, another field or an unknown state is refused (a retired/unknown state is also refused at normalization, `CANON_PREDICATE_VALUE_INVALID`).
3. Server enforcement (`0138`): `booking_apply` and `booking_apply_kit` (each member, at its own owner row) read the precondition from the pinned catalog and refuse `booking.ownerStateNotAllowed` after the receipt replay and after the owner revision check; any other non-true shape, or a field the storage target lacks, is `booking.unsupportedBinding` (never silently skipped). Applies to the API, the assistant, a stale page and exact sets alike.
4. State change after booking: the booking is kept (design §3.6); Cancel always works, Confirm/Change hours wait for an allowed state. The preview says so.
5. T5 (`firstStepGuardHolds`): a record-page Task whose step 1 runs on the page's own record is not offered while that precondition provably fails on the record; later steps are never evaluated; an unevaluable precondition keeps today's offer.
6. Customize: screen form per role (state checkboxes; "Allow booking in every state"), AI drafter kind with targets, preview "Equipment can be held, confirmed and moved only while a Visit is Contract. Cancel is always allowed." plus the keep sentence; refusal sentence "{Role} can be booked only while this {Owner} is {states}." in the record's state words.
7. Upgrade: no member, no precondition — every existing release behaves exactly as today until the owner sets a limit; replay case added. The rental walkthrough fixture (S13b) limits Unit and Truck to Reserved (its signed-contract state; the fixture has no state named "Contract").

## Decisions

- One list for Hold, Confirm and Change hours; Cancel never limited (design §6 Q4; the charter's "separately whether Confirm/Cancel follow" is settled by the design).
- The owner row is already locked `FOR UPDATE` by the endpoint lock (0059/0091) before the revision read; the state is read `FOR SHARE` again. S2 therefore adds no new guard: it is a regression test, no control.
- T5 fails open on an unevaluable precondition (server is the authority) so no shipped Task disappears (C4).
- A forged post of a Task T5 does not offer is refused by the page (`COMPOSITION_TASK_UNAVAILABLE`); the writer sentence is reached by the API/assistant (pinned in PG) and rendered by the page refusal table (unit).
- Exact-set roots no longer copy a member's precondition (`booking-set.ts`): the root stays `true`, members are checked in the kit writer.
- C3: no member retires a state; the compiler and normalization refuse. C6: a limit is refused while an active placed button targets the role's Hold/Confirm. C8: no member on main widens an existing role, so inheritance has nothing to inherit (noted, not built).
- Existing controls that mutate `booking_apply`/`booking_apply_kit` in 0126 now point at 0138 (14 entries in BOOKING-1, G19, X17-DISPATCH-S3, X20); CLASSIFIED 680 → 683.
- Drafter eval: dated exception for `limitBookingStates` (BS06 scored with a scripted model in the unit file; a live BUILD_CASES scorer is owed).
- Overlap with CUSTOMIZE-FORMS-2: both touch `customize-screen.ts`, `ai-draft-kinds.ts`, `ai-draft.ts`, `targets.ts`, `index.ts`, `rental-customize-discovery.test.ts`; textual only (different kinds). `addBookingSlotTasks` files untouched.

## Controls

`test/evidence/BOOKING-SLOT-UI-3.expected-red.json`: `booking-state-limit-enforced` (S1: writer reads state, ignores it → Quote held), `booking-state-limit-after-receipt` (S7: check before receipt → retry refused), `booking-state-limit-kit-members` (S8: kit checks root precondition → set held at Quote). Every bound parameter stays referenced.

## Gates

- Full CI on `fc9e1e185` (code `d8d5effe1`; record commits are docs only): the CI tier run above. Run 48501054142 on `d8d5effe1` had every PostgreSQL shard green; its two timeouts (a 90 s sandbox compile in the rental walkthrough, 1.7x slower than main on that runner; the customization-fields browser test) passed on the one re-run of failed jobs (attempt 2), but a partial re-run cannot satisfy Language coverage (reachability evidence is keyed by run and attempt), so a fresh full run was dispatched. The parallel run on `cb0c4caef` also failed shard 54 (`dispatch-exact-set`): its SQL fixture's catalog has no `precondition` key, which the kit plan carried as JSON null and the state check read as an unknown shape; fixed (JSON null is `true`), 14/14 locally. Run 48491963709 (`e399caa72`) was cancelled: a parallel full run on `cb0c4caef` showed four architecture reds (a predicate-kind dispatch in `booking.ts`, a compiled-field read in `booking-task.ts`), fixed by moving the shape reader into `predicate-kernel.ts` (`anyOfTextEqualities`, pinned signature extended) and the state words into `surface-composition.ts`. The first full run (48486788465 on `b93a73c1f`) failed the shard 1 schema check: the locally regenerated snapshot ordered the two `attest_booking_approval` overloads by the host collation; fixed to the pinned image's order (+30 -2 against main, as evidence run 48483675067 measured).
- Local: tsc, eslint, prettier, renumber-rungs `--check`, expected-red validate; unit `booking-slot-ui-states` 12/12, `customization-upgrade` 97/97, `rental-customize-discovery`, `customization-ai-draft-gates`, `expected-red-live-target`, `test-reachability` green; `repository-hygiene` green except the matrix-lock test (needs Docker; fails in this sandbox on main too). PostgreSQL `booking-slot-ui-states` (5 tests) and `-set` (1) green on apt PostgreSQL 16 via a local docker shim (from LIST-SEARCH-1, not committed); control `booking-state-limit-enforced` reproduced locally (killed, restored).
- Schema snapshot regenerated locally on that PostgreSQL 16 (the evidence artifact host is blocked from this lane): the diff is only `booking_apply`, `booking_apply_kit` and the new `booking_owner_state_allowed`; the fresh-tenant replay snapshot is unchanged. Evidence snapshots run 48483675067 (on `363f2502`) green; CI's schema step checks the committed file.
- Evidence controls: run 48483697346, green: each of the three killed with its declared reason and restored.

## Test it yourself

1. `node --import tsx --test test/unit/booking-slot-ui-states.test.ts` (about a minute).
2. `corepack pnpm dev`, Customize: build Equipment and Rental order with states Quote → Sent → Accepted → Reserved; "Each rental order books one equipment unit"; then under Pages, buttons: "When can Equipment be booked on a Rental order?", tick Reserved, Review. The change reads "Equipment can be held, confirmed and moved only while a Rental order is Reserved. Cancel is always allowed." Approve, Activate.
3. Open a Quote order: no Hold Equipment. Move it to Reserved: Hold Equipment appears. Hold, then move the order back: the booking stays; Cancel works.
4. With Docker: `node --import tsx --test test/postgres/booking-slot-ui-states.test.ts`.
