Verdict: REVISE
27e838db4474f8bfebc3b8b4a8e8469d57f7606c

DESIGN READ, not the code review. In the words of the question: **GO WITH CHANGES** (line 1 uses the only other word the publishing script accepts). Keep building.
Read only, against packet/BATCH-263 088454c48; nothing was run. `M/` = db/migrations/.
The shape is right: the yes and the outbox in one commit, one handing event before the call, never a second try, an unknown end said as unknown, no new right, no network. Changes 1 to 4 are about something leaving that nobody approved, or approved in another form.

## Changes, in order of weight
**1. An AI employee can be allowed to send with no person's yes.** The owner's AI settings have a class "sends outside" that may be set to `run` (M/0156, `ai_settings_classes`; `operations-agent/src/risk.ts`, `settingsRunPlan`). "Mark as sent" already follows it. *Send by email* would fall in the same class by its name, and then goes out unasked.
Answer: this operation always asks a person, whatever the setting, and SQL refuses an AI employee, an automation and a standing run as the one who said yes. A control with the setting on `run`.

**2. The document's revision does not hold its lines.** Adding or changing a line does not move the header's revision (a line writer takes the header FOR SHARE only; this is why Issue also checks `lineSetDigest`). For a quote: the PDF is made, a colleague changes a line from 400.00 to 450.00, the revision is the same, "the one already made of this same revision" is offered and goes out with 400.00. The PDF also prints the customer, the company and the layout, which have revisions of their own.
Answer: make the PDF anew for each review (never take an older one), or take one only when its whole `inputDigest` (M/0060) is worked out again and equal. The yes binds the line set too. At the claim a type without an Issue is checked on header AND lines.

**3. The assistant must not supply an address.** The design says a document's text never becomes a recipient, but a typed address is allowed, and an assistant that reads an uploaded file can type. Answer: from the assistant the address is only ever the customer's own field, filled in by the host; a typed one only from the person's form, shown on the review as "typed by you, not the customer's address". Neither subject nor words written by the assistant go without that review.

**4. Marked as sent, or paid, between the yes and handing over.** The list of stops (design 6) lacks two:
- somebody marks the document as sent by post while the email waits: the customer gets it twice. Stop by name when a send was recorded after the yes. When one stood already at the review, the review says so.
- a reminder whose invoice was paid, credited or part paid since: the words name an old amount. For a reminder the open amount is bound in the yes and compared at the claim.

**5. The MARK-SENT-1 row can fail AFTER a real mail has gone.** `open_item_sends.sent_to` holds 200 characters, an email address may have 254; the row also needs the invocation of a confirmed press, and its writer refuses a void or a moved revision.
Answer: limit the address to 200 at the review; write the row by a small function of its own, with the invocation of the yes, that also writes when the document was voided after the handing over; the outcome is stored first and the row in the same transaction. A quote or a statement is not an open item and has no such row: say that its history is the outbox alone.

**6. "Not sent" is an end, not a waiting place.** What the fake answered must never be handed to a real sender later. State that the outcome is final and that each message keeps WHICH sender it was approved for; the review and the yes say "nothing will leave: no mail service is set up" BEFORE the press, not only in the history. With another sender at the claim than at the yes: stop by name. This belongs in slice 1, because the rows made now will still be there.

**7. An answer that comes late.** The sender answers after the lease ended and the message already says "unknown, check". The outcome must still be written over the unknown (accepted or refused), once, by the holder of that handing event. A new email while an earlier one is unknown is allowed only with "an earlier one may have gone" on the review, and the count binds it.

**8. Personal data is stored in more places than the outbox.** The yes stores its whole input, so address, subject and words also stand in the grants, the receipt and, through the assistant, the conversation. Name each place, who can read it, and put it under the same rule as "to whom" (somebody who sees the customer's name); or let the yes hold a digest and the outbox the words. For logs: a database error can echo values, so the worker logs through `workerLogDetail` only and never prints the message object. A test sends an address and a word that must appear in no log line. Say how long messages are kept.

**9. Whose customer.** "The customer is of its company" refuses every customer record that all companies share. Say: the document's own customer, of the same company or shared, archived ones refused, and readable by this person. Test two companies with the same customer name.

**10. Differences from ADR-0088 that are not named.** The design names the typed address, the changed words and the passkey. Also different: ruling R4 (one message for each approval, no batch; slice 3 ticks several), consent and a stop for customers who do not want mail (R6), and "no second table of messages" beside CONNECT-1's. The brief is newer and allows the ticking, but the ADR needs one dated amendment that says which parts wait until a real sender exists. Correct "no code of it exists on any branch": threads and participants stand in M/0063, the inbox in M/0066.

**11. How "sent" is proven without a real sender.** The one shipped sender never accepts, so the path that writes the MARK-SENT-1 row, "unknown" and the late answer would never run. Use a test sender under `test/` only (accepts, refuses, dies before, dies after, answers late), and a test that no product code can choose it. `connector-egress-sites.test.ts` must stay unchanged: that is the proof of "no network".

## Smaller
- Customer's address field is plain text: "a@x.com; b@x.com" or "Ann <a@x.com>" is refused in words, never cut to the first.
- The PDF is made by a press, never by opening the page; a person without the right to make it is told so.
- Two people at once: the second reads that a first email exists, to whom only if he may see it.
- Reminder days are part of this app's own change, not a shared setting: right. A list with nothing prepared for a reason (no address) names those documents.
- Number: the migration stream must be contiguous (`migrations.ts:248`); take the next free one in the lane, not 0285.

## For the owner, rightly asked and not decided
Before any real sender: which provider, and whether the yes needs the passkey (ADR-0088 says yes). Add to that same question: may several reminders go out on one yes.
