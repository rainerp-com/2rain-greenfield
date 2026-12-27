Verdict: ACCEPT
8f4f8051ffa166d6b26e46903f64c65591c964e1

This is a read of the DESIGN (there is no code yet). It keeps exactly to the owner's yes: one tick, off, only papers the same role may open, no statement, quote answer, mass mail, automation or mail service, and closed in the real sign-in as `roleSends`. Build on. The points below bind the code; the code review will look for each. Read only; nothing was run.

## Points that bind the code, each with its smallest cure
1. **Two functions are missing from the list, and without them the email never leaves.** 0284 finds the document by cutting the ending `.send_email` off the operation, at five places: apply (270), authority (384), consume (405), hand-over (448), answer (538). With `<action>.send_paper` the target is empty. In `document_email_consume` the passkey yes can then never be spent; in `document_email_answer` the document is not locked before "sent" is written. `document_email_apply` also demands the old ending. Cure: ONE helper that turns either ending into the action, used at all five; put consume and answer in the list; a test through the signed-in store, not only the local one.
2. **Which right is asked.** Apply, authority and hand-over ask the Issue right today. For `send_paper` they ask `document_send_<type>` in the document's own company, at all three moments, chosen by the STORED operation, never by what the page says. `send_paper` refuses a target with `statementSurfaceId`.
3. **Which check of the paper.** Apply asks `document_generated_allowed`, which a tick holder does not pass; hand-over asks about the file only for types without an Issue. For `send_paper` both ask ROLE-PDF-1's whole-paper check, for issued types too, as the person who sent it, and put the principal back afterwards.
4. **"The release's own `roleReads`" must be the COMPILED list.** The company's design names only the field it hides. What is worked out from it (a line amount, a total, a copied or starting value) is added by `compiledRoleReads` and stands in the query catalog (`projection-family.query-catalog`, key `roleReads`). Reading the design's own list, as 0349 line 56 does for another question, would let a printed total made of a hidden price go out. Cure: read the query catalog of the release; a value is hidden only when every live role that lets the person read that type in that company hides it, as `fieldsHiddenFromRoles` does; whose record it is follows `own` with its `parentRelationId`. What cannot be worked out refuses.
5. **Links: say which checks the tick replaces and which stay.** Today making and opening a link asks four RIGHTS a tick holder lacks: `northstar.contacts:permission.issue`, the view and download of the type, `document_generated_allowed`, and `customer_disclose_permission` for every printed field. The tick may stand for these, and only for a view or a sign link on this record's paper. The rules of the DESIGN stay for everybody: `disclosedFieldIds`, nothing left out, template and revision, the scan, the company's name.
6. **Withdrawing.** `contact_staff_terms` with `revoke` asks only the general right. For a tick holder: only links to read or to sign, on a record and paper this person may open now. Not an approve link, a file request, nor the voiding of a signature.
7. **The limit for emails has no place yet.** `completion` is counted by the identity service when a passkey is used (`staff-identity.ts` 923); the yes of an email in the local store does not pass there. Cure: count the person's own `document_emails` of the last 15 minutes in `document_email_apply`, reminders included, behind a lock on the person, so that two presses at once cannot make six.
8. **The hidden address.** Who may not see it gets it nowhere: not in `document_emails_of`, the review, the passkey words, a refusal, nor as a digest (a digest of address and words lets a guess be tested). "Mark as sent" already leaves it out (`document-send.ts`, `mayReadAddressee`). The press says "the address on the customer's record"; if the address changed since the page was opened, the press is refused without telling either one.
9. **An address changed by the same person.** With this tick AND "add customers and suppliers" (ROLE-SHARED-1) one could first correct the customer's contact text and then send there, where the design uses that field as the email address. That walks round "a typed address is refused". The cure stands in ROLE-SHARED-1, point 6; here one test with both ticks.
10. **Taken off, said in words.** A link is asked under its maker at every opening (`contact_live_grant`), so taking the tick off also stops that person's open links, a contract waiting for a signature included, and a queued email. That is the safe side and is how it works today; the form must say it before the owner takes the tick off.

## Walking round it: closed
`document_email_apply` demands the page's channel, a person who is the principal, no AI employee, and a yes spent in the same transaction; links need a staff session with a passkey. A file, the assistant, a linked step or an automation cannot send. Keep that text word for word for `send_paper`.

## The two questions
Both rightly put and rightly closed meanwhile: registering a customer's passkey, and links to approve or decline.

## Tests owed
- The scene of ROLE-PDF-1's review: a role with a hidden price and the ordinary right to send, a manager's paper, a typed address, straight at the database: refused.
- A printed TOTAL made of a hidden price, by email and by link: refused. Two roles of which one shows the price: allowed.
- `send_paper` with a typed address, for a statement, in the other company, on another's record (own records only), by an AI employee: each refused in SQL.
- The tick taken off between the yes and the hand-over: nothing leaves. A double press: one email. The sixth in 15 minutes: refused.
- The whole email journey in the signed-in store with the row `roleSends` opened by the test, and refused with it closed.

## Join notes
- `contact_version_allowed` and `contact_publications` are stated again by batch 278 (0353_link_rests, `contact_paper_ended`); READ-LINK-90-1 states `contact_version_allowed`, `contact_staff_terms` and `contact_outstanding_grants` again. The last text holds all three.
- `staff_choice_grants` and `staff_part_waits`: one last text with the rows of ROLE-PDF-1, ONE-SHOP-ROLE-1, ROLE-SHARED-1 and this one.
- SOLE-GIVER-1: a role with "Correct job time" and this tick stays refused for oneself; one line in its test.

## Filed
- The record says `staff_part_waits` (0353) and its own migration is 0354; numbers are given at the join.
