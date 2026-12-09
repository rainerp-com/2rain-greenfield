VERDICT: BUILD WITH AMENDMENTS (amendments 1-19: 8 production-harm, 11 wording; control fixes 20-26; doors in section C)

Read of origin/packet/WORK-LOG-DESIGN @ e7010e8dc (docs/design-notes/WORK-LOG.md, docs/execution/packets/WORK-LOG-DESIGN.md)
against origin/main @ 79fdcdac3 (merge-base confirmed; the branch adds those two files only, 685 lines, docs only).
Read-only: nothing edited, committed, pushed or checked out; no pnpm; code read from git archives.
"WL:n" = line n of docs/design-notes/WORK-LOG.md. "TC:n" = TIME-CLOCK.md @ c780ce4c3. "BS" = origin/packet/BOOKING-SLOT-UI-1
@ 299035f2c. "FS" = FILES-STAGING.md @ 25b9c9878. Other paths are origin/main.

Option C (a platform capability, immutable rows, one SQL writer, server author and time) is the right shape. Do not
redesign. Most file:line claims are true (section D). The amendments are what the design would let go wrong, mostly at
the edges it shares with TIME-CLOCK, the file substrate and the staff discussion already on main.

The six look-fors, in one line each:
  (1) Silent harm: yes, amendments 1-8. Wrong person: 2 and 7. Wrong company: 3. History lost or changed: 5 and 6.
      Customer exposure: 4. Client-supplied identity or time: none found; the closed key list holds.
      "A unit booked while in repair or blocked for ever" and "a signature bound to the wrong revision or contact" do
      not apply: this design writes no booking, no resource block and no signature (those are UNIT-DOWN-DESIGN and
      SIGN-SLOT-CUSTOMIZE-DESIGN). The nearest analog is a record's photo field filled for good (amendment 5).
  (2) False claims about code: amendments 9-13.
  (3) Doors: section C. Three listed doors are unsafe as recommended; seven are not listed.
  (4) Controls that would not turn red: items 20-25; missing controls in 26.
  (5) Slice order: buildable 1 -> 2 -> 3 -> 4 once amendments 1, 13, 14 and 15 are in the slice 1 brief; slice 3 also
      depends on FILES-STAGING decisions the design does not name (amendment 5).
  (6) Is the Customize block truly generic? Yes for its shape: nothing in the tables, members, Tasks or sentences is
      tied to a record type, and rules are declared per block. No in two ways: it is fenced to company-owned,
      Customize-built types without a reason (amendment 16), and one rule value is written unseen in slice 1
      (amendment 1). It also sits beside an existing per-record staff discussion that it never mentions (amendment 9).
The e-signing ruling is not touched by this design; amendment 19 is about the word "signed".

================================================================================
A. AMENDMENTS
================================================================================

1. [PRODUCTION-HARM for the unseen rule; the missing upgrade path is buildability] A block published in slice 1
   carries a correction rule nobody chose, and the design names no way for it to gain Correct or Withdraw.
   Where: WL:233 (`corrections` is a required enum from slice 1) against WL:326 (the form asks it in slice 2), WL:291
   (its preview sentence is slice 2) and door 10 at WL:532 (no default in code). WL:244-247 (`operationIds.correct`,
   `taskIds.correct/withdraw`, `permissions.correct` are null in slice 1), WL:216 and WL:274 (one block per type, a
   second is refused), WL:521 (`blockId` permanent), WL:297-308 (`setWorkLogRules` replaces rules only, and is itself
   slice 2).
   Scenario: the shop adds a Work log to Repair order after slice 1 and publishes. The release already carries
   `corrections: ownOnly` or `ownOrPermitted`, written by the form without a question or a sentence. The day slice 2
   ships, that value decides whether a lead may rewrite a technician's entry. This breaks the ruling "each business
   decides its rules as declared settings". Separately, the block's IDs for the correct operation, Tasks and
   permission are null, no member is described that adds them, and a second block is refused, so as written Ana's
   "4 cm" cannot be corrected on any type that adopted early.
   TIME-CLOCK confirm A6 graded its version of the upgrade gap as wording. I grade the rule value higher here because
   it is a stored setting that becomes live, not a missing sentence.
   Amend: make `corrections` nullable until slice 2, or ask it in slice 1. Say how an existing block gains the slice 2
   and slice 3 pieces (a superseding revision of the same `blockId`, IDs derived then and recorded). Add an upgrade
   test: slice-1 block, then slice 2, then Correct works.

