VERDICT: BUILD WITH AMENDMENTS (11 amendments: 2 production-harm, 9 wording. No redesign. Slice 1 may be built once BOOKING-SLOT-UI-1 is on main, Q13 is ruled, and amendments 2, 3, 4, 5, 8, 10, 11 are in its brief; slice 2 after slice 1; slice 3 is not buildable yet.)

Confirming read of origin/packet/WORK-LOG-DESIGN @ d5913a6dd against origin/main @ 79fdcdac3 (main is an ancestor; the
branch adds three docs only). Read-only: nothing edited, committed, pushed or checked out; no pnpm; code read from a
git archive of the tip. "WL:n" = line n of docs/design-notes/WORK-LOG.md at d5913a6dd. Other paths are origin/main.

================================================================================
1. WAS EACH REVIEW ITEM TRULY ANSWERED?
================================================================================

Answered in the design text, not only claimed in the record's table:
  1  corrections nullable, later pieces by a superseding revision, W18 (WL:318, 368-374). See amendment 9.
  2  version's own name and time, mark names the earlier author, "own" defined, W16 and W19 (WL:228-235, 536-539).
     See amendment 6 (where the corrected card sorts).
  3  SQL policy-epoch and permission steps, gateway permission `write`, company from the record row, W20, W21
     (WL:348-351, 660-673). See amendment 4 (order).
  6  category_label snapshot, W22 (WL:192, 426-430).
  10 L3 dropped (WL:525-527).   11 `timeline` is a key on the existing presentation (WL:522).
  12 key lock first, receipt after, W28 (WL:659, 667).   13 rules on the operation binding (WL:344-347).
  14 one generic viewer value (WL:480-485). See amendment 10.
  15 BOOKING-SLOT-UI-1, generic refusal table, 12-list refusal, slice 1 preview sentence (WL:380, 392, 512-516).
  16 fence argued, door a, Q13 (WL:751-756, 796). See amendment 11.   17 raw time, order by entry_no (WL:282-286).
  18 text rules, images-only on every release, upload time, retired type (WL:251-253, 289-292, 626-628).
  19 "signed" is gone; the only hits left are "signed in" and the two sentences that say the word is not used.
  20-26 the controls are rewritten as asked (WL:810-840). W27 does not exist (numbering gap only).

Answered in part:
  4  customer exposure: amendment 3.      5  photos: amendment 1 and the unfiled FILES-LOG-CAP (section 4).
  7  assistant: amendment 2.               8  no calendar: amendment 5.
  9  staff discussion: decided correctly (section 2), citations wrong (amendment 7).

================================================================================
2. ITEM 9: WAS REUSING THE STAFF DISCUSSION DECIDED CORRECTLY?  YES.
================================================================================

A separate block is the right decision. Checked on main:
  - No message store. db/migrations/0063_communication_threads.sql creates five tables (lines 7, 13, 30, 36, 45):
    anchors, threads, record links, participants and participant channels. No migration on main creates a table
    with `message` in its name. 0066_personal_inbox.sql:41-43 says the channel's own migration "installs these
    private functions alongside its message store"; 0066:69 and :129 guard on
    `discussion_can_read_message_v1`, which exists nowhere else in db/, packages/ or apps/.
  - Messages are meant to change. packages/runtime/src/discussion-inbox.ts:16 ("Original author and reply parent
    survive an edit") and :28 ("Current non-tombstoned revision").
  - The store's own design goes further than WORK-LOG says. The COMMS-2 record (branch origin/packet/COMMS-2-s1,
    docs/execution/packets/COMMS-2.md) has "Post, mention, reply, edit, delete", "Deletion withdraws the message
    from ordinary reads", and "A staff member sees only messages created after their latest join". A log on that
    store would hide a withdrawn entry and hide old entries from a new technician. Both break the owner ruling.
  - 0066:25 limits the inbox to channel `staffDiscussion/v1`, as WL:107 says.
So option E is rightly rejected and Q12 (mentions later) is the right size of reuse.

