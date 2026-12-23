Verdict: ACCEPT
7c28e357c81d07475862ad0ede394dadc146c57d

Round 2. Read: the three code commits after 470862066 (8bf4c0960, 31f338315, 10ae1d616), the record commit, what the merge e5ac7a226 changed by hand (only generated test lists), and the older code they rest on (0076, 0073, 0155, the assistant's planner, the list statement). Run: two small scripts of my own in my own folder (the hidden-character rule; each control's text counted). No database, no test file and no control was run by me.

## The three blocking defects of round 1

**B1, dead buttons: closed at the cause.** The one loop that turns the catalog into buttons (`surface-contract.ts` 866) now leaves out both sending operations, by capability, whatever the state. I went through the other places in the web app, the pop-ups, workflows and Customize that read the catalog: each looks for a named operation, another kind of effect or another block, so none offers them. The test reads the whole page of a draft, an open, a marked and a voided document and the list, and first checks that the page does carry its normal buttons. It fails without the line.

**B2, the undo that takes back a send nobody saw: closed at the cause, on every route.**
- What is bound: send number, day, way, to whom, name of the recorder, and the reason. The person reads all of it on the confirm page; the number comes from the page they opened.
- What SQL compares: behind the document's row lock, everything except the reason must equal the standing send exactly, with no extra key; 0076 has already compared the whole confirmation with the request. Otherwise "This was already changed by somebody else."
- Things that change in between: the name is the one STORED with the send, so renaming a person changes nothing; a send row can never change; the undo compares no "today", so midnight changes nothing. For a new mark the day is checked again when it is written, and a later day only makes the limit wider.
- Direct request: all five values are required. Assistant: the host looks the standing send up and adds it; a plan in which the model names a number itself is refused.
- The test is the review's own story (held confirm page, Bob takes back and records again, Ann confirms), and also tries send 2 with other words.

**B3, documents from an old system: closed at the cause.** One SQL function, `open_items_not_waiting`, answers for the list's rows, its number, its paging, the export and the page. I checked each case:
- carried in (mode `create`): not waiting, page and list say "Taken over from your old system; sending is not recorded here", can still be marked, also when partly paid later;
- adopted: 0155 demands that its Issue happened here, so "waits" is right;
- voided and draft: left out by the list's own state test; archived: only drafts can be archived;
- partly paid or paid, issued here: still waits, as it should;
- another company: the function gives IDs only, the list keeps its own company, and the page's reader matches the company of the send and of the carry-in in SQL;
- a names-only role (SHARED-NAMES-1) opens shared types only, never a document type.

## Small points of round 1
- **Hidden characters:** refused alone and inside, in the one check every route passes before the database. Joiners inside a name stay allowed, alone refused.
- **Day before the document:** SQL compares with the date field the posting rule names, read in the same locked statement; the page says it earlier. A year before 2000 is refused in words everywhere.
- **Company day:** offered only when known; otherwise the page names the UTC day and "(UTC)" stands behind "recorded on". SQL then allows up to the furthest time zone.
- **Held money:** left out by default. The test looks at the only counter account of the type; Customize offers that account to no other kind of document, so no ordinary invoice is lost by it. Supplier bills: unchanged, out by default, `sending: "marked"` gives it.
- **`sending` on an older program:** written only when stated; then the catalog asks for the new reader and an older program refuses the release instead of misreading it. Without it no byte changes.

## Controls: all eight genuine
Each `original` stands once in its file, each replacement removes exactly the rule named, the words expected are the ones that assertion prints, and no name is taken in batch 256. The four older ones still hit the same rule after the rewrite. Not covered by a control (tests exist): voided, later than today, hidden characters.

