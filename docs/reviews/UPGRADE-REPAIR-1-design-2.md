# Second read of the design of UPGRADE-REPAIR-1, at 29b4f45b3a, by the same reader

ACCEPT WITH MUSTS

Read at 29b4f45b3a; nothing was run. "cs" = packages/postgres-provider/src/customization-service.ts. Six corrections (A to F) are needed on the page.

**1. THE ELEVEN MUSTS**
- 1 base, 2 who prepares again: answered in code. 3: answered in words; see question 2.
- 4 stages and choices: true, the compiler takes none away. Three things a builder would get wrong:
  - Say WHERE it stays: at the place of the left-out change, not "after the replay". Later changes find a stage by its name (apply/lifecycle.ts:227), so put back at the end, the next upgrade reports a conflict we made ourselves.
  - The steps OUT of the stage stay too, or records there have no way on.
  - A choice can still be picked; say so. Adding "Blue" again makes the same ID as the renamed one (apply/choice.ts:67).
- 5 other answers, same design: answered, and true against 0390. 7 comparison: answered. 10 whose fault: answered.
- 6 replacement: answered for a replacement, not for leaving out (D). 8 under way: wrong as written (A). 9 state of today: right idea, wrong moment (B). 11 must-fields: two sorts right, the unique one wrong (C).

**MUSTS**
A. **"Counted inside the go-live, no migration needed" is not so.**
   - That transaction runs on the runtime login, in the real sign-in on the verifier's (apps/api/src/staff-publisher.ts:137). I found no grant for either to read `time_entry_heads`, `record_move_approvals` or `booking_commitments`. The refusals there today for units, returns and holds are database triggers (0224, 0247, 0252, 0260).
   - Cure: take the migration, one trigger like 0224 that compares the two releases and knows nothing of answers. Lines 23 and 44 change.
   - Count also BEFORE the storage steps (cs:7505 runs before the swap at 7574). Once storage is finished, only that one approval can go live (module-storage-materializer.ts:711). If a clock runs until it lapses, the upgrade is stuck until another change goes live.
   - Count only requests of the live release and fence. Older ones stay PENDING for good and can no longer be approved (0119, `move_approval_decide`); counted, they block for ever.
   - "A booking still to come" is in no ruling. A rental company always has some, so it could never leave such a change out. Take it off, or give a way out.
B. **"Asked again at approval" does not happen in the real sign-in.** An approval there makes nothing again (staff-decisions.ts:117-205); `#reproduceUpgrade` runs only when the worker puts the upgrade up (cs:6876). Cure: ask the same questions at the start of the worker's go-live (`#activate`, cs:7380).
C. **A unique must-field that is put away stops every new record.** New record types can have one (apply/record-type.ts:53 does not refuse it). Its column is NOT NULL without a default, the compiler never relaxes it, and a retired field leaves the inputs. "Keeps its rule and is not asked for" cannot both hold. Cure: `cannot` be left out, only changed to fit; or allow the relaxation for a retired field in the compiler. Test by adding a record.
D. **Leaving out an approval needs no owner's seat, while taking it off as a change does** (cs:6142; 0301, `requireApproval`; 0396, `staff_approvals_kept`). The page asks this only for "given by name". Cure: whatever asks a right or a seat as a change asks it of whoever answers. Also say that whoever answers counts as the maker; otherwise they can approve their own answers.
E. **Wrong answers cannot be corrected.** "The first press wins" does not say what happens when the approver says no. After a step back, the old answered row counts as waiting again (cs:1800, 6514) and the worker puts it up without asking, against "are asked again" (line 32). Cure: while nothing is approved, new answers may be given on purpose; after a step back the row stands there with its answers for a yes, and others can be given.
F. **`takenOff` still has the old shape** ("one plain sentence of what is not there any more"). Your ruling in c1f604e4f9 has three outcomes: it goes, it comes back, the earlier form comes back; worked out from the change and the design before it, with every form of a kind tested. Also missing: comparison and counting in files of their own.

**2. SLICE 1b**
- For "let go and prepare again" the two functions are right, but not enough. `#retireGeneration` does not look for an approval, so one arriving at that moment loses its storage; a guarded let-go is needed too.
- I believe no migration is needed at all. The place is held only while `expires_at` lies ahead (0223:67-70). The storage login may change that column (0007:763), and the lane's own test shows a lapsed upgrade can still be approved and go live. So the worker sets `expires_at` to now on an upgrade nobody approved, when a change with storage asks. Nothing is prepared twice and nothing old is approved.
- To prove first: the lane's test never sends the field after the 23 hours, so "the place is free" is not tried. Send it, let it go live, then the upgrade; and once with the upgrade first.

**3. CONTRADICTIONS**
- "No migration" (lines 23, 44) against A, and against line 16 if 1b stays as described. Line 32 against slice 1 (E). `says` against your ruling (F). "Asked at approval" against how the sign-in approves (B).
- Older than this page, but it decides whether anybody is stuck: in the real sign-in nobody may approve an upgrade that carries a change they wrote, and the sole-owner exception leaves upgrades out (0209:156-176). A one-person company can therefore never take a new version. That needs your word.
- "Tried: the compiler takes a retired record type": I found no test in the repository. It must be the first test of slice 2.

**4. MAY SLICES 2 TO 5 BE BUILT?** Yes, slice 2 now, once A to F stand on the page; no third read of the whole page is needed. The trigger of A is a commit of its own, with its own read. Slices 3 to 5 follow; the page of slice 3 needs E settled first. Answering in the real sign-in stays closed until A, B and D are built and the one-person company is decided.