================================================================================
3. AMENDMENTS
================================================================================

1. [PRODUCTION-HARM, slice 3 only] The photo amendment makes three things worse or leaves them open.
   Where: WL:205-206 (a correction cites new photos only; earlier photos "are shown with the current version"),
   WL:541 (thumbnails of every version on one card), WL:264-268 (a cited photo can never be removed), WL:49-51.
   a. Wrong author over someone else's evidence. Ana's entry has two photos of a scored rod. Carla corrects it to
      "Rod is fine, seal only". The card header reads "Carla Diaz, 15:40" and Ana's two photos sit under it. Each
      photo shows its upload time (WL:269) but not who took it.
   b. The review's scenario 5b is now permanent. Ben logs on RO-1042 with two photos of RO-1043's machine and
      withdraws. The photos are still cited by the withdrawn entry, so Remove refuses them for ever. They stay in
      RO-1042's Photos block (another customer's machine, no mark) and hold 2 of the field's 20 places.
   c. A wrong photo inside a good entry cannot be dropped. The only way is to withdraw the whole line and retype it.
   Amend: show the uploader's name on each photo, or group photos under the version that cited them. Say what
   Withdraw does to the pin: either the photos of a withdrawn line become removable, or the Photos block marks
   them "from a withdrawn log entry". Add both to W23.

2. [PRODUCTION-HARM, slice 1 brief] The assistant: the two "pin first" tests have expected answers today, and the
   real gap is elsewhere.
   Where: WL:614-625, WL:198, WL:685-686, W24 at WL:828.
   Checked on main:
   - packages/operations-agent/src/risk.ts:156 is the only place a plan becomes `reversible`, and only for an
     update-record effect. A capability effect falls through to `needsYes` (risk.ts:170-176). So the plan is asked.
   - The serving runtime has one actor issuer (packages/postgres-provider/src/serving-gateways.ts:159), and it
     issues kind HUMAN whatever the channel (:892-904); session.ts:2408-2410 passes channel AGENT through that
     runtime's mediation. So `humanOnly` should let the assistant through. I read the wiring, not a running call.
   What is still open:
   a. "Asks first" lives only in the assistant's session code. Confirmation `none` issues no grant
      (session.ts:2398-2406), so neither the gateway nor `worklog_apply` can tell a confirmed AGENT write from an
      unconfirmed one. Scenario: a later change to risk.ts, or a second host that issues AGENT invocations, writes
      model text as "Ana Ruiz, 09:14" and every SQL control stays green.
   b. W24 asserts that the plan asks. It does not assert that the person saw the words. Scenario: the approval
      card says "Add log entry to RO-1042" and the person taps Yes on a multi-step plan; the 400-character text
      was never shown. I did not check how the approval card renders step inputs.
   c. Main has six channels (packages/platform-runtime/src/trust/contracts.ts:16: AGENT, API, IMPORT, SYSTEM, UI,
      WORKFLOW). The design stores two values. Scenario: if an API-channel call carries a HUMAN principal (it uses
      the same mediation, packages/runtime/src/semantic-gateway-api-adapters.ts:44; not confirmed), a script using
      Ana's token posts entries, they are stored `person`, and the card shows them as typed by Ana.
   Amend: keep both pins as tests and give the citations above as their expected answers. W24 asserts the full
   entry text is on the approval and that an AGENT write with no approval evidence is refused, or the design says
   plainly that the session is the only guard. Map UI to person, AGENT to assistant, and refuse every other
   channel (or store and show it).

