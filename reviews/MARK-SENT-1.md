Verdict: REVISE
470862066d8f91c90a6d902922d27489def625ee

Round 1. Read: the ten commits after BATCH-254 `abe1ec436`, the brief, the record, ROUND-254, and the older code they call. Run: one script of my own in my own folder. It compiled the packet's own fee-note fixture and drew its record page's command bar. No database, no test file, no control was run.

## Blocking

**B1. Every record page of a customer document gets two extra dead buttons: "Mark as sent" and "Not sent after all".**
- Where: `apps/web/src/surface-contract.ts`, the loop over the whole catalog (from about line 799). It takes every capability operation whose read-back is this record type and offers it as a command. The two derived operations are now in that catalog, read back the invoice, and carry no state guard (`capabilityStateGuard` knows only Issue and stock documents). Nothing in the packet leaves them out.
- Seen in my run, buttons under "More": draft = `Issue | Not sent after all | Mark as sent | Void | Archive`; open = `Not sent after all | Mark as sent | Void | Archive`; void = the same as open.
- So a draft offers "Not sent after all", a voided invoice offers "Mark as sent", and an invoice already sent offers it again, also to people who may not issue. These buttons post only the record and its revision, never the day, way, addressee or reason. `prepareAuthorization` refuses that every time (`openItem.sendInput`). On a page without the "More" menu they stand in the open, next to the real form.
- This also contradicts claim 4 and the test's own words "A draft says nothing about sending". The tests miss it: the clicked test looks only inside the "Sent" panel, and the rental journey's `press` ignores a second button hidden in a closed menu.
- Fix: leave them out there with one line, as line 862 already does for `LINE_STOCK_DRAFT_CAPABILITY` for the same reason.
- Test: on the bound operations and on the drawn page: for draft, open, sent and void, no `capability-command` form names an operation ending in `.mark_sent` or `.mark_not_sent`. Add a control that removes the line.