2. [PRODUCTION-HARM] After a lead's correction the card can show one person's name over another person's words.
   Where: WL:399 (header: "author name"), WL:401 (body: "the current version's text"), WL:404 (mark "Corrected by
   ..."), WL:426-428 ("the correction never takes on the original author's name").
   Scenario: Ana writes "Seal leaking, rod scored 4 mm". Carla corrects it to "Rod is fine, seal only". If the header
   names the line's first author, the card reads "Found · Ana Ruiz · 09:14" over Carla's sentence. That is a statement
   Ana never made, in a log whose whole claim is who said what. If the header names the current version's author, say
   so, and say what the header time is (09:14 or 15:40).
   Amend: one rule, stated: the name and time beside a text are those of the version that text belongs to; the mark
   names the earlier author ("Corrects Ana Ruiz's entry of 09:14"). W16 (WL:577) asserts card count and text only; add
   the name and time. Also define "own" for a chain (WL:378-380, WL:424): under `ownOnly`, after Carla's permitted
   correction, may Ana correct again? As written the target is Carla's row, so Ana is refused on her own line.

3. [PRODUCTION-HARM] The write side has no SQL permission or company check, and the correct operation's permission is
   not named.
   Where: WL:470-497, "copies this skeleton" at WL:75; WL:496-497 ("the gateway checks ... the writer re-checks only
   what the gateway cannot see").
   Code: `booking_apply` locks the policy epoch, compares the actor's policy version and requires the operation and
   read permissions in SQL in the record's company (db/migrations/0050_booking_commitments.sql:454-458, helper at
   0050:235-245). WL's 13 steps have none of it. Yet WL:379-380 and WL:489 need exactly that helper to decide
   "holds the correct permission in the entry's company".
   Unnamed: which permission the `<own>_log_correct` operation carries at the gateway (WL:257-260 mint `write` and
   `correct`; the operation's permission is checked before any executor runs,
   packages/runtime/src/semantic-operation-gateway.ts:1576-1579).
   Scenario a: it carries `correct`. Ana, a technician with `write` only, taps Correct on her own typo. The gateway
   refuses before `worklog_apply` runs. The preview's "People can correct or withdraw their own entries" (WL:291) is
   false for every technician.
   Scenario b: it carries `write`. Then the only thing between any writer and anyone's entry is one SQL branch, and
   under `ownOrPermitted` that branch needs a permission lookup the design does not write.
   Scenario c: step 6 says the record "is in the operation's company" (WL:482). An operation has no company; the
   company is read from the record row. No control checks that the stored `company_id` is the record's (TIME-CLOCK
   has C26; WL has only the read-side W6).
   Amend: add the policy-epoch and permission step to `worklog_apply`; name the correct operation's gateway
   permission as `write` and check `correct` in SQL; reword step 6; add a write-side company control and a control
   that a holder of `write` without the read permission, or in another company, writes nothing.

4. [PRODUCTION-HARM, needs a statement and a control] "Customers never see it" is tested at a door nobody uses.
   Where: WL:438-442, W10 at WL:567, door 6 at WL:526.
   Code: customer views are served by functions granted to the contact role (`platform.contact_read`,
   db/migrations/0116_customer_link_views.sql:248; I saw the grant, not the function header). What they may show is
   decided by `contact_version_allowed`: generated documents whose template queries and fields carry
   `customer_disclose_` grants (0116:142-158). So a grant check on `work_log_for_record` for `north_star_contact`
   proves little, and W10's second half ("a contact session's read returns rows") is not a reachable path.
   The design mints an ordinary catalog query `<own>_work_log` with a `queryId` (WL:246, WL:260). It does not say that
   this query is kept out of document templates, reports, workflows and agent discovery (payload kinds at
   packages/compiler/src/projections.ts:1093, 1290, 2631, 2686). It also emits a domain event and an outbox row per
   entry (WL:493) without saying whether the body is in them or who may consume them.
   Scenario: an owner builds a "Repair summary" template and picks the Work log list as its line query; the
   generated PDF goes out on an X14 View link. Or a workflow triggers on the entry event and puts the text in a
   message. I did not verify that either catalog offers a read-model query today.
   Amend: state that the work-log query is not offerable as a template, report or workflow source, that the outbox
   payload carries IDs and not the body (or name its consumers), and replace W10's second assertion with those.

