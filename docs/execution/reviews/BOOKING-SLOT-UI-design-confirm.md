# BOOKING-SLOT-UI-design-confirm (Mythos confirming read)

```text
VERDICT: AMEND AGAIN
Confirming read of docs/design-notes/BOOKING-SLOT-UI.md at bac98229c (amendment 05b813d44) against origin/main 3ce189bc5 and origin/packet/BOOKING-SLOT-1 f87454cb7. Read-only; nothing run. "note:" = the design note; other paths are origin/main.
Nine of eleven findings are properly addressed. No finding was rejected by the amendment (note:517), so there is no rejection to check. Two small note changes are needed (items 1, 2) before slice 3 and slice 1 are built; items 3-4 are wording.

NEEDS AMENDMENT
1. Findings 3+4 are only half closed: the state check is placed on a code path an exact set never reaches. note:326-336; db/migrations/0126_booking_exact_sets.sql:27-29, 101-112, 341-345, 383-385.
   The note puts the check in booking_apply "after the receipt lookup (0126:101-105) and the owner-revision check (:110-112), on the same owner row". An exactSet or kit root returns into booking_apply_kit at :29, before both lines. That function has its own receipt lookup (:341-345) and reads each member's owner revision separately at :383-385; kit members may sit on different owner records, so "the same owner row" does not describe it.
   Harm: S8 (note:427) forces some check for sets, but nothing says where. The cheapest place that turns S8 green is the executor, before the receipt, which brings Finding 4 back for sets: a retried, already-committed set Confirm after the visit moved on answers "can be booked only while Scheduled". S7 and S2 (note:421, 426) test the single-role path only.
   Amend: name booking_apply_kit; check each member at its own owner read (:383-385, FOR SHARE), which already sits after the receipt return at :345; add the set forms of S7 and S2. Simpler option: the SQL already loads each member operation from the pinned catalog (:274-276) and can read its precondition there, with no executor-passed list.
2. New with the amendment: the full-mode read turns a busy record into one whose bookings nobody can confirm or cancel, with the wrong explanation. note:184-190, 193-196; db/migrations/0062_booking_recovery.sql:202-203, 211-214, 221-222.
   Full mode refuses past 4,096 history rows of the record whatever the window is (:202-203), and past 512 bookings in the window (:221), which at 1900-9999 is every booking the record ever had. Either raises booking.usageLimit, which the note maps to "unavailable": no Hold, Confirm or Cancel, the page says "You cannot see this {Owner}'s bookings" (a permission sentence), and the assistant says the same (note:389). The bare buttons are gone for good (note:130-133), so a live booking on that record can only run out or be cancelled through the API. A one-off rental order will not reach it; a long-lived Customize-built owner (a standing contract or project booking a van daily with two roles) passes 512 in under a year.
   Amend: 0133 also gives a live-only answer (at most one live booking per role, index db/migrations/0088_booking_class_reservation.sql:116-117), so the read is bounded by the role count. Narrowing the window is not a fix: the 4,096-row cap stays and a far-future booking is missed. Cancel's booking id comes from this read, so a new sentence alone does not help. Control: "a record with more than 512 past bookings, and one with more than 4,096 history rows, still offers Cancel". (page_size 128 is validated but unused in full mode, 0062:182, 200.)

WORDING, NO HARM
3. note:528 says the shared ids were "written into both notes". They were not: only this note and the packet record changed in 05b813d44/bac98229c, and BOOKING-SLOT.md on packet/BOOKING-SLOT-DESIGN:181 still takes usageQueryId as a free choice. note:172-173 and the record's "Owed elsewhere" state it correctly. Fix the §8 row.
4. note:529 cites BOOKING-SLOT-1 booking-slot.ts:62-66 as still holding availableInStates. Fix round 45d312516 removed it (5 lines; revision still 'booking.slot/v1' at :163; skip made permanent in surface-contract.ts). Finding 9 is closed in code; the citation is stale.

ADDRESSED, CHECKED AGAINST CODE
5. Finding 1: T5 is step-1-only, own record and type, slice 3, control C4 (note:84, 433). Booking operations do read back the owner (packages/postgres-provider/src/booking-capability-executor.ts:158), so T5 does hide Hold/Book/Confirm (note:337).
6. Finding 2: 0133 is sound. Plain bindings carry resourceReadPermission (0126:84); deadline and binding are in the stored fact (seen on the kit path, 0126:448; inferred for the plain path); terms today give resourceId only for sets (0126:482-492). "No unit, no card" with S9 (note:197-200, 428).
7. Finding 4, single-role path: correct order (0126:101-105, then :109-112). S7 mutation is right.
8. Finding 5: the filter does drop non-record conditions (packages/runtime/src/popup-actions.ts:45-50); the digest covers guard and task (packages/canonical-model/src/popup-actions.ts:188, 305), mismatch throws (:343-344). Refusing the limit by name while a popup is placed is loud, not silent (note:339-344).
9. Finding 6: unavailable throws, so every condition fails closed (apps/web/src/surface-composition.ts:626-636); 'group' and Cancel = hold or confirmed match 0126:200, 231; null compare is allowed by the schema (packages/canonical-model/src/schemas.ts:871-875). S10 mutation is right.
10. Finding 7: closed before staleRevision (0126:215-218); the expiry operation is 'expireHold' (db/migrations/0053_booking_authority.sql:354), which note:510 can now state. T6 is opt-in with C7.
11. Finding 8: v2 hash domain, taskIds/bookings choices, addBookingSlotTasks, first-party owner stated (note:135-158). One unclear line: "refuses if the role already has Tasks" against "accepts a role that has every Task but Book" (note:147-151); say the second is the rule.
12. Finding 10: grants are issued per step at run time on the actual input, in the Task (surface-composition.ts:3155-3161) and the assistant (packages/operations-agent/src/session.ts:2398-2406), so the Book pair can confirm a booking made one step earlier. The person approves one card that says so (note:382-385): meets the owner rule.
13. Finding 11: controls C1-C8, A10, A11 present; S1, S4, S5 strengthened; "Held until" moved to slice 2; dependency on BOOKING-SLOT slice 2 named; one-way doors in §9.
14. Owner rulings: generic Task block only, no booking screen (note:50-56); states are the business's choice, nothing hard-coded (note:289-309); Confirm/Cancel humanRequired and Hold needs plan approval; sentences are plain.

COULD NOT VERIFY
- booking_record_change (so the plain-path stored fact in item 6 is inferred), platform.booking_availability SQL.
- Whether the popup runtime can draw the new 'interval' and availability inputs; C5 tests only that the button is offered.
- Whether a lifecycle transition moves the owner revision, and whether FOR SHARE on the owner row can deadlock with a transition's own locks.
- Whether a new permission reaches an existing Admin (sealed roles). No test, screen or CI was run. FORMS-UX.md not compared.
```
