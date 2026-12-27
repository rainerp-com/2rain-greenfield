# ROLE-SEND-1 — A company ticks that a role may send customers the papers it can open

Status: BUILDING
CI tier: pending full
Lane 2026-12-27, `packet/ROLE-SEND-1` from `packet/ROLE-PDF-1` ee44c8318. Critical: migration `0354_role_sends` (rights, what leaves the company). Operation reader 262. The owner's yes of 26 December, off until the company ticks it. Trades: a rental desk's contract and invoice, a repair desk's job sheet.

## Questions for the owner (the rest is built; these stay closed)
1. **Registering a customer's passkey.** A customer opens a link only with a passkey that somebody of the company registered once ("Enroll contact"). That right can also replace a customer's passkey, so it is wider than sending: it stays with the owner. May a role have it?
2. **A link that asks the customer to approve or decline.** The yes says "to read or to sign", so only those two are given. May a role send that third kind too? A request for files sends no paper and stays closed.

## What exists and is reused
- The email of a paper and its reminder (0284): one press, one message, once; the passkey where people sign in; the worker and the fake sender. The links to read and to sign (0116, 0130, 0138), their passkey, their withdrawal. ROLE-PDF-1's check of a whole paper (`document_paper_by_tick`), asked again at the press.

## What is new
- **One tick, `sendPapers`**, "May send customers the papers it can open"; it needs `makePapers`. It becomes one right for each record type the SAME role reads (`permission.document_send_<type>`), and nothing else gives it.
- **Email by that right is an operation of its own**, `<action>.send_paper`, so which right was used stands in the history. The address is the one on the customer's record; a typed one is refused in SQL. Who may not see the address reads that, and never the address: not on the page, in the history, "Mark as sent" or the words the passkey signs.
- **What a role HIDES is asked in the database**, for every sender, tick or not: `paper_kept_from_roles` reads the release's own `roleReads` and the roles the person holds. Asked at the yes, at the hand-over, at the making of a link and whenever the customer opens it.
- **A role that sees only its own records** may stand beside an email and a link to read; each door asks whose the record is. Beside a link to sign it stays refused, as signature fields are.
- **Limit:** five a person in 15 minutes, as links have today (`completion`).
- **Closed in the real sign-in** under a name of its own, `roleSends`.

## Doors and functions that change
- **SQL, stated again from their last text:** `staff_choice_grants`, `staff_part_waits` (0353), `document_email_apply`, `_authority`, `_terms`, `_hand_over`, `document_emails_of` (0284), `contact_recipient` (0130), `contact_staff_terms` (0130), `signature_staff_terms` (0138), `contact_version_allowed` (0349), `contact_publications`, `contact_left_out` (0324), `contact_outstanding_grants` (0128), `contact_command_authority`, `contact_record_activity` (0116).
- **SQL, new:** `paper_kept_from_roles`, `record_kept_from_roles`, `paper_sender`, `contact_may_send`, `contact_name_shown`.
- **Code:** `role-choices.ts`, `role-reads.ts`, the email operations, executor and pages, the history of links, the role form and words, `staff-review-kinds.ts`.

## Not given
Statements, a quote's answer, signing for the company, mail to many, anything that sends by itself, a mail service, attachments beyond the paper.

## Where the neighbours meet this
- READ-LINK-90-1 states `contact_version_allowed`, `contact_staff_terms`, `contact_outstanding_grants` and `staff_part_waits` again; ROLE-SHARED-1 `staff_choice_grants` and `staff_part_waits`. One last text at the join, with both.