5. [PRODUCTION-HARM] Photos: a file-removal route is already designed that would take evidence off an entry, and
   until it lands, photos on the wrong record stay there and use up the record's photo field.
   Where: WL:77 and WL:191 ("no remove route"), door 2 and door 9 (WL:519-520, WL:530-531), WL:188-195, Q8 (WL:546).
   Code and design: true on main. But FILES-STAGING (check 3: BUILD) designs Remove for attached files (FS:369-371).
   Removal retires the link: it disappears from every read and frees its slot, the bytes stay (FS control C9). It
   protects issued PDFs, guard evidence and consumed approvals (FS:345-346, FS:519, controls C10, C13, C14). It
   knows nothing of work-log citations. WL does not name FILES-STAGING at all.
   Scenario a: slice 3 ships, then FILES-STAGING slice 4. Anyone with attach permission removes the leak photo from
   the Photos block. The entry "Found: seal leaking" keeps its text and its picture is gone from the card. Door 2
   said "nothing is deleted, photos included".
   Scenario b (the design's own Tuesday, WL:38-40), before any Remove exists: Ben logs on RO-1042 with two photos,
   then withdraws: "Wrong order". The photos stay in RO-1042's Photos field (another customer's machine), can never
   be cited on RO-1043 (unique `link_id`, WL:148-149, and the same-record rule), and count toward the 20 the field
   holds (packages/canonical-model/src/schemas.ts:3315; counted over all versions,
   db/migrations/0048_document_attachment_authority.sql:199-204). Cancelled dialogs add more (WL:188-189). At up to
   6 per entry (WL:234) the field is full after four entries and the record takes no more photos.
   Amend: name FILES-STAGING as a sibling. A cited photo must be pinned against removal (its `guard` marker
   pattern) with a control; an uncited photo should be removable. Either make FILES-LOG-CAP a dependency of slice 3
   or put the number in the preview sentence (WL:293) and lower `perEntry`. Decide whether L2 uploads on Save
   (FILES-STAGING's staged model) rather than while the dialog is open; that removes the orphan path.

6. [PRODUCTION-HARM] Renaming a category re-labels every past entry.
   Where: WL:309-311 ("A label may change ... old entries keep showing its label"); the entry stores `category_id`
   only (WL:139), while the author's name is snapshotted for exactly this reason (WL:143, door 5).
   Scenario: the owner renames "Did" to "To do" (or reuses the ID for "Customer complaint"). Every past entry Ana
   wrote as done now reads as not done, under her name and old time, with no entry, no correction and no history.
   Amend: snapshot the label on the entry as `author_name` is, or show "Did (now: To do)". Add a control.

7. [PRODUCTION-HARM, pin with a control] The assistant can write text under a person's name only if the plan is
   always asked.
   Where: WL:451-453 ("after the person confirms the text"), WL:257-258 (tier `o0`, confirmation `none`).
   Code: the assistant sends writes through the operation gateway on channel AGENT with the person's view
   (packages/operations-agent/src/session.ts:10-18, 2408-2410). A plan is asked unless its risk class is
   `reversible` and the host sets `autoApproveReversible` (session.ts:1860-1867); confirmation `none` issues no
   grant (session.ts:2398-2406).
   Scenario: if the catalog classes this `o0` capability step as reversible, the panel's act-then-undo mode writes
   model-composed text as "Ana Ruiz, 09:14", and Undo cannot remove an immutable entry.
   Not checked: which risk class a `registeredCapabilityEffect` at tier `o0` receives (session.ts:2790), and which
   `executionPrincipal.kind` the AGENT invocation carries. If it is not HUMAN, `humanOnly` refuses the assistant
   outright and WL:451-453 is wrong the other way.
   Amend: state that the add and correct operations are never `reversible`, pin the actor kind, and add a control
   that the assistant path asks. Consider storing the channel on the entry and showing "via assistant".

8. [PRODUCTION-HARM, small] Times are shown "in the company's zone" with no rule for a company that has no calendar.
   Where: WL:400, WL:410 (the read formats the time as text). Code: `business_calendar_at` returns no row when
   nothing is declared and the house rule is "no UTC default" (db/migrations/0073_business_calendar.sql:125-143,
   159-165). TIME-CLOCK got this as its amendment 5.
   Scenario: a tenant without a calendar adds a log. The read either raises, so the whole Work log section fails, or
   someone falls back to UTC and Auckland entries show the previous day beside a person's name.
   Amend: say which (refuse `addWorkLog` at compile when no calendar is declared, or show the instant with its
   offset) and add a control. Also say which calendar version formats an old entry.

9. [WORDING, false claim, "reuse what exists"] There is already a staff discussion on a record. The design says no.
   Where: WL:51-66 ("Is there already an activity, notes or comments facility? No."). The grep terms at WL:53
   (`activity`, `note`, `comment`, `timeline`) cannot match `discussion`, `thread`, `message` or `inbox`.
   Code: `platform.communication_threads` with `audience='record'`, a primary record and linked records
   (db/migrations/0063_communication_threads.sql:13-29); per-record discussion anchors (0063:7-12); channel
   `staffDiscussion/v1` with a `discussion_post_<type>` permission (0063:47, 277-279); a personal inbox for mentions
   and replies (db/migrations/0066_personal_inbox.sql:3-25; packages/runtime/src/discussion-inbox.ts:1-33); governed
   by ADR-0088. The message store itself is not on main: 0066 guards on a function that a later migration installs
   (0066:69, 129). Discussion messages can be edited and tombstoned ("Original author and reply parent survive an
   edit", "current non-tombstoned revision", discussion-inbox.ts:16, 28), so they do not meet "nothing is edited or
   deleted". That is why this is not a REDESIGN.
   Scenario: the owner turns on both. A Repair order page then has a "Work log" and a discussion, two places where
   staff type about the record, with different permissions, different company rules and different edit rules. A
   technician writes "seal kit ordered" in the discussion; Carla reads the log and tells the customer nothing was
   ordered.
   Amend: add the row to the §2.1 table. Say why the log is a separate block (immutable, categories, worker
   snapshot), what it reuses from the thread substrate (record anchor, company scope, read rule, mentions and
   inbox) or why not, and what the page says so the two are not confused. I did not check whether record
   discussions are offered on Customize-built types today.

10. [WORDING, false claim, reuse] L3 "choice input" is not new.
    Where: WL:81 ("Two input types are new (L2 files, L3 choice)"), WL:392, slice 1 at WL:594.
    Code: a text input already has `presentation: {kind:'choice', options[1-20] {value,label}, defaultValue,
    defaultFrom}` (packages/canonical-model/src/schemas.ts:891-906), beside the `multiline` the design cites at
    :890.
    Scenario: slice 1 adds `type: 'choice'` beside it. The composition schema then has two ways to ask "one of
    these", the web runtime renders them differently, and the floor is raised for nothing.
    Amend: reuse the existing presentation. That removes one composition-floor change from slice 1.

11. [WORDING, false claim] L1's shape collides with what `presentation` already is.
    Where: WL:390 (`compositionDataset.presentation?: {kind:'timeline', ...}`).
    Code: `presentation` is already a strict object with a required `selection` and keys `description`,
    `selectedActions`, `compact`, `progress`, `rail` (schemas.ts:1082-1110, `rail` at :1108). There is no `kind`.
    Scenario: built as written, the strict object refuses `kind`, or a second shape replaces the first and every
    existing dataset's `selection` stops parsing.
    Amend: add `timeline` as an optional key of that object, and say how it combines with `selection` (the row
    Tasks need `selectedActions: 'row'`).
    Unnamed L1 work: "Show older" paging; the Show original chain (a list inside a row; dataset rows are flat
    columns); the fold; thumbnails. The cited `mode=preview` route serves the whole file inline
    (apps/web/src/document-http.ts:60, 311), up to 20 MB each, and a byte read needs the document view and download
    permissions (packages/postgres-provider/src/document-attachments.ts:270), which the minted read permission does
    not give. A person who may read the log but not download files sees broken thumbnails.

12. [WORDING, false claim] `worklog_apply` does not copy `booking_apply` where it says it does (WL:75, WL:471).
    - No SQL permission step (amendment 3).
    - Step 5 (WL:481) looks up the receipt before any lock. `booking_apply` takes an advisory lock on the request
      key first (0050:444) and reads the receipt after (0050:460).
      Scenario: Ana double-taps Save. Both requests miss the receipt, one commits, the other fails on the receipt
      key with a raw error instead of returning the first entry. One entry is written, so this is a wrong answer,
      not a double entry. Take the key lock first.
    - The receipt is returned at step 5, before the archived check and the author's `active` status check. Say that
      this is intended.
    Same findings as TIME-CLOCK confirm A2, which WL inherited.

13. [WORDING, buildability] The rules payload has no home on main.
    Where: WL:266-269 ("the pinned release's capability configuration ... payload `worklog.rules/v1`").
    Code: release payload kinds are a fixed list (packages/compiler/src/projections.ts:687, 1093, 1223, 1280, 1290,
    1512, 1956, 2631, 2641, 2686, 3302); `booking_projection` is called for two of them (0050:427 and the operation
    catalog). Booking keeps its per-operation settings on the operation itself (`op->'booking'`).
    Scenario: the slice 1 builder invents a new payload family. That is a reader floor the design does not list at
    WL:511-513, and an older reader accepts a release whose rules it cannot see.
    Amend: because WL rules are per block, put them on the operation binding next to `blockId`, or list the new
    family as a floor. Same as TIME-CLOCK confirm A3.
    Also unnamed: the operation's `readBack` query (mandatory, schemas.ts:2847; the gateway requires its permission,
    semantic-operation-gateway.ts:1591-1600); the capability executor and its `prepareAuthorization` (:1462); the
    read-model executor for `<own>_work_log` (the pattern exists: packages/postgres-provider/src/
    booking-owner-usage.ts).

14. [WORDING, dependency] The viewer name cannot be shared with TIME-CLOCK as written.
    Where: WL:94, WL:357-361 ("reuses that key"; "whichever lands first owns it").
    T7 is `{source:'timeClock', blockId, field:'myName'}`, resolved from `time_my_open_entries()` (TC:362-365).
    Scenario: TIME-CLOCK lands first. A Delivery type has a work log and no time block, so there is no `blockId` to
    name; "Adding as {name}" has no source, and by TC:372 an unavailable time read offers no Task at all.
    Amend: decide now. The generic `{source:'viewer', field:'displayName'}` is the one shape, TIME-CLOCK's `myName`
    becomes an alias or is dropped, and the first slice to land builds the generic one.

15. [WORDING, slices and dependencies]
    Scenario for the whole item: the slice 1 lane starts from this note, finds BOOKING-SLOT-UI at a different
    migration number, a T6 table that only knows booking codes, and a composition floor a third lane raised the
    same week, and stops on STOP (b) mid-build.
    - Slice 1's dependency is stated (BOOKING-SLOT-UI slice 1 on main, WL:594). It is not on main. It is in
      progress on packet/BOOKING-SLOT-UI-1, whose migration is `0128`, not the `0133`/`0134` at WL:501. WL:5-6
      names the design branch only.
    - T6: the `returnsToEntry` marks on that branch live in a booking table (BS apps/web/src/booking-task.ts:564-614,
      read at BS apps/web/src/surface-composition.ts:3395). "Marked to return to the entry step once T6 is on main"
      (WL:465-466) needs that table made generic, or a second table. Name it.
    - The two pinning tests (WL:262-263, WL:372-375) are shared with TIME-CLOCK slice 1. Fine. TIME-CLOCK confirm A1
      applies here too: every gateway permission check runs before the writer, so each control that says "the
      writer refuses" must also run through the serving gateway.
    - WL:599-600 serializes only against BOOKING-SLOT-UI and TIME-CLOCK. Other design branches are open
      (FILES-STAGING, UNIT-DOWN, SIGN-SLOT-CUSTOMIZE and PARTS-FROM-STOCK all have commits dated 2026-12-06; FORMS-UX
      exists, date not checked). I did not check which of them raise the composition floor. Name them or state
      that none does.
    - Slice 3 depends on FILES-STAGING's decisions (amendment 5), not only on FILES-DROPZONE-1.
    - Slice 1 ships with no way to fix or withdraw a wrong entry (corrections are slice 2). It is visible, not
      silent. Either move Withdraw into slice 1 or say so in the slice 1 preview; WL:282-283 already says "never
      edited or deleted", which is honest.
    - Missing refusal: the page already shows 12 lists (schemas.ts:1279). TIME-CLOCK has it (TC:260).

16. [WORDING, genericity] The block is generic inside one fence that is not argued.
    - Nothing in the tables, the two members, L1, L2, the viewer value or the sentences is repair-specific. Rules
      are declared per block with no code default (apart from amendment 1). That part meets the ruling. The design's
      example type, Repair order, is a Customize-built record in the discovery test
      (test/unit/rental-customize-discovery.test.ts:318); I did not check that every rental type in the ruling's
      list is company-owned. WL:12 lists "deliveries" where the ruling lists rentals.
    - `company_id NOT NULL` (WL:134) and WL:215-216 fence the block to company-owned types. `bindRatePlan` has that
      fence for billing reasons (packages/customization/src/apply/billing-binding.ts:209-220). A log has none.
      Scenario: the rental shop asks for a service history on an equipment unit that is shared across its
      companies. The answer is "A work log needs a company-owned record type you built", and the stored shape
      cannot be widened without a storage change.
    - Q10 (WL:550) covers first-party types only. Add an owner question for Customize-built types that are not
      company-owned, because NOT NULL makes it a door.
    - The design's own gap table names `sales_order.notes` and `purchase_order.notes` (WL:59) and then excludes
      both types. Say so in Q10.
    - L1 is generic only if a non-log read can supply its columns; L2 takes "a files field of the page's record",
      which is generic.

17. [WORDING] The order floor changes the time it is meant to protect.
    Where: WL:203-205, WL:492. `entry_no` already gives the order (WL:136).
    Scenario: the host clock runs ten minutes ahead once. With `greatest(now, last_recorded_at)` every later entry
    on that record is stamped with that same future instant until real time catches up, shown beside a name as
    "when".
    Booking uses the floor for decisions, not for display. Either keep the raw server instant and order by
    `entry_no`, or list the floor in door 1.

18. [WORDING] Smaller points.
    - WL:207-208 refuses every control character but newline. Scenario: Ana pastes a part list from a phone; it
      holds tabs and CRLF and is refused as `workLog.textInvalid` with no hint. Normalise CRLF, allow tab, and
      refuse bidirectional override characters, which can make a line read as a system mark.
    - WL:276-277 checks "images-only" when the block is added. A later `addUploadCategory` can add a PDF category
      to the same field (packages/customization/src/patch.ts:536), and a cited "photo" is then a PDF with no
      thumbnail. The compiler must re-check on every release.
    - WL:183 "you cite your own uploads only": an old uncited upload of the author can be cited months later and
      then sits under the entry's time. Show the photo's own upload time, or limit the age.
    - WL:454-455: block removal is out of v1; say what happens to Add when the record type is retired.
    - Step 7 (WL:484) requires an `active` account; correct and withdraw on an archived record by a since-
      deactivated author are then impossible under `ownOnly`. State it.
    - WL:85 "9 mentions" is right (0116: 8, 0127: 1) but the role also has function grants (0116:248, 478, 488;
      0127:341). "Gets nothing from this design" should say "no new grant".

19. [WORDING] "Signed" will be read as a signature.
    Where: the title, WL:282 ("Each entry is signed with the name ..."), WL:587 ("keeps a signed work log").
    The product has real customer signing (X14 Sign; SIGN-SLOT-CUSTOMIZE-DESIGN). An entry here is stamped with the
    session's name and the server time; nobody performs a signing act.
    Scenario: the owner reads "signed" in the preview and tells an insurer the technician signed the finding. On a
    shared tablet left signed in as Ana, Ben's entry carries her name (the "Adding as" line is the only guard).
    Amend: say "records who wrote it and when" in sentences the owner reads. This keeps the e-signing ruling
    clean: no stand-in for a signature.

================================================================================
B. CONTROLS THAT WOULD NOT TURN RED AS WRITTEN (WL:560-579)
================================================================================

20. W17 (WL:573) [production-harm] Drop the HUMAN check and a workflow is probably still refused: step 7 requires an
    active row in `staff_accounts` (WL:484) and the author FK points there (WL:142), and the workflow principal is an
    automation principal (packages/postgres-provider/src/workflow-gateway.ts:212-216; I found no staff account for
    it, not exhaustively checked). Assert the code `workLog.humanOnly`, not "no entry".
21. W10 (WL:567) [production-harm] See amendment 4. The first half (boot check on grants) is fine. The second half is
    not a reachable path. Add: the work-log query is refused as a template, report and workflow source; the outbox
    payload has no body.
22. W12 (WL:569) [wording] With the lookup removed, the receipt primary key still stops a second entry, so "writes a
    second entry" never happens. Assert that the replay returns the first result and entry ID, and add a
    two-connection double tap (amendment 12).
23. W15 (WL:572) [wording] The compiler refuses the release this test needs (WL:268). Name the fixture: a pinned
    release written past the compiler. W8 (WL:566): assert `worker.notLinked` as well as "no row".
24. W6 (WL:564), W5 (WL:576) [wording] The gateway checks the query and operation permissions and the company read
    scope before either function runs (semantic-operation-gateway.ts:1576-1606). W6 needs an actor who passes the
    gateway for the record and would still see the other company's rows; W5's Ben must hold the correct operation's
    gateway permission, or the gateway refuses with and without the mutation. Say at which layer each runs.
25. W3, W4, W9a (WL:574-575, 578) [wording] Each drops two or three guards at once. That is the right way to show
    the pair is needed, but say that each single drop stays green, and give W9a three cases (other record, other
    field, other person's upload). W4's example needs two records of one type; "another company's" needs an actor
    in both companies.
26. Missing controls [production-harm]: the stored company is the record's (amendment 3); `write` is enforced in SQL
    (3); name and time beside a corrected text (2); a renamed category does not re-label old entries (6); a cited
    photo cannot be removed (5); the assistant path asks (7); no calendar (8); a slice-1 block gains Correct (1);
    a withdrawn line cannot be corrected or withdrawn again (WL:169-170 has the rule, no control).

PACKET RECORD (docs/execution/packets/WORK-LOG-DESIGN.md)
    [wording] Base SHA and "docs only" are true. Lines 10-12 repeat "nothing on main" without the staff discussion
    (amendment 9). The control list (lines 35-40) inherits items 20-25. Claim 6 (lines 30-31) repeats "a choice
    input (L3)" as new (amendment 10). Claim 1 "a copy of the `booking_apply` skeleton" inherits amendment 12. The
    gates on line 67 (Prettier, check-records.sh) I did not run.

================================================================================
C. ONE-WAY DOORS (WL:515-533)
================================================================================

Safe as recommended: 1 (with amendment 17 stated), 3, 4, 5, 7 (IDs permanent; labels need amendment 6), 8, 10 (once
amendment 1 removes the unseen `corrections` value).
Not safe as recommended until amended:
  door 2 "nothing is deleted, photos included": true only until a Remove route lands (amendment 5).
  door 6 "staff-only": the switch is not the risk; a template, report or workflow over the minted query is
    (amendment 4).
  door 9 photos: a cap of 20 with no removal on main fills a record's photo field for good (amendment 5). Q8's
    "accept in v1" is too weak with `perEntry` up to 6.
Not listed, and they are doors:
  a. Company-owned types only, fixed by `company_id NOT NULL` (amendment 16).
  b. A block's operation, Task and permission IDs are fixed at first publish (amendment 1).
  c. Which author and time a corrected card shows, and who "owns" a corrected line (amendment 2).
  d. A withdrawal is final: it cannot be corrected or undone (WL:169-170; not in door 2).
  e. The entry text is copied into trust rows and the outbox, a second permanent copy (WL:493; amendment 4).
  f. The displayed time is floored, not raw (amendment 17).
  g. Entries carry no record state or revision, and no state can close the log (WL:456-458 is a choice, Q9).
  h. A second staff-writing place on the record beside the discussion (amendment 9).

================================================================================
D. CLAIMS ABOUT EXISTING CODE THAT I CHECKED AND FOUND TRUE
================================================================================

logical-field.ts:14 and :94 `longText`; resource-timeline-schema.ts, resource-timeline.ts and runtime/timeline-read.ts
exist (the "timeline" name is taken); sales/definition.ts:134, purchasing/definition.ts:194, app/immediate-edits.ts:
59-60 `notes`; 0045_staff_signin.sql:21-30 `staff_accounts` with `display_name` 1-120 and `status`; 0123:3-26 link
table; 0123:97-111 resolver, session principal only, granted to north_star_runtime; 0050:121 `booking_now`; 0050:390-392
and :477 `greatest` floors; 0050:398 `booking_apply`; 0050:247-256 receipts and the invocation FK; 0050:460-464
four-value replay compare; 0050:114-118 immutable trigger; 0050:27-38 owner cursors; 0050:202 and :427 projection;
0126:2 full CREATE OR REPLACE; booking-capability-executor.ts:344-349 four trust IDs; storage.ts:1014 and :1204 and
0117:285 `archived_at`; 0044:43-74 `document_versions` with `actor_id`, `record_revision`, `field_id`, `link_id`;
0048:199-204 field and category counts over all versions; schemas.ts:3309-3337 (maxCount 1-20 at :3315, 20 MB,
`visibility: 'internal'` at :3335); document-attachments.ts:641-644 and :796-806 upload authority; apps/web/src/
files-fields.ts is 148 lines; schemas.ts:826-847 value sources; :928-932 input types; :890 `multiline`; :950-959
`defaultFrom` for reference inputs; :2839 confirmation; :2849 tier; apply/lifecycle.ts:196 `o0`; billing-binding.ts:
205-220 and :507-553; patch.ts:645-693; ai-draft-kinds.ts:205, 211 and the `bindRatePlan` exception at :414-418;
semantic-operation-gateway.ts:3177-3179 absent `expectedRevision` parsed as null; serving-gateways.ts:899 HUMAN;
workflow-gateway.ts:214 AUTOMATION; `north_star_contact` 9 mentions in db/migrations; X14-CUSTOMER-LINKS.md:7 the
technician's-notes sentence; main ends at migration 0127; AGENTS.md:114 no hard-delete paths for business data.
Sibling designs, as cited: TC:157 clock-out note; TC:362-378 T7 `myName`; TC:288-298 declared rules; TC:393-397 the
`expectedRevision` pin; Q10 (TC:646-647); TC:498-503 HUMAN only. `returnsToEntry` exists on the BOOKING-SLOT-UI-1
build branch. The dependency on both siblings is stated (WL:8-9, WL:594, WL:599-600) and is buildable once
amendments 14 and 15 are in the slice 1 brief.
The WL:53-66 table's six rows are each true as far as they go. Its conclusion is not (amendment 9).

NOT CHECKED: whether a minted `custom_` permission is grantable to a non-owner role; the composition validator for a
step with no `expectedRevision`; whether document templates, reports or workflows can bind a read-model query today
(amendment 4); the risk class of an `o0` capability step in the assistant and the AGENT actor kind (amendment 7);
whether the workflow automation principal can be a staff account (item 20); whether record discussions are offered
on Customize-built types, and ADR-0088 beyond its opening (amendment 9); which other design branches raise the
composition floor; BOOKING-SLOT-UI §3.1's minted-permission text; whether a record's company can change after
creation; ADR-0047, ADR-0066, ADR-0074 contents; `withIdempotentTransaction`, which may already serialise the double
tap in amendment 12; the packet's gates; no screen walkthrough; no tests run (read-only, no pnpm).
