# BOOKING-SLOT-2 — Critical review (Mythos, read-only)

Reviewed tip `f5eec71dd`.

**FIX** — one small production defect (a false sentence in the approval preview, one-line fix); everything else I checked is clean or a nit. I read the code and both CI runs but ran no tests myself.

## Production defect

**1. The preview says a 0-day role "cannot be recorded late", but the engine allows same-day back-dating.** `packages/customization/src/render.ts:267-269`

- **What the approver reads:** for `maxBackdateDays` 0 (the default for every tracked role), "It is recorded as it happens; it cannot be recorded late."
- **What the engine does:** `db/migrations/0059_booking_fulfilment.sql:218-221` refuses only when the calendar-date difference in the business zone is greater than `days`. With 0, any earlier time on the same date passes if a reason is given.
- **Scenario:** a default tracked role. At 16:55 someone records, through the API or assistant with a person's yes, a hand-over effective 08:05 that day with a reason. It is accepted, and billing from possession bills from 08:05. The person who approved the Customize change was told this could not happen.
- **Fix:** reword the 0 case to something like "It can be recorded later the same day, with a reason; not on a later day." Add one Postgres assertion for a 0-day role; the tracked test only covers 1 day.

## Silent-harm checklist (no defect found)

- **Person confirms every hand-over and return:** holds at three layers.
  - Authoring: `booking-slot.ts:971` writes `humanRequired` for everything but Hold.
  - Executor: `booking-capability-executor.ts:257-273` refuses without a verified grant and a human; workflows pass a null grant.
  - SQL: `0126_booking_exact_sets.sql:38, 94-108` refuses a non-Hold command that is not `humanRequired`, and consumes a grant bound to the exact input and request key. A replay returns the prior receipt.
- **Bare button:** unit fulfilment operations are skipped at `surface-contract.ts:737-744`.
- **Wrong booking, unit or company:** the booking is found by owner record, owner type, slot ID and resource type (`0126:42-48`); company comes from the owner record.
- **State machine (engine, unchanged):**
  - Start twice is `booking.invalidStart`.
  - Return before Start is `booking.invalidState` (`0088_booking_class_reservation.sql:513`).
  - Return twice is `booking.closed`.
  - Cancel while out is `booking.invalidState`.
- **Back-dating:** a future time and a time past the bound are refused, and a missing or blank reason is refused. The bound is read from the booking's stored binding. The only issue is defect 1.
- **Billing:** a scheduled role is `booking.trackedSlotRequired`; there is one engagement per booking, with legs from that booking's own unvoided use facts.
- **Steward permission:**
  - Minted once per owner, as `transition` on the owner.
  - Policy bindings are keyed by permission ID, not by action and resource, so holding another `transition` on the owner does not confer it.
  - Start and Return do not require it; only `correctActuals` and `recordExisting` do, and no member authors those.
  - A pre-existing ID is refused (`stewardTaken`); a later role verifies it is active, a `transition`, and on the same resource (`stewardChanged`).
- **v1/v2 replay:** by inspection the v2 path writes the same three operations and Tasks, and the revision domain is unchanged. See nit (a).
- **Block:** not copied to a second role and still retirable (unit test plus control).
- **`custom_booking_<hex>` IDs:** bound by `customPermissionBindings`; 96 bits of digest.
- **Class bridge and replay:** the refusal fires only for a unit operation on the class type itself, and the replay regex is anchored on the final parenthesised ID.

## Mechanical checks

- **Company filter and pooled connections:** no production database code is in the diff (web copy and `packages/customization` only).
- **Shard 64:** it does not exist at this tip. The highest shard is 60, the reserved set is `{postgres-55}`, and the packet adds none. Shard 60 is now 470 of 480 s.
- **`test:unit` order:** equals `reachability-producers.ts` (101 = 101, same order, all files on disk listed).
- **`CI tier: pending`:** none in this packet or its design records. `docs/execution/packets/X21-S1-COST-OBJECT.md:4` contains "CI tier: pending full." but it is already on main.
- **Full CI 47743529929:** success on `72b69c79d`; the tip `f5eec71dd` adds only the record.
- **Controls run 47743535543:** all ten jobs plus the re-pointed slice-1 control are green. The run's head SHA is main's (dispatched from main); the job names exist only in the branch's file. I did not open the job logs or the files run 47743532735.
- **Controls:** each mutation reaches the named assertion for the stated reason, by reading.

## Nits (not blocking)

- **a. No v2 replay test remains.** Every helper now drafts v3 and strips down to v1, and the only recorded fixture is v1. Claim 1's "existing replay tests green" covers v1 only; add a recorded v2 patch.
- **b. Hand over and Return are never pressed in a test.** `test/postgres/booking-slot-tracked.test.ts` invokes the operations directly and only checks which labels render. The Task path reads as generic and Cancel uses the same shape, so this is a gap, not a defect.
- **c. The `booking-slot-steward-changed` control kills only the action check.** The resource and active checks have no killing test.
- **d. Change hours while handed over is unguarded and untested.** The engine has no state check (`0126:226-229`), and this packet puts `changeInterval` on tracked roles. It is person-confirmed and has no page Task yet; I did not trace the effect on the diary. Test it before the Change hours Task lands.
- **e. `maxBackdateDays` is accepted on a scheduled role** (`booking-slot.ts:533`), where it does nothing but is permanent in the slot revision.
- **f. Wrong verb in a refusal.** `bookingReview`'s refusal says "cannot be confirmed here" for hand-over and return too (`apps/web/src/booking-task.ts`).
- **g. Design drift not recorded.**
  - The operation ID is `_change_interval`, not the design's `<verb>`.
  - Design §12's "class member type also a named-unit resource, tested in slice 2" is neither tested nor in Owed.
  - The assistant route the Decisions cite for earlier times has no test.
- **h. Stale comment.** The `ci.yml` note for shard 60 still says 310 s.
- **i. Owner wording question.** `ai-draft-kinds.ts:194` tells the drafter booking may happen at "quote, order or contract". No code books at quote, but if "never at quote" means quote is not an allowed moment, this sentence and design §11.3 contradict the ruling.
