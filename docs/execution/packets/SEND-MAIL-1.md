# SEND-MAIL-1 — A document goes to the customer by email, after a person's yes

Status: DESIGN (building goes on; a reader answers on claude/review-SEND-MAIL-1)
Tier Critical (leaves the company, personal data). Branch `packet/SEND-MAIL-1` from `origin/packet/BATCH-263` `088454c48`.

## Start
- Exists: "Mark as sent" and its append-only row (`platform.open_item_sends`, 0243); a record's PDF, made from a released layout and stored as an unchangeable version with its SHA-256 (0044, 0060); frozen customer statements (0124); single-use confirmations (0076, 0213); the shared worker, in the demo and in the staff deployment.
- Missing: nothing in the app sends or prepares an email. ADR-0088 describes it; no code of it exists on any branch.
- Used by at least two trades: a rental company and a repair shop both send quotes, invoices and reminders. No trade is named in code.

## Design
1. **Added, not switched on.** One new Customize change, `declareDocumentEmail`: for this record type, with this PDF layout, to the customer behind this link, address from this field of the customer, starting subject and words, and (slice 3) reminder days. An app without it has the same release bytes and no button. A release that has it needs operation reader 203.
2. **Who may.** Whoever may issue the document: the button is an operation worked out from the type's own Issue, with that Issue's permission and role exclusions, as "Mark as sent" is. A type without an Issue (a quote) names the move that makes it final; whoever may make that move may send. No new permission.
3. **What is read before the yes.** Press *Send by email*. The app makes the PDF of the document as it stands (or takes the one already made of this same revision), and shows address, subject, words and that file. The person may change address, subject and words. The next page shows them exactly as they will go; *Send* is the yes. The confirmation binds address, where it came from, subject, words, file version, SHA-256, document revision, and how many emails of this document existed.
4. **The yes and the outbox are one commit** (`platform.email_messages`, 0285, append-only). SQL locks the document and checks again: right, state, revision, the file is this record's own of this revision, the customer is the document's own and of its company, the address still stands on the customer when it came from there, and the count of earlier emails. A second person, or a second press, is refused by that count or answered by the same receipt.
5. **Handing over.** The worker claims a message by writing its single *handing* event, commits, then calls the sender, then writes the outcome. That event can exist once, so a message is handed over at most once. If the worker dies in between, the message becomes **"unknown, check"** after its lease and is never handed over again.
6. **Stopped by name** at the claim, behind the document's lock: voided or no longer in a stage it may be sent in, archived, changed (a type without Issue), customer changed, address on the customer changed, the person may no longer send, or the live release no longer has the change (rollback).
7. **The sender** is an interface with one implementation, a fake: no network, no key, no dependency. It answers "not sent", and the page says "Not sent: no mail service is set up". Only a real acceptance writes the MARK-SENT-1 row (same table, same key, `way = email`, in the name of the person who said yes), and only if none stands. The fake never marks a document as sent.
8. **Nothing in a document or a customer's text becomes a recipient or a header.** One address, strict form; subject on one line; control and hidden characters refused in TypeScript and in SQL; address, subject, words and file reach the sender as separate values, never as a composed header.
9. **History** on the document: who, when, to whom, subject and words, which file, what became of it. To whom and the words are shown only to somebody who sees the customer's name (the BATCH-257 ruling). Logs carry message IDs and reason codes only.

## Slices
1. Outbox, fake sender, worker, one issued invoice, Customize form and draft. 2. Credit note, quote, customer statement. 3. Reminders: a list worked out from issued, unpaid documents whose due date passed by the chosen number of days; each is read and approved, one by one or ticked together, every one with its own confirmation; a paid or voided one leaves the list by itself.

## Where this differs from ADR-0088 (for the reader and the owner)
The brief (released by the owner 2026-12-23) allows a typed address and changed words, and asks for the ordinary confirmation. ADR-0088 allows neither and wants a passkey for each outward send, on CONNECT-1's message record. While the only sender is the fake nothing can leave, so nothing irreversible is decided here. **Before a real sender is connected the owner decides whether the yes needs the passkey**; it would be asked at step 3, and the outbox stays as it is.

## What a real sender needs (the owner chooses it later)
The company's sender address and the proof that it owns the domain (SPF, DKIM); a key in the host's secret store, never in the release or a log; the message ID given to the provider as its idempotency key; a way to look a message up by that ID, to answer "unknown, check"; a signed webhook for bounces and complaints, which stops later sends to that address; size and rate limits.
