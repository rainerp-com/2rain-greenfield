# SEND-MAIL-1 — A document goes to the customer by email, after a person's yes

Status: IN REVIEW (code final next; gates and controls still running)
CI tier: pending full
Tier Critical (leaves the company, personal data, migration `0280_document_emails`, operation reader 203). Branch `packet/SEND-MAIL-1` from `origin/packet/BATCH-263` `088454c48`. No real email is sent: the only sender is a stand-in without network, key or dependency.

## What exists now
- **Added, not switched on.** One Customize change, `declareDocumentEmail`: this record type, this PDF layout, this customer link, the address from this field of the customer, starting subject and words, reminder days. An app without it has the same release root, no button and no new kind on Decisions.
- **Who may send:** whoever may issue. The action is worked out from the type's own Issue. A type without one (a quote) names the action that makes it final. A statement uses the permission to issue statements. No new permission; the new functions have EXECUTE for existing logins, no table has a grant.
- **Before the yes** the person reads address, subject, words and the PDF, made anew by that press, and may change the first three. The page says "Nothing will leave: no mail service is set up".
- **The yes and the outbox are one commit.** The worker claims a message in a commit of its own, then calls the sender, then writes the answer.
- **Reminders:** a list per company of unpaid documents whose chosen day has come. Each is read and approved by itself. Nothing is stored or sent for it before that.
- Used by at least two trades: rental and repair both send quotes, invoices, statements and reminders.

## Claims
1. **Once per yes.** The event "handing over" exists once per message. If the worker dies after it, the email is "Unknown, check" and never goes again; only the holder of that handing over can still answer late.
2. **Always a person,** the one who acts, on the page. Where people sign in, the same person's passkey signs exactly those terms before the worker sees it.
3. **What was read is what goes:** address, words (by digest), file, revision, lines, number of earlier emails and how many of them went or may have gone, standing send, sender, and, where the starting words name it, the amount still to pay. SQL compares all of it behind the document's lock.
4. **Stopped by name** at the handing over: voided, archived, changed (also only a line), another customer or address, marked as sent meanwhile, paid or part paid (any email whose words name what is still to pay), an earlier one gone meanwhile, corrected (statement), right lost, taken off or rolled back, another sender than the person was told of.
5. **One address,** strict form; hidden characters and line breaks refused in TypeScript and SQL; every part reaches the sender on its own, never as a header. A field with two addresses is refused in words.
6. **Another company's** document, customer or reminder is never offered or sent.
7. **"Sent" is only a real acceptance.** It writes the MARK-SENT-1 row, same key, in the name of who said yes. A quote and a statement have no such row; their history is the outbox alone.
8. **A reminder uses up its day** only when it went, may have gone or still can go. Stopped, refused by the service or not signed in time: it is back on the list with the reason. Unknown: never again by itself; a person decides with "Send by email".
9. **One way in:** no record page has a second, bare button. One message that raises an error waits five minutes and holds up no other.
10. **Logs** carry message IDs and codes, never an address, a word or a mail service's own text.

## Personal data: where it stands
Address, subject and words: the outbox `document_emails` (kept as long as the document, read only through a function, shown to somebody who sees the customer's name); the confirmation page's grant (deleted within a day after it expires); where a passkey signs, the decision's terms (kept, as every decision); the address also in `open_item_sends` once accepted. The lasting confirmation keeps a digest. Audit rows hold the email's ID and the file version.

## Design read (GO WITH CHANGES) and rulings: all eleven built
Two need a word. Change 10: ADR-0088 has a dated amendment. Change 11: senders that accept, die or answer late live under `test/` only; the two servers name the stand-in in code and no setting chooses another. Rulings: one yes is one document, so ticking several reminders together is **not** built.

## Code review
Round 1 (`980500e0c`, REVISE): a reminder that never went counted as sent; a bare button on every record page; an ordinary email with `{owed}` went out after the payment. Round 2 (`872071dde`, REVISE): a yes on a page read before the first email went. All repaired as ruled, each with a control; the smaller points too.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
@@GATES@@

## Controls (`test/evidence/SEND-MAIL-1.expected-red.json`)
@@CONTROLS@@

## Test it yourself
1. Customize, "Send by email": choose the invoice, its PDF, the customer, the field with the address, write a subject and words with `{number}` and `{customer}`. Approve and activate.
2. Open an issued invoice, press *Send by email*, open the PDF, change a word, *Review the email*, *Yes, send it*.
3. A moment later the page says "Not sent: no mail service is set up", with who, when, to whom and what.
4. Approve another and void the invoice at once: "Stopped before it was handed over".
5. With reminder days 7 and 14, open the list of invoices: *Reminders to send: some are due*. Approve one: it comes back with "Not sent: no mail service is set up". Pay it and look again: it is gone.

## Not verified
Full CI, a click-through in a real browser (the four pages were looked at in Chromium at 1000 and 390 pixels, with test values), the passkey ceremony itself for this decision (the proof is issued and consumed through the product's functions; the ceremony is proven by the staff tests), a list of many thousand unpaid documents.

## What a real sender needs (the owner chooses it later)
The company's sender address and proof that it owns the domain (SPF, DKIM); a key in the host's secret store; the message ID as the service's idempotency key; a look-up by that ID to answer "Unknown, check"; a signed webhook for bounces and complaints that stops later sends to that address; consent; size and rate limits.

## Questions for the owner
Which mail service. May several reminders go out on one yes.

## Follow-ups
- A sent email cannot be taken back; one that waits is stopped by voiding or changing the document.
- The built-in customer invoice has no "Send by email": its Issue is not the shared one.
- A PDF cannot be made when a field it prints is empty; the page says so.
- The assistant cannot prepare an email. Words are plain text. One address, no copy to others.
