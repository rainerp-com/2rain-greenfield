# ROLE-SEND-1 — A company ticks that a role may send customers the papers it can open

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Lane 2026-12-27, `packet/ROLE-SEND-1` from `packet/ROLE-PDF-1` 4e4942a3c. Critical: migration `0379_role_sends` (rights, what leaves the company). Operation reader 262. The owner's yes of 26 December, off until the company ticks it. Trades: a rental desk's contract and invoice, a repair desk's work sheet. Design read ACCEPT at 8f4f8051f with six binding points; each is in the code. Code read at 9b41f2d9f: REVISE, one blocking point (427d55e01), cured by claim 5. Cure read at d44ad9326: ACCEPT (f73c58822), with one small cure, made: who opens the paper without the tick too, but may not issue, was always refused by email. **Joined in BATCH-281: the migration is `0379_role_sends`, operation reader 273; `contact_version_allowed` and both terms functions keep READ-LINK-90-1 and batch 278.**

## Questions for the owner (these stay closed)
1. **Registering a customer's passkey.** A customer opens a link only with a passkey that somebody of the company registered once ("Enroll contact"). That right can also replace a customer's passkey, so it is wider than sending and stays with who has it. May a role have it?
2. **A link that asks the customer to approve or decline.** The yes says "to read or to sign", so only those two are given. May a role send that kind too? A request for files sends no paper and stays closed.

## Claims
1. **One tick, `sendPapers`**, "May send customers the papers it can open"; it needs `makePapers`. It is one right for each record type the SAME role reads (`permission.document_send_<type>`). Nothing else gives it, the owner's seat included.
2. **The email by the tick is an action of its own**, `<action>.send_paper`: which right was used stands in the history, and each step asks for that one, in the document's own company, by the STORED action. One helper (`document_email_stored`) reads both endings at every step. No statement.
3. **Only to the address on the customer's record.** A typed one is refused in SQL. Who may not see it reads "the email address on the customer's record, which is not shown to you", never the address: not on the pages, in the history, under "Mark as sent", where the passkey signs, nor as a digest. If the customer's record changed since the page was read, the press is refused and neither address is told. Who may not see the customer's name does not send.
4. **What a role hides is asked in the database, of every sender**, tick or not: the compiled `roleReads` of the live release (so a total made of a hidden rate counts), over the roles the person holds in that company, and whose record it is. Asked at the yes, at the hand-over, when a link is made and whenever the customer opens it.
5. **One question for every way out: what opens for this person.** A price copied from a customer's agreed price, or made from an item's cost, is kept back by the person's own reads, which only the document gateway knows (`fieldsWithheldFrom`). So the gateway asks `mayOpen` and notes in `platform.paper_openings` that this version opened for this person, under this release and these rights; it is chosen over a second copy of those rules in SQL because one rule cannot drift from itself, and the identity service cannot call the gateway. By the tick nothing goes without a note that stands: not offered on the page, refused at the review and at the yes, for a link, its replacement, a request to sign and an email. Any change of rights or design ends every note, an hour does too, and a paper signed since is not sent again. Who sends without the tick keeps today's way.
   Links to read and to sign are sent, replaced and withdrawn. The tick stands for four rights: `northstar.contacts:permission.issue`, view and download of files, the read of the company in `document_generated_allowed`, and `customer_disclose_*` for each printed field. The rules of the design stay for everybody: disclosed fields, nothing left out, template and revision, scan, the company's name.
6. **The customer signs what the desk sent.** `contact_sign` asked the old right again, so no such contract could be signed, and its receipt named the parties by ID; both cured. A price that changed since is not signed.
7. **Five a person in 15 minutes**, emails counted in the database, reminders included; links as before (`completion`).
8. **Taken off**, the next press is refused, an email that waits is stopped, and open links stop, one that waits for a signature included. The form says so.
9. **A role of its own records** may stand beside an email and a link to read. Beside a link to sign it stays refused, as signature fields are.
10. **History:** who, when, which paper, to whom; links name the contact and the paper too.
11. **Closed in the real sign-in** under `roleSends`, also where `rolePapers` is open.

## Doors and functions that change
- **SQL, stated again from their last text:** `staff_choice_grants`, `staff_part_waits` (0353); `document_email_apply`, `_authority`, `_terms`, `_consume`, `_hand_over`, `_answer` (0284); `contact_recipient`, `contact_staff_terms`, `contact_sign`, `signature_parties` (0130); `signature_staff_terms` (0138); `signature_sign_body` (0237); `contact_version_allowed` (0349); `contact_publications`, `contact_left_out` (0324); `contact_outstanding_grants` (0128); `contact_command_authority`, `contact_record_activity` (0116, one column more).
- **SQL, new:** `document_email_stored`, `paper_kept_from_roles`, `record_kept_from_roles`, `only_own_records`, `roles_that_read`, `live_role_reads`, `paper_sender`, `contact_by_role`, `contact_may_send`, `contact_name_shown`, `contact_sent_as_before`, `contact_paper_asks`, `paper_opening_rights`, `_note`, `_stands`; the table `paper_openings`; the column `document_emails.to_not_shown`.
- **Code:** `role-choices.ts`, `role-reads.ts` (claim 9), the email operations, executor and pages, `document-attachments.ts`, `document-send.ts`, the history of links, the role form and words, `staff-review-kinds.ts`.

