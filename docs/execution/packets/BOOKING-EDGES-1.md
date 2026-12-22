# BOOKING-EDGES-1 — A booking follows its order in plain sight, says what is not free, and a unit two records hold waits for both

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BOOKING-EDGES-1` from `packet/BATCH-253`, with `claude/older-controls-254` and `packet/THREE-IN-ONE-1`. Critical by path: migration 0237 (provisional). No permission, grant, table, Customize change kind, AI exception or dependency added.

## Start
- **Exists, reused:** linked steps between moves; "Rule on an action" (`guardMove`), which only refuses, also when nothing is linked; blocked states of a bookable type; the availability read; the `addBookingSlotTasks` setting of a role; the read of an owner's open bookings (0205).
- **Missing:** nobody asked who else holds a unit; a rule could not warn, pass an empty link or look at bookings; Hold asked for the hours again; the list offered every unit; a billed line showed the agreed start.
- **Built:** two existing change kinds widened (`guardMove`, `addBookingSlotTasks`), in the form and for the assistant; the rest needs no setting.

## Claims
1. **Both let go.** A record between its "take in" and "give back" moves holds the record it links to. While another holds it, one record's step finishes that record only, and the unit's own move by hand is refused, under the row lock, on every route. The holder is named only to a person who may read it. A type with no "give back" move never holds.
2. **N8.** Per action the owner chooses refuse or warn, on (a) the linked record's stage, where a record that links to none is not affected, or (b) this record's own bookings (held, confirmed, out). Refusing is the state writer's, in the move's transaction. A warning stands on the confirmation, also when the move is made by another record's linked step.
3. **N3.** The owner names two date-and-time fields of the booking record. Hold starts from them; other hours are compared in the review; a later change of the dates is said on the page with both. No booking is moved.
4. **N7.** The list separates what is not free for the hours shown, with the reason, as the engine answers it. Chosen all the same, the review says it will be refused, and the engine refuses it.
5. **N5.** The review of Generate charges shows hand-over and return, with the agreed time beside them where they differ. The amount is untouched.
6. **C1.** No two boxes of the role screen read the same. **C2.** A used code: `"SKU" already has this value on another record, which may be archived. Enter a different one.`, beside the field.

## Rental-day gaps
| Gap | State | Shown by |
|---|---|---|
| N3, N7, N8, C2, the two-job unit | closed | `three-in-one-service` (clicked) and the three `booking-edges-*` files |
| N5 | closed in the review of Generate charges; **not** on the invoice line itself | `three-in-one-rental` (clicked), `billing-binding-possession` |
| C1 | closed | `three-in-one-setup` (unit, the function the screen calls) |

## Left, listed
- The invoice line stores no period text. RATE-CARD-1 writes a reason there; the period belongs in the same field after the join.
- The page has no "Change hours" button: to follow new dates a person cancels and holds again.
- A date without a time cannot be a booking's start or end.
- A warning is worked out when the confirmation is shown; a booking made between that and Confirm is not warned of. Choose refuse where that matters.
- A unit sent in by hand is held by nobody: the last record to let go frees it.
- A rule on an action can be added, not removed (as before).
- More than 160 units, or a person without the availability read: the page says it could not check which are free; the engine still refuses.
- A unit booked for hire still looks like free stock to a sale, and one order carries one hand-over (THREE-IN-ONE-1 review): not in this brief.

## Join notes
- Migration 0237 replaces 0205's `booking_move_open` body (same name, arguments and grants; `open` and `named` unchanged, `booked` added). Two CANCEL-EFFECTS-1 controls now point at 0237. `db/schema.snapshot.json`: that one definition.
- Reader rungs 145 (surface, `periodFrom`) and 147 (operation, `conditions`) are provisional; RATE-CARD-1 also claims 145. Shards 221 to 229 are provisional.
- RATE-CARD-1 edits the same rows of `ChargesPreviewed`: keep its reason column and this packet's From/To words.
- THREE-IN-ONE-1 is being revised: its rows N3, N5, N7, N8, C1, C2 are marked here; its fleet journey now reads the list's own words.
- Edited outside the topic, kept small: `staff-role-selection.ts` (words), `billing-quote.ts` and `billing-generate.ts` (words).

## Controls (`test/evidence/BOOKING-EDGES-1.expected-red.json`; 9/9 red for the declared reason and restored in the sandbox)
`be-hold-of-another-record-forgotten`, `be-hold-only-on-the-step`, `be-guard-only-on-the-page`, `be-booking-named-to-a-stranger`, `be-taken-named-to-a-stranger`, `be-blocked-offered-as-free`, `be-booking-differs-without-a-word`, `be-other-hours-without-a-word`, `be-wording-changes-the-amount`. Re-pointed because their lines moved, same meaning, not run here: `cancel-effects-hold-ignored`, `cancel-effects-line-booking-ignored`, `bl2-revoked-grant-read`, `board-hides-held-money`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16, Chromium)
@@GATES@@

## Test it yourself
1. Customize, on the type that is booked, "Rule on an action: ... while it is booked": choose the action and Refuse or Warn. On the type that books, "Hours of ...": choose its start and end dates. Send, approve, wait for Live.
2. Take one unit into two jobs; let the first go. It says which job still holds the unit, and the unit stays in repair until the second lets go.
3. On an order press Hold: the hours are filled in and the list says which units are not free. Book one, then change the order's end date: the page shows both.
4. Or run it (about 4 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/three-in-one-service.test.ts`.

## Decisions
- When one of two holders finishes, its own move goes ahead and only the unit stays: refusing it would leave neither able to let go.
- The hold is read from the two linked steps and the blocked states the owner already chose, so nothing new is configured.
- A rule on an action covers every move into the same stage, except one whose own linked step brings the linked record there.
- Test helper `refused` (owner-clicks) takes out only a 422 a journey expects; every other journey stays as strict.
