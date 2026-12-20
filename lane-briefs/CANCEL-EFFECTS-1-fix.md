FIX LANE CANCEL-EFFECTS-1. Continue branch packet/CANCEL-EFFECTS-1 from its current tip (git fetch origin; git switch packet/CANCEL-EFFECTS-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/CANCEL-EFFECTS-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final):
 1. THE STOP IS DECIDED: option (a), refusal on every route, is this packet. Option (b), a reviewed cancel of the bookings on a person's own press, is the next packet (CANCEL-EFFECTS-2; note the lock-order danger in the record). Option (c), the move cancelling bookings by itself, is never to be built. Set the status line to BUILT.
 2. FIRST merge origin/claude/batch-246b into your branch (it already contains MOVE-KIND-1 and RESOURCE-ALLOCATION-1). Renumber: reader rung 139 or the next free, next free migration after the batch's, a new shard for each of your new PostgreSQL files, within 480 s.
 3. ONE rule, not two: requireBookingsReleased (migration 0196, already on main) and your check become one read, one refusal code and one sentence, with both triggers kept (a move out of a limited role's states; a move marked as cancelling). 0196 is on main: never edit it; if the shared read needs another definer, add a new migration that keeps the read-committed and null-tenant guards. Do not weaken any RESOURCE-ALLOCATION-1 test or control.
 4. Customer link (blocking finding 1): refuse, at apply and compile, a customer decision on a move marked as cancelling, or one that takes the record out of a released booking role's states, while the type has a booking role. The lane HOLD-WRITERS-1 is adding its own clauses to customerDecisionRefusal and replacing platform.contact_decision_edge in a new migration at the same time: keep yours a separate small clause in TypeScript, do NOT replace that SQL function, and list the SQL mirror as owed at integration.
 5. Blocking finding 2: the person sees the sentence in the app; prove it with a page-level test, for the press and for the approved request.
 6. Make the owner's sentences true: a role without a state limit must not be bookable on a cancelled record (default the hold and confirm tasks away from states reached only by cancelling moves); an existing limit that names such a state is refused in the draft as well as in apply, with a way forward. Check whether a line table can own a booking role; if it can, the read includes it, with a test.
 7. Someone who may not see bookings learns only that an open booking blocks the move, not which role: use the neutral sentence for them.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE be52891be

# CANCEL-EFFECTS-1 — independent Critical review

Subject: `origin/packet/CANCEL-EFFECTS-1` at `be52891be`, `git diff d6c05f6cb..be52891be`.
Method: read-only (`git show` / `git diff` / `git grep` in `~/2rain-fix242`). Nothing was run: no tests, no pnpm, no app.
All file:line references are at `be52891be` unless a branch is named.

## Summary

The core of the packet is sound: the check sits in the one function every TypeScript state writer calls, the read takes no locks (so no new deadlock), and a booking racing the move is serialized by the owner row lock.

Two things block:

1. A customer's Accept/Decline on a link bypasses the check completely.
2. In the web app, the person who presses the refused move does not see the sentence; they see the generic "refused for a reason this application cannot yet present" message.

Both have small fixes that need no migration. One further item, the owner's sentence, is false in three stated cases and should be corrected in the same round.

On the STOP: the lane's claim is true. Recommend (a) now, (b) as the next packet, never (c).

---

## Blocking findings

### B1. A customer's Decline (or Accept) on a link cancels the record with its bookings open

**Scenario.** A rental quote has a customer Decide link. The business holds a van at quote and confirms it. The owner ticks "This move cancels the record" on Decline. The customer presses Decline on the link. The quote goes to Declined; the van booking stays confirmed and keeps its capacity, with no refusal.

**Evidence.**
- `platform.contact_decide` does its own UPDATE of the state column (`db/migrations/0127_customer_link_decisions.sql:252-258`) and never calls `assertRecordStateMove`. The writer census lists it as a separate state writer (`test/architecture/record-state-writers.test.ts:211-216`).
- It runs as `north_star_contact`, which has no EXECUTE on `booking_owner_open`; 0184 grants only `north_star_runtime` and `north_star_module_runtime` (`db/migrations/0184_booking_owner_open.sql:36-37`).
- Admission does not refuse a marked move:
  - `customerDecisionRefusal` refuses approval, argument fields, linked steps, guard rules, engines and workflow triggers, but never `transition.meaning` (`packages/compiler/src/documents.ts:364-391`).
  - The SQL re-read `contact_decision_edge` checks `move ?| ARRAY['approval','argumentFields']` only (`0127:111`).
- Only the decision operation's own `booking` key is refused (`documents.ts:348-355`), so the record type may still own booking roles.
- Nothing in `packages/customization/src/apply/move-meaning.ts` refuses marking a move that a decide link names (no reference to customer links in that file).

**Consequence.** Claim 1 ("on every route that writes the state") and the header comment of `cancel-effects.ts:5-9` are false for this route. This is exactly the half-applied cancellation the packet exists to prevent.

**Smallest fix (no migration).**
- In `customerDecisionRefusal`, refuse a decide link whose approve or decline transition has `meaning === 'cancels'`. This is the precedent LINKED-STEP used at `documents.ts:366-368`, also compile-only.
- Give the mirror refusal in Customize when the owner marks a move a decide link names, with a plain sentence.
- Add one control: the mutant drops the refusal; the kill is a compile of a decide link on a marked move.
- Correct the record's claim 1 to list the route as refused at compile.

**Related, outside this diff.** RESOURCE-ALLOCATION-1 on `origin/claude/batch-246b` (migration 0196) has the same hole: the batch leaves `contact_decide`, `customerDecisionRefusal` and the census entry for 0127 unchanged, so its refusal is not run on a customer's decision either. MOVE-KIND-1's stock-hold release on a customer's Decline is also not run by `contact_decide`; I did not confirm whether a compile rule already refuses that pairing.

### B2. The person pressing the move in the app does not see the refusal sentence

**Scenario.** A dispatcher presses Drop on a visit with a held booking. The page says, in effect, "The provider refused this operation for a reason this application cannot yet present in plain language", with the code `MODULE_MOVE_CANCEL_BOOKINGS_OPEN`. Nothing tells them to cancel the booking first.

**Evidence.**
- The page shows a move refusal's own sentence only for `MODULE_TRANSITION_GUARD_REFUSED` (`apps/web/src/validation-refusal.ts:53-66`, used at `apps/web/src/surface-runtime.ts:4196`).
- When `moveRefusalOf` returns nothing, the handler goes on to the ledger sentence and then the general mapping (`surface-runtime.ts:4196-4214`); I did not read past the ledger branch.
- Every other `ModuleRuntimeInterpreterError` code maps to `OPERATION_REFUSED` (`apps/web/src/gateway-error-codes.ts:166-203`), whose text is the generic one (`apps/web/src/message-catalog.ts:425-428`).
- The diff touches no file under `apps/web`.
- The new code was added to one switch only (`packages/postgres-provider/src/linked-step-runner.ts:424`), so the sentence does pass through a linked step.

**Consequence.** `CANCEL_EFFECT_SENTENCES.bookingsOpen` is documented as "The refusal a person sees, on every route" (`cancel-effects.ts:57`), and it is the whole user-facing effect of this packet. The record's "Test it yourself" step 2 proves the sentence only at the PostgreSQL layer. I could not run the app; this is from reading.

**Smallest fix.** Admit `MODULE_MOVE_CANCEL_BOOKINGS_OPEN` in `moveRefusalOf` (widen the code type), with one web unit case. The sentence names roles and states only, as the guard sentence rule already allows.

---

## Should fix in the same round (not blocking alone)

### M1. The owner's sentence "a cancelled record never keeps a booking" is false in two cases, possibly three

Sentence: `packages/canonical-model/src/cancel-effects.ts:66-67`, shown beside the checkbox via `packages/customization/src/apply/move-meaning.ts:39`.

1. **Customer link** (B1), until fixed.
2. **Held again after cancelling.** A role with no state limit can be held on the cancelled record afterwards. The record admits this in its follow-ups, and `bookingStatesSentence` says so on the booking card, but the owner's sentence beside the checkbox says "never".
3. **Bookings owned by the record's lines (if a line table can own a role; I did not confirm that Customize or compile allows it).** The read keys on the moving record only (`0184:29`), and `owns` looks at `move.entityId` only (`record-state-move.ts:221-227`). A line table's own move cannot be marked (`moveMeaningProblem`, `packages/canonical-model/src/line-stock.ts:230-250`). So an order whose equipment lines each own a booking is cancelled by the header's Cancel with every line booking still open. The engine is written for owners with parents (`booking_lock_endpoints` locks owning ancestors; first defined in `db/migrations/0056_booking_lock_order.sql`, later bodies not re-read).

**Smallest fix.** Reword to what is true, for example: "…the move is refused while this record itself has an open booking. Bookings on its lines are not checked yet, and a role with no state limit can still be booked after cancelling." Add line bookings to the `notYet` list. Reading line bookings is a follow-up: the header lock already serializes them, because `booking_apply` locks ancestors.

### M2. Existing limits and draft/apply disagree (item 4)

- **New choices: holds.** The form drops the state (`packages/customization/src/booking-states.ts:201-205`), draft refuses it by name (`:276-285`), apply refuses it (`:405-410`).
- **Existing binding: does not hold.** If a role's limit already names Dropped and the owner later marks Drop as cancelling, the limit stays in force and the role can still be held in Dropped. Nothing at marking time (`move-meaning.ts`) or compile time says so.
- **Draft and apply disagree for that case.** `t.states` keeps a state the existing limit names (`:203-204`), so `draftBookingStates` accepts it (`:273`) and emits open-then-limit in one change (`:301`); `applyBookingStates` then refuses the new limit as `unknownState` (`:405-410`). The owner who edits such a limit and leaves the state ticked gets a draft the apply step rejects.

**Smallest fix.** When marking a move, name any role whose limit includes a state that becomes cancelled-only (refuse, or state it in the change sentences). Make draft refuse what apply refuses.

Low, same area: `cancelledOnlyStates` (`:133-141`) counts every transition of the machine, including ones whose only operation is retired. It errs toward offering the state.

### M3. The definer fails open where the batch's sibling fails closed

`booking_owner_open` (`db/migrations/0184_booking_owner_open.sql:22-35`):
- **No isolation guard.** Under REPEATABLE READ the snapshot would predate a hold that committed while the move waited for the row lock, and the read would return `[]`. The batch's `booking_release_due` raises there (`origin/claude/batch-246b:db/migrations/0196_booking_release_guard.sql`, "booking.releaseNeedsReadCommitted"); `booking_apply` raises too (`0141:68`).
- **No null-tenant guard.** A NULL trusted tenant or environment makes the row comparison NULL, so `[]` is returned and the move passes. 0196 raises `booking.endpointUnavailable`.

I found no state writer that opens above READ COMMITTED, so this is hardening, not a live defect. Smallest fix: add both guards while the migration is being renumbered anyway.

---

## Item-by-item

### 1. Routes

| Route | Passes the check? | Evidence |
|---|---|---|
| By-hand press | Yes | `transitionRecordState` calls `assertRecordStateMove` after its UPDATE, same transaction (`module-runtime-interpreter.ts:8106-8152`) |
| Approved request, pressed afterwards | Yes, same writer | The booking check runs before the approval check (`record-state-move.ts:123`, before `:124-151`) |
| Linked move | Yes, same writer; B's sentence reaches A's refusal as `rule` | `linked-step-runner.ts:413-425`, `:867-872` |
| Workflow | Yes, by construction: the only caller of `transitionRecordState` is `module-runtime-interpreter.ts:7105` | PostgreSQL evidence: none |
| Capability on a marked edge | Yes, when an active generic move on the same edge is marked | `cancellingMove`, `record-state-move.ts:160-179` |
| `platform.contact_decide` | **No. It bypasses the check.** | B1 |

Capability gap (Low): `cancels` compiles only onto `transitionStateEffect` operations (`packages/compiler/src/projections.ts:1498`). A marked transition whose generic operation is retired, moved only by a capability, is not checked. I did not confirm whether Customize can produce that state.

Other SQL state writers in the census (0117 hosted card, 0079/0095/0102/0154 ledger post) move first-party machines. I did not check whether an owner can mark their edges.

### 2. Races, locks, scope, disclosure

- **Booking created or confirmed during the move.** Serialized. `booking_apply` locks the owner row FOR UPDATE before it writes (`0141:118-119` via `booking_lock_endpoints`; 0141's header, lines 11-13, says the same; I read the 0056 body, not the later replacement). The generic move's UPDATE holds that row before the read (`module-runtime-interpreter.ts:8125-8136`).
  - Booking commits first: the read's fresh statement snapshot sees it.
  - Move commits first: `booking_apply` meets `booking.staleOwnerRevision` (`0141:155-157`).
  - Kits take `booking_lock_kit_endpoints` (`0141:339`).
- **Lapsing hold.** A hold past its deadline does not block (`0184:35`). It cannot be confirmed later: `booking_apply` expires it at a decision time at or after now (`0141:168-171`). A hold with deadline between now and the diary's decision floor blocks, which is the conservative direction.
- **Lock order and deadlocks.** The read is a plain SELECT and takes no row locks, so it adds no lock edge. No new deadlock with `booking_apply`.
- **Tenant, environment.** Trusted settings (`0184:29-30`). Fails open on NULL (M3).
- **Company.** Not filtered. Acceptable: the caller's UPDATE already matched the row under its company clause, and the record id is a uuid.
- **Permission.** None, by design. The refusal reveals, to someone who can press the move but may lack the booking read, that a role has a booking and its state. It never reveals the resource, interval or party (`0184:25`). Through a linked step, a person pressing A's move learns this about B, which they may not be able to read. Low; owner ruling below.
- **Ordering disclosure.** The booking check runs before the approval check, so a person with no approval learns about open bookings before being told an approval is needed. Low.
- **`noShow`.** Not counted as open. A tracked no-show booking could be started again in the 0059 body (`db/migrations/0059_booking_fulfilment.sql:435`; not verified against the current body), and Start has no state limit, so a cancelled record could later hold an in-use booking. Low.

### 3. Can the refusal trap a record?

- **Booking in use.** No. The sentence says to return it (`cancel-effects.ts:63`). In-use exists only where the role has fulfilment operations.
- **Booking the person may not cancel.** The person is stuck, not the record: someone with Cancel permission must act first. The sentence does not say who. Acceptable under (a); it is the main cost of (a).
- **Retired role, two cases.** I did not confirm a role can be retired while a booking is live.
  - Every role of the type retired: `owns` is false (`record-state-move.ts:221-227`), the read is skipped, and the move passes with the booking open. Fail open.
  - A retired role beside an active one: the read still returns the retired slot's booking, the move is refused, and no Cancel task exists. A confirmed booking then traps the record. If retirement with live bookings is possible, this needs the retire step to refuse.
- **Owner record cannot be reached.** The read is keyed by the moving record itself, so there is no unreachable-owner case for its own bookings. Line-owned bookings are not read at all (M1).
- **Linked step whose target refuses.** A's whole move rolls back with B's sentence (`linked-step-runner.ts:867-872`). A waits until B's booking is cancelled. Not permanent.
- **Approved request.** The refusal rolls back the consumption of the decision with the transaction. I did not verify the decision stays valid after the booking is cancelled (whether cancelling a booking changes the version the approval is bound to).

### 4. Owner's sentences

See M1 and M2. "Not offered to book in" holds in draft and apply for new choices; it does not hold for an existing binding that already names the state. The `notYet` list is accurate for what it names; it omits line-owned bookings and re-holding.

### 5. Rung, compile, load, controls, split, shard

- **Rung.** Compile and load agree. The floor is declared when any non-retired machine has a marked transition (`cancel-effects.ts:35-41`, `document-posting-engines.ts:189-190`), a superset of the operations that compile `cancels`. Load admits the key only as literal `true` (`semantic-operation-gateway.ts:3224`, `:3236-3241`). Rung 131 is free on this base and taken on the batch (item 7).
- **Controls.** The five entries are genuine mutants with matching kills, read against the tests they name. Gaps, none of them a false control:
  - No control for the literal-true admission.
  - No PostgreSQL case for in-use, lapsed hold, approved request, linked, workflow or capability routes. In-use has unit evidence only.
  - No concurrency case.
  - No web case (B2).
- **Split.** All six subtests are present, three per file, with the same names. Assertion count is 38 across the two parts against 37 before. No evidence file other than the re-pointed MOVE-KIND-1 entry names `test/postgres/move-kind.test.ts`. I did not diff each moved subtest body line by line.
- **Shard.** Confirmed over budget, and worse on the batch (item 7). New shards are owed.

### 6. The STOP

**Is the claim true?** Yes.
- `booking_apply` requires a matching, unconsumed grant for every command but hold, and for every command on the WORKFLOW channel (`0141:142-148`).
- The booking executor attests only after verifying a person's confirmation grant and resolving an approving human, WORKFLOW included (`packages/postgres-provider/src/booking-capability-executor.ts:471-490`).
- The linked-step runner attests only from the person's reviewed page, UI channel only (`linked-step-runner.ts:27-36`, `:44`, `:640-700`).

One nuance: the approved-request press is itself a person's press, so (b) could reach it later. Today a linked step is refused on a move that also needs an approval, so it is still new work.

**Options.**

- **(a) Refusal everywhere (built).** No new authority, one rule on every route. Cost: an extra manual step, and a person without Cancel permission must fetch someone. It matches what RESOURCE-ALLOCATION-1 already does on the batch.
- **(b) Reviewed cancel on a person's own press, refusal elsewhere.** Reuses the linked-step pattern exactly: the review page lists each booking, the person confirms, one grant per Cancel, consumed in the move's transaction, and the person's own Cancel permission is still checked by `booking_apply`. Conditions:
  - In-use bookings still refuse.
  - The refusal stays as the backstop on every route.
  - The cancels must run before the record's UPDATE (lock order, below).
- **(c) Booking engine cancels by the move.** Changes `booking_apply`'s grant rule in a migration. A workflow, the assistant or a linked move would then free confirmed capacity with no person having seen it, and without the per-person Cancel permission. It also edits the function the batch's 0196/0197 work sits beside.

**Recommendation: (a) now, (b) as the next packet, not (c).**
- (a) is safe, already built, and consistent with the batch.
- (b) removes the manual step for the common case without inventing authority.
- (c) trades the booking engine's one hard rule (a person reviewed each non-hold command) for convenience on exactly the routes where nobody is looking.

**Main danger of the recommended path.**
- For (a): people get stuck behind bookings they may not cancel, and the route gaps (B1, lines, re-hold) make the "never" promise untrue unless the sentence is corrected.
- For (b): lock order. `booking_apply` locks diaries, then the owner row (`0141:108`, `:118`). A cancel issued after the move's UPDATE holds the owner row first and inverts that order against any concurrent booking command on the same record. PostgreSQL detects the deadlock and one side fails into the existing retry path, so it is a reliability cost, not corruption. Cancel first, then move.

### 7. Merge hazards with `origin/claude/batch-246b` (`816ec676e`)

The batch already contains the base `d6c05f6cb`.

- **The same rule exists twice.** The batch carries RESOURCE-ALLOCATION-1: `north_star_internal.booking_release_due` (migration 0196) and `requireBookingsReleased` in `assertRecordStateMove`, refusing a move out of a limited role's states while its booking is live. After a merge, a marked move out of a released role's states runs two reads and can refuse with two different codes and sentences:
  - batch: `MODULE_OPERATION_PRECONDITION_REFUSED` / `bookingReleaseRequired`
  - this packet: `MODULE_MOVE_CANCEL_BOOKINGS_OPEN`

  Unify at integration: one definer, one code, one sentence, with the read-committed and null guards. Owner ruling below.
- **Reader rung.** 131 is `BOOKING_RELEASE_OPERATION_READER` on the batch (`packages/canonical-model/src/booking.ts:77`). The batch runs to 138 (`document-posting.ts:618`); take 139 or later. The line-stock rungs are renumbered there too (136/137), so `reader-rungs.ts` and `document-posting-engines.ts` will conflict.
- **Migration.** 0184 is taken; the batch ends at 0202. Renumber to 0203 or later, and regenerate the schema snapshot on the batch (its snapshot differs by about 24,000 lines).
- **Shards.**
  - 111 on the batch is 255 s + 200 s = 455 s; adding `cancel-effects` at 90 s gives 545 s.
  - 112 on the batch is 90 + 240 + 120 = 450 s; with the split at 220 + 220 it gives 650 s.
  - Both new files need new shards; the batch uses up to 119.
- **Text conflicts.** Both sides edit:
  - `packages/postgres-provider/src/record-state-move.ts` (imports and the body of `assertRecordStateMove`)
  - `packages/customization/src/booking-states.ts` (the same two sentence lines, the target interface, `applyBookingStates`)
  - `packages/compiler/src/projections.ts`
  - `packages/runtime/src/semantic-operation-gateway.ts` (the exact-keys list)
  - `packages/customization/src/ai-draft-kinds.ts`
  - `package.json` and `test/helpers/reachability-producers.ts` (producer order must be followed)
  - `test/architecture/expected-red-live-target.test.ts` (`CLASSIFIED` is 1370 on the batch; this packet sets 1231)
- **Sentence clash.** The batch's release sentence replaces the "already booked stays booked" line that this packet appends to (`booking-states.ts:482`). The merged text must be rewritten by hand.

---

## What I did not check

- Nothing was executed. Every test count, timing and expected-red result in the record is taken as stated.
- The capability call sites: five of the seven call `assertRecordStateMove` before their UPDATE, with a comment saying the order's lock is already held (`fulfillment-lifecycle.ts:740`, `purchasing-order-lifecycle.ts:173`, `settlement-capability-executor.ts:1621` and `:1679`, `document-stock.ts:389`, `line-stock-draft.ts:154`). I did not read the lock statements themselves. If one of them takes no row lock before the check, a booking could commit between the read and the UPDATE; worth one look by the lane. `open-item-capability-executor.ts:1129` checks after its UPDATE.
- Workflow handling of the new refusal (retry, park, or fail) and what the workflow run shows.
- The split subtest bodies line by line, and the unit test bodies beyond their names and expected strings.
- Whether a booking role can be retired with a live booking, and whether a capability-only marked edge is reachable through Customize.
- Whether an approval decision survives the refuse / cancel booking / press again sequence.
- The batch-side hunks of `resolvedEffect`, the exact-keys list and `extendLifecycle` in detail, and the schema snapshot hunks.
- MOVE-KIND-1's stock-hold release on a customer's Decline (same writer as B1, different packet).
- Browser behaviour: B2 is from reading the web error mapping, not from a run.

## Owner rulings

1. **The STOP.** Recommended: (a) now, (b) next, never (c).
2. **Customer link.** Recommended: refuse a decide link on a cancelling move at compile and in Customize, for now. The alternative is to run the same refusal inside `contact_decide`: that replaces a Critical definer in a migration and shows the customer a refusal about staff bookings.
3. **Two refusals for one rule.** RESOURCE-ALLOCATION-1 (per role, opt-in) and CANCEL-EFFECTS-1 (per move, always). Recommended: keep both triggers but one read, one code and one sentence.
4. **Disclosure.** The refusal names role and state to someone who can press the move but may lack the booking read, including across a linked step. Recommended: accept; it names no resource, time or party.
5. **Bookings on the record's lines.** Check them in this rule (follow-up), or only say so in the sentence. Recommended: say so now, check them in the (b) packet.