## Decisions
- Who may issue a document and opens its paper without a tick sends as before, and may type an address. Who opens it by the tick alone sends by the tick.
- Withdrawing asks for the paper as well: a role withdraws a link of a colleague too, if it could send it.
- Customer B's pins: `schema` and `words` of the assistant moved: one more choice and its sentence, nothing else.

## Where the neighbours meet this
- One last text at the join, with every row: `staff_choice_grants` and `staff_part_waits` (ROLE-SHARED-1, ONE-SHOP-ROLE-1, READ-LINK-90-1); `contact_version_allowed`, `contact_staff_terms`, `contact_outstanding_grants` (READ-LINK-90-1; batch 278 also `contact_publications`); the line that asks `paper_opening_stands` stays in both terms. A link of 90 days made by a role ends when its maker loses the tick or the record.
- **Owed at the join:** a role with this tick AND ROLE-SHARED-1's "add customers and suppliers" must not write the field the email goes to (its point 6); that tick does not exist here, so the test of both belongs there. SOLE-GIVER-1: one line in its test.
- Migration 0354 and reader 262 are given at the join.

## DEBT TO REPLACE (RULE ZERO, the owner's rule of 27 December 2026)
This piece draws no page of its own. It adds lines and one hidden field to two hand-made things that general blocks must replace: the email page and panel of SEND-MAIL-1 (`apps/web/src/document-email.ts`) and the buttons for customer links on a record.

## Filed
- Any change of rights in the company ends every note, so an open confirmation page may ask to start again. A page with links asks and notes up to 20 papers a link.
- READ-SCOPE-1's rule counts a field that ONE role hides as hidden from every role of own records of that type; too little is shown. The database keeps to the same rule.
- For who sends without the tick the database knows the live rules only: a value copied from a hidden field under a rule taken off since is refused by the page alone. By the tick the note refuses it.
- A design with a link that shows a total of a hidden field is refused when it is drafted, in either order, so that scene has no paper to send; the test proves the refusal.
- A right to price lists or costs taken away later stops the next press; it does not end a link that is open, nor an email between its yes and its hand-over. The tick, the record and what the role hides are asked there too.
- "Only somebody who may issue this document can send it" does not mention the tick.
- The confirmation page for links refuses in one sentence without the reason, as for everybody.

## Controls (`test/evidence/ROLE-SEND-1.expected-red.json`, 20)
Each run red for its declared reason and green again when restored, `role-sends-` before each name: hidden-by-email, compiled-list, own-records, typed-address, changed-unseen, limit, right-of-the-tick, address-to-the-passkey, address-in-the-history, read-and-sign-alone, links-ask-the-tick, withdraws-its-own-kind, to-whom, wait-in-sql, wait-in-the-worker, old-price-signed, link-asks-what-opens, signature-asks-what-opens, email-asks-what-opens, opened-otherwise-asks-too. Five of them first failed as written and were corrected, not the code: two named a test that another check guards as well, one left out a test that also fails, one named the wrong failure text, one broke the SQL by itself.
Older controls follow the functions restated in 0354; two whose text changed were run red and restored (`x14-sign-source-current`, `papers-linked-figure-undisclosed`). The others are only proven to name live text, once each: the orchestrator's run proves their reds.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`: clean. Schema snapshot written from 354 migrations.
- PostgreSQL, tests passed, none failed. Mine: role-sends-email 11, role-sends-links 8, role-sends-prices 4, role-choices-role 1. On the final code also role-papers 9, role-papers-later 1, document-attachments 24, document-emails 13, document-email-kinds 8, document-email-reminders 9, contract-draft 4, migrations 10, role-reads 12, staff-finished-goods-closed 1, staff-owner-document-grants 1, signature-slot-consent-floor 12, customer-link-browser 1, contract-sign-browser 1, linked-paper-clicks 1, starting-values-withheld 7, owner-clicks-contract-money 1.
- Before the last small cure, which changes only the opening of a file: contract-signatures 28, customer-link-views 1, -decisions 30, -days 10, -uploads 1, linked-paper 12, linked-paper-signed 6, role-papers-email 1, role-choices 12, role-choices-files 9, document-sends 17, document-sends-carried 5, document-send-back 7, document-templates 9.
- Unit 5836 passed, 1 failed (`merge-points-at`: the new table had no answer; given, 5 of 5). Integration 483 passed. Part pairs 1439 passed.
- Architecture 449 passed, 8 failed: the lock, lease and stale-container tests, which need real Docker; the same 8 fail on 4e4942a3c without this piece. Compiler 246 passed; its 2 compile budget tests refuse to measure on a busy machine and passed on an idle one (1.3 s and 0.7 s of 5 s).
- Not run: the other PostgreSQL files, a real mail provider, a real passkey device.

## Test it yourself
1. As the installer: `staff open-kinds --ruling "<whose yes, where, when>" roleChoices rolePapers roleSends`. As the owner: Customize, "Staff role", tick "May make and open papers of records it reads whole" and "May send customers the papers it can open"; approve, and give the role on Decisions.
2. As that person: open an issued invoice, press "Send by email", read to whom and which paper, "Yes, send it". Type nothing: there is no address to type. Take the box off: the next press is refused.
3. Or run (4 min) `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/role-sends-email.test.ts`; the links: `role-sends-links.test.ts`, the prices: `role-sends-prices.test.ts` (7 min each).