3. [WORDING plus a control, slice 1 brief] Customer exposure is fenced by a list of four names; it should be an
   allow-list.
   Where: WL:360-364, WL:591-596, W10 at WL:817.
   Checked: a query can be bound from more places than the four the design refuses:
   packages/canonical-model/src/schemas.ts:916 (picker eligibility), 1406 and 1456 (workspaces), 2318-2421
   (reports), 3384 (documents). Customers are reached only through generated documents, and there every query
   field needs its own `customer_disclose_` grant (db/migrations/0116_customer_link_views.sql:153-158). The log
   read's columns are not record fields and the design mints no such grant, so SQL should already close the
   customer path. That is why this is not graded production-harm. I did not run it.
   Scenario: a binder that is not on the list, or one a later lane adds, takes `<own>_work_log` as its source and
   shows entry text on a staff page whose permissions are not the log's.
   Amend: the marker means "bindable only by this block's own section and its chain read". W10 walks every
   binding site, not three, and asserts that no `customer_disclose_` grant can name a log column.
   Same item: WL:596 says "The only copy of the text is the entry row". WL:213-214 stores the whole `input` (body
   included) in `work_log_receipts`. The platform's own receipts keep `input_digest`
   (db/migrations/0009_semantic_operation_receipts.sql:9). Store a digest, or correct the sentence and door e
   (WL:763-764). A plain digest of a short text ("Customer approved") can be confirmed by guessing; say whether
   the outbox digest is keyed or drop it.

4. [WORDING, slice 1 brief] §8 does not follow `booking_apply` in one more place.
   Where: WL:667-673. In booking the policy and permission checks (0050:454-458) run before the receipt lookup
   (0050:460). Here the replay returns at step 6, before step 7's permission and company checks. WL:603-604
   declares only the archived and deactivated cases as intended.
   Scenario: Ana's permission in company B is withdrawn; a direct call replaying her key still returns the first
   result. Through the gateway she is refused earlier, so this is the SQL-direct path only.
   Amend: move the record read and permission step before the receipt, or add this case to the "intended" list.

5. [WORDING, buildability, slice 1 brief] "The compiler refuses a block when no calendar is declared" has no input
   on main.
   Where: WL:383, WL:632-638, W25.
   Calendars are data rows: a tenant default or a company override
   (db/migrations/0073_business_calendar.sql:125-143). Nothing in packages/compiler/src or
   packages/customization/src reads them (grep for `business_calendars`, `businessCalendar`, `calendar.undeclared`:
   no hit). A record type also lives in several companies.
   Scenario: no tenant default; company A has a calendar, company B has none. The block compiles. Company B's
   technicians are offered Add log entry and every save refuses `calendarMissing`.
   Amend: the writer refusal is the guard. Add "the record's company has a calendar" to the Task's offered-when
   (a column of the read), and make the Customize check a warning read from data, not a compile refusal.