## Notes, none blocking
- N1. "A type without a posting rule names none" is not quite true. A type may state a document date and have no posting rule yet; the binding does not carry it, so there an invoice of 1 June can be marked as sent on 5 January. Wrong only if a person types it, and it can be taken back. Say it truly in the record, or read the date from the type when READY-TO-SEND sorts by it.
- N2. No test uses a person who HAS a staff name: the rental journey still stops at "Recorded by " (round 1 asked for the name), and the PostgreSQL tests run without one. By reading, name and comparison are right. Finish that line at the join: check the owner's name, and take one send back there.
- N3. The assistant: "nothing is recorded until a person says yes" holds for the ordinary assistant. An AI employee whose owner set "sends outside" to run without asking will record it alone. That is the owner's setting; add it to claim 7.
- N4. Emoji with a colour selector and some rare Japanese name characters are refused as "hidden". Blank Braille (U+2800) is accepted as the whole addressee. Both rare.
- N5. `open_items_not_waiting` may name one document twice (sent and carried in), and it says nothing about state. READY-TO-SEND and the email job must also ask for issued and not voided. Put that in its comment.
- N6. A carried-in document marked by hand and then taken back is "taken over" again, not "not sent". Acceptable; READY-TO-SEND should know.
- N7. Two comments (`open-item-schema.ts` 62-64, `open-item-role.ts` 79) still say only supplier documents are left out; add held money.

## Join notes for BATCH-257 (tried with `git merge-tree`, no tree touched)
- **On BATCH-256 (3dde5f84b)** four files conflict: `package.json`, `document-posting-engines.ts` (keep both imports and both floors), `expected-red-live-target.test.ts`, `reachability-producers.ts`. Then `regen-shared`.
- **Migration:** 0237 becomes 0243. The old number also stands in seven controls' `file`, and in comments of `canonical-model/src/document-send.ts` (3), `postgres-provider/src/document-send.ts` and `module-runtime-interpreter.ts`.
- **Reader, merges SILENTLY and then protects nothing:** `DOCUMENT_SENDING_OPERATION_READER = 147`. Numbers are checked for doubles only within one family, and 256's own 147 is a page reader, so no test speaks. But batch 256 already runs operation reader 152: with 147 a program of batch 256, which does not know `sending`, would accept a release that states it. Set 153 and look at the rung table afterwards.
- **Counts:** `CLASSIFIED` 1629 + 7 = 1636. Tables 316 + 2 = 318. With SCHED-3A + 21 and + 2 tables; with LOT-SERIAL-2 + 2 and + 1 table. Shards end at 251: `document-sends-carried` is a new file and needs its place.
- **No function is restated by two of them.** This packet only adds functions. It rests on `time_holds`, `booking_projection`, `business_calendar_at`, `open_item_consume_grant`; none of SCHED-3A, SHARED-NAMES-1, BILL-AT-CAP-1, LOT-SERIAL-2 or 0237-0242 of batch 256 replaces one.
- **SCHED-3A:** conflict only in `CLASSIFIED`. Its trigger list must get `('open_item_sends','{recorded_by}')` and `('open_item_send_withdrawals','{recorded_by}')`, in whichever migration runs LATER, because the trigger needs the table. Nothing will warn: its "new person column" test looks for names like `decided_by` and `set_by`, not `recorded_by`. Widen that pattern with the join. Today a robot is already stopped one step earlier (it can hold no confirmation); the email job will not have that step.
- **SHARED-NAMES-1 (in 256): "to whom" is NOT hidden** where the customer reads "not shown to you"; it is free text on the page, in the history of sends and on the undo's confirm page. A role with the names box sees the customer's name anyway, so only a role without it is concerned. Hide "to whom" when the record's customer link is withheld, with a test; the undo must then be refused or shown without it, never half.
- **BILL-AT-CAP-1:** conflicts in `ci.yml`, `component-registry.ts`, `surface-runtime.ts`, `package.json`, `reachability-producers.ts`, `learn-tour.test.ts`. Keep both panels in the line that draws the record page's extras, and both list notes.
- **LOT-SERIAL-2:** conflicts in `pilot-composition-root.ts` (both gateways), `package.json`, `CLASSIFIED`, the tenant manifest and `reachability-producers.ts`. It also uses migration 0237 and readers 147/148: give it 0244 and 154/155 if it joins after this one.
- **Tests the join needs:** B1's page test again on the joined tree with BILL-AT-CAP's panel; a credit note with `credits` and `sending` together; "to whom" for a role without the customer's name; a robot refused in both `recorded_by` columns.

## Not verified
Any run on PostgreSQL, the clicked journeys, the controls red, the schema snapshot against a real database, a list with many thousands of sends (measure before READY-TO-SEND), a narrow screen.