**B2. "Not sent after all" does not say WHICH send it takes back, so it can take back a true one.**
- Where: `DocumentNotSentArguments` holds only `reason`; `0237_open_item_sends.sql` lines 95-125 take back `live`, whichever send stands at that moment. The revision check cannot help: by design a send does not change the document's revision.
- Example: invoice RI-7, send 1 "by email, to the wrong address". Ann opens the page, writes "wrong address" and is on the confirm page. Bob takes send 1 back, posts the invoice and records send 2. Ann confirms. Send 2, which is true, is taken back with the reason "wrong address". RI-7 is on "Issued, not sent" again and goes to the customer a second time. Nobody is told.
- It gets worse with email: the row being taken back may be one the sending job wrote a second ago.
- Fix: the send number is part of what the person confirms (`sendNo` in the form, the arguments and the assistant's contract). The function refuses in words when it is not the standing one ("This was already changed by somebody else. Open it again."). The confirm page should also show the send being taken back (day, way, to whom); today it shows only the reason.
- Test: undo of send 1, held, while another person takes 1 back and records 2; then the first confirms: refused, send 2 still stands. Control: the comparison removed.

**B3. A document taken over from an old system is called "Not sent yet", and will be sent again.**
- Where: `sentTexts` and `documentSendPanel` say it for every open document without a send; the filter in `listSharedRecords` (`notSentPlan`) counts every one. Cut-over documents are created in the state open and never went through this Issue. The database knows them: `platform.open_item_carry_ins` (0155), one row each.
- Example: a company starts with 1,200 open invoices from its old program and issues 2 new ones. Each old invoice says "**Not sent yet.** ... Send it, then record it here." The list says "Issued, not sent (1202)"; the two that matter are lost in it, and there is no way to mark many at once. READY-TO-SEND and the email job will read this same answer and offer or send 1,200 old invoices to customers who already have them.
- The record names it as a follow-up. I do not agree it can wait: the sentence is untrue, the platform can tell, and later packets build on this answer.
- Fix: a carry-in with mode `create` (not `adopt`, which was issued here) counts as "taken over, not recorded here": left out of the filter and its number, and the page says so in its own words. A person may still mark it. Decide it in ONE SQL function that the list and all later packets use.
- Test: one carried-in, one adopted and one issued document: the number is 2, and the words on each. Control: the carry-in condition removed.

## Small, fix in the same round (not blocking alone)
- S1. Claim 4 says hidden characters are refused. I ran the check: zero-width space, word joiner, soft hyphen, zero-width no-break space, Hangul filler and tag characters are all accepted, the first, second and fifth also as the WHOLE value: "Sent on ..., by email, to  ." Refuse a value that is empty once `\p{Default_Ignorable_Code_Point}` is taken out (as `surface-runtime.ts` 7700 does), and refuse those characters except joiners. The SQL checks length only.
- S2. The day has no lower limit. `0026-06-03` is accepted and stored; `0000-01-01` passes the page and fails in the database as "unavailable" instead of in words. Refuse a day before a sensible year, or at least before the document's own date with a clear sentence.
- S3. "Recorded by somebody no longer listed" is said when no staff account was found AT THE TIME of recording, so the person is not "no longer" anything. Say "Recorded by a person without a staff name". The rental journey stops its check right before the name: check the owner's name there.
- S4. Without a business calendar the page offers the UTC day and also uses it as the latest day. In the evening in Calgary it offers tomorrow, and it is stored; in Auckland a person cannot choose today. With a calendar the days are right on the page and in SQL.

## What I checked and found right
- **Who may record:** the permission, the excluded roles and the company are the Issue's own, in the gateway and again in SQL behind the document's lock. The suffix leads back only to an active operation with the Issue capability. The combined "issue and apply" is not mistaken for it; an Issue that also applies a credit (v2) works.
- **Direct database caller:** the runtime role cannot make a confirmation (only the approval issuer can), and `open_item_send_apply` needs one spent in the same transaction. No table grant. `open_items_sent` gives IDs only. `open_item_sends_of` trusts its caller for the company and the right to read, tenant-wide; newer readers (0228) ask in SQL. Note only.
- **Once:** two people wait on the row lock and the second is refused; the same press twice answers once; the key holds. Void waits on the same lock.
- **Archived:** archiving is for drafts only, so nothing issued drops off the list that way. Voided documents are off it.
- **Paging:** the filter works before the count and the page, is in the cursor's digest, and an answer that ignored it is refused.
- **"No released byte changes":** true. The payload is only read; `sending` is written only when stated, and the reader rung follows. Rolling back the program leaves two unused tables. Ageing reads change documents by status, so a send's row does not move it.
- **Free text** is escaped on the page, the confirm page and the list.
- **Controls:** all four `original` texts occur once and each removes the rule it names; the expected words are the ones the test would say. Missing: controls for B1 to B3, and for "voided" and "later than today".

## Questions named by the orchestrator
- **Supplier bills left out:** right as a default, and the record says so. The gap is real but narrow: papers WE send on the supplier side (advice of a payment, a claim for goods sent back, which SUPPLIER-CREDIT-1 now builds) get nothing unless `sending: "marked"` is stated when the type is first declared. Only the assistant's draft can do that; the form has no box, and an existing type cannot change. The other way round, "Held money" (DEPOSIT-HOLD-1) is on the customer side, so an internal paper that goes to nobody says "Not sent yet", and the owner cannot switch it off. Recommend: leave holds out by default, and make the box in Customize, also for an existing type, the next packet.
- **The email key:** the key stops a second ROW, not a second EMAIL. (a) The row means "sent" and cannot change, so there is no "being sent now". Written before the mail leaves, a crash means never sent; written after, a crash means sent twice. The email packet needs its own attempt table, with the send number reserved under the document's lock before the mail goes, and the provider given that same key. (b) This writer cannot serve it: it needs a person's confirmation from the last 15 minutes, refuses when a payment moved the revision, and refuses a voided document although the mail has left. It takes "last + 1" by itself and so could file attempt 1 as send 2. Put this in the record's follow-ups; claim 1 now reads as if it were solved.
- **28 days:** the list has no age. READY-TO-SEND should sort by document date and say how long each has waited.
- **Speed:** every opening of such a list also counts, and the function reads ALL sends of that type in every company of the tenant (it cannot be folded into the query, and the planner assumes 1,000 rows). Fine for thousands. Measure with 50,000 sent before READY-TO-SEND runs it for several types at once.

## Join notes
- **BATCH-256:** migration 0237 becomes 0243 (file name, the four controls, comments that say 0237, the snapshot). Reader 147 is taken; 152 is the last used, so 153. `CLASSIFIED` 1629 + 4, plus new controls. The merge conflicts in `package.json`, `document-posting-engines.ts` (keep both reader floors), `expected-red-live-target.test.ts` and `reachability-producers.ts`; then `regen-shared`. `learn-tour` count for that file: 3 to 5.
- **No function is restated by two of them:** this packet only adds functions. It relies on `time_holds`, `booking_projection`, `business_calendar_at` and `open_item_consume_grant`; none of the named branches replaces them.
- **CREDIT-PART-1:** its new trigger on `open_item_approval_grants` leaves other capabilities alone (read). Its bindings copy the whole item, so `sending` must stay in every copy: test a credit type with `credits` and `sending: "notMarked"` together.
- **SUPPLIER-CREDIT-1:** conflicts in `pilot-composition-root.ts` and the test lists. `item.returned` and `sending` must both survive its rebinding of the Issue. It has "send back" files and words: keep "sent" and "sent back" apart on the page of a goods return.
- **BILL-AT-CAP-1:** conflicts in `component-registry.ts` and `surface-runtime.ts`: both add a panel and list notes; keep both in the line that draws the command bar's extras. Its bills are drafts and must be issued before they count here.
- **SCHED-3A:** a standing robot may never be the person on a confirmation in this table, so a nightly run can draft but can never record a send here. That is right; say so in READY-TO-SEND. Its list of columns that name a person (trigger `standing_never_a_person`) must also get `recorded_by` of the two new tables.
- **SHARED-NAMES-1:** "to whom" is free text shown to everybody who may read the invoice, in words also in the audit row. A person for whom the customer's name reads "not shown to you" will still read it here. Decide at the join: hide "to whom" when the customer link is withheld, with a test.
- **Tests the join needs:** marked by a person with only the Issue right on a design with CREDIT-PART's credit; the list with `sending` together with a running-charge column; B1's check on a page with BILL-AT-CAP's panel.

## Not verified
Any run on PostgreSQL, the clicked journeys, the four controls red, the query plan with many rows, a narrow screen, what a dead button of B1 shows after its confirm page (read only: it is always refused).