6. [WORDING, slice 2 brief] Where a corrected card sorts is not stated.
   Where: WL:188 ("a line shows the number of its first entry"), WL:534 ("newest first by entry_no"), WL:536-539
   (the header shows the correction's time). W16 does not pin it.
   Scenario: Carla corrects Ben's 11:02 entry at 15:40. Sorted by first entry, a card stamped 15:40 sits below one
   stamped 11:05. Sorted by current version, the 11:02 work jumps above later work. Either way a reader takes
   "Found, Ana Ruiz, 11:30" as a finding made at 11:30.
   Amend: sort by the line's first entry and add "first written 09:14" to the header. Assert it in W16.

7. [WORDING] Item 9's citations.
   - The message store belongs to COMMS-2, not COMMS-1. docs/execution/packets/COMMS-1.md says "COMMS-2 remains
     the message-store writer". Fix WL:92-93, WL:108, WL:770 and WL:794-795.
   - WL:112-113 says it was not checked whether discussions are offered on Customize-built types. The COMMS-2
     record plans a Discussion panel on a tenant-built Inspection type through a Customize member (its A7 and
     slice 1). So both blocks will sit on the same types and the sentence at WL:110-112 will be needed.
   - Add to door h: a record discussion checks every stored link on each read (COMMS-2 claim 1); the log needs
     the record read and one permission. Scenario: a clerk refused the discussion for lack of the asset grant
     reads the same facts in the log.

8. [WORDING, buildability, slice 1 brief] The read-back is one record on main, not a list.
   Where: WL:352-353. The operation result's `readBack` is a single record or null
   (packages/runtime/src/semantic-operation-gateway.ts:351), filled that way by the booking executor
   (packages/postgres-provider/src/booking-capability-executor.ts:330-343) and consumed that way by the assistant
   (session.ts:2445-2460).
   Scenario: the builder switches the read-back to the record's detail query. The minted read permission is then
   no longer checked at the gateway, and the gateway half of W21 changes meaning.
   Amend: name the read-back query and say at which layer the log's read permission is checked. Also WL:360 says
   the read is not offered to the assistant, while a read-back hands its values to the assistant; say which holds.

9. [WORDING, slice 2 brief] `corrections` is nullable for ever (WL:318). Scenario: a later `setWorkLogRules` sets
   it back to null; Correct and Withdraw vanish while their operations and permission stay minted. State that null
   is allowed only before the first choice and the compiler refuses a value going back to null.

10. [WORDING, slice 1 brief] The generic viewer value is a new value source (schemas.ts:826-847 lists six). It is
    a composition-floor change, but the table at WL:520-523 lists only L1 and L2 and the rung text at WL:709-711
    names only the capability and `timeline`. Scenario: the slice 1 lane raises a floor the brief does not list
    and stops on STOP (b). Name it.

11. [WORDING, slice 1 brief] Q13 says "decide now whether company_id becomes nullable" (WL:796-797) and §11's
    heading says "nothing waits" (WL:772). Slice 1's migration creates the column. Scenario: slice 1 ships NOT
    NULL and the owner later says yes to shared equipment. The orchestrator must rule on Q13 before slice 1 starts.

================================================================================
4. SLICES
================================================================================

Slice 1 (Add and see): MAY BE BUILT, but not today. It waits on:
  - BOOKING-SLOT-UI-1 on main (main is still 79fdcdac3; the design's own gate at WL:515-516);
  - the orchestrator confirming that no other lane is raising the composition floor (WL:857);
  - a ruling on Q13 (amendment 11);
  - amendments 2, 3, 4, 5, 8 and 10 in the brief, with the review's 1, 13, 14, 15 that the design already carries.
Slice 2 (Correct and withdraw): may be built after slice 1, with amendments 6 and 9 in its brief.
Slice 3 (Photos): NOT buildable yet. It waits on slice 2, on FILES-STAGING reaching main (it is on
  origin/packet/FILES-STAGING-1 only), on amendment 1 being decided, and on FILES-LOG-CAP. FILES-LOG-CAP exists
  only inside the WORK-LOG documents: no packet, no design, and no statement of how it changes the 20-per-record
  count. Someone has to file and define it first.
Slice 4 (Drafter): after slice 3, as the design says. Nothing new.

================================================================================
5. LOOKED FOR AND FOUND SOUND
================================================================================

- Wrong author over words: the version rule (WL:233-235) and W16's name-and-time assertion hold for text. The
  remaining case is photos (amendment 1a).
- "Own" for a chain (WL:228-232): the first author may re-correct or withdraw after a lead's correction. That is
  visible on the card with both names, not silent.
- Company and permission on write: step 7 (WL:669-673) uses the record row's company and the SQL helper at
  0050:235-245, which checks membership in that company. W20 and W21 cover it.
- History on correction: one immutable row per version, one pointer, unique index; the category label is frozen.
- Raw time and key-lock order (0050:444) are as the design says. The trust invocation row has no input column
  (0006:28-62); I did not check what its `metadata` and `policy_inputs` hold for a capability write.

NOT VERIFIED: every FILES-STAGING, TIME-CLOCK and BOOKING-SLOT-UI claim (those branches are not main); the
schemas.ts, patch.ts, 0048 and document-attachments line numbers the first read already confirmed; whether an
API-channel call carries a HUMAN principal; that the customer path refuses a log column when run; how the
assistant's approval card shows a step's input; the record's "Prettier clean" gate; no tests run.
