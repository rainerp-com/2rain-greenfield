Verdict: REVISE
980500e0c3c7c0749651b4421438a50f5e5d38d1

Code review, round 1. By reading only, `088454c48..980500e0c`; nothing was run. `M` = db/migrations/0272_document_emails.sql.
The core holds: I found no way for an email to leave without a person's yes, twice, to another address, or through a real service. Three defects have to be repaired; none of them sends something nobody approved. All three repairs are small.

## Must be repaired

**1. A reminder that never went counts as sent, and cannot be sent again.**
`document_reminded` (M) counts every reminder that has no `stopped` event. Two ends that surely sent nothing have none:
- `lapsed`: where people sign in, the yes waits one hour for the passkey. Not signed in time: no queue row, no event, but `reminder_days` counts.
- `notSent` (`refusedByService`, `noMailService`): "it surely did not go", and it counts.

Example: reminder days 7 and 14, invoice of 500.00, 8 days late. Ann says yes at 10:00 and signs nothing. At 11:01 the page says "Not signed in time, nothing was sent". The invoice is off the list of reminders; a second try is refused with "This reminder is no longer due: the document was paid, reminded or changed", which is untrue. It returns only at day 14; with one chosen day, or after the last one, never. The comment in M says "After that the person starts again": she cannot.
Repair: count only what may have gone or still can: in the queue, handing, sent, unknown, or still signable. Tests: lapsed then again; refused by the service then again; unknown still counts. One control.

**2. A second, bare "Send by email" button stands on every such record, also on a draft and a voided one.**
`readCompiledSurfaceDataBinding` (apps/web/src/surface-contract.ts:885) leaves out `DOCUMENT_SEND_CAPABILITY` because its panel owns the inputs. The new `DOCUMENT_EMAIL_CAPABILITY` is not left out. The derived operation is active, is a `command`, reads back the document, has a precondition that is always true and no stage guard, so `renderCommandBar` draws it next to Void. It posts no address, words or file, so it can only be refused; nothing goes out. The statement's operation reads back the customer, so the same button stands on the customer's page.
The tests miss it: they look for `data-document-email` on the record page, and for `.send_email` only on the list.
Repair: the same one-line exclusion, and a test that no record page (draft, issued, voided, customer) holds `data-operation-id="….send_email"`.

**3. An ordinary email that names what is still to pay goes out after the payment.**
`{owed}` is allowed in the ordinary subject and words, but the amount is compared at the handing over only when `reminder_days` is set. For a type with an Issue the revision is not compared either, and a test asserts that a payment does not stop the email.
Example: the words start "{owed} is still to pay" and are filled with 500.00. Yes at 10:00, the customer pays 500.00 at 10:20, the passkey at 10:40: the customer is asked for 500.00 he has paid. This is the case that design change 4 closed for reminders.
Repair, the smallest: refuse `{owed}` outside the reminder's words, in the one binder, in words. Or bind the amount in every yes whose starting words name it. An invoice without that amount may still go after a payment; that is right.

## Smaller, same push if easy
- The packet record still has `@@GATES@@` and `@@CONTROLS@@`, so no control is shown to have been red yet.
- The head of M says address, subject and words stand "nowhere else for good". The record rightly says the passkey decision's terms keep them too, and `open_item_sends` the address. Correct the comment.
- `document_email_reminders` checks no right, and its `total` is printed as it is: somebody who may not read some of the invoices still sees how many are due. Say "more" instead of the number, or count what was read.
- One message that raises an error in `document_email_next` is the first one again at each pass and holds up the whole outbox of that environment. I found no way to cause it; a later due time after an error would close it.
- Design change 11 asked for a test that no product code can choose another sender. True by reading (four fixed uses of `NO_MAIL_SERVICE`), but I found no such test.

## Looked at and right
- **The yes.** The grant is spent in the same transaction, channel UI, the person who acts is the person who confirms, no AI employee; a trigger refuses robots in the table too. The assistant's list of actions does not hold it.
- **This paper, address, text.** Digest of address, subject and words worked out again in SQL; file digest, template, release, header and every line compared. A quote is compared again line by line at the handing over.
- **Once.** Event 1 exists once per message and is committed before the sender is called; no answer becomes unknown and is never returned again; only the ticket holder may answer late. Two people: the document's lock, the waiting check and the count of earlier emails.
- **Stopped by name:** voided, archived, moved on, another customer or address, marked as sent, right lost, rolled back, other sender; a reminder's amount; a corrected statement.
- **By hand:** reminder of 50.00 approved, 10.00 paid, 40.00 <> 50.00: `amountChanged`, due again with 40.00. Two people with `earlier` = 0: the second is refused, waiting first, and by the count (1 <> 0) afterwards.
- **Injection.** One strict ASCII address, no line break or hidden character in address or subject, the same rule in SQL; names are filled once; parts reach the sender apart; pages escape them.
- **Another company.** Company from the stored document, right asked in that company, customer of the same company or shared. A typed address is shown as typed by the person.
- **No real sender.** No network, key, setting or environment variable. A message keeps the sender it was approved for.
- **Who reads it.** Tables without grants; address and words only for somebody who may see the customer; logs hold IDs and codes.
- **Customer links** are not offered in the words. **Passkey:** same person, exactly these terms, one hour, once; the worker checks the signature itself. Its control changes the rule, and its kill is the right one.
- **Rights.** The permission and role limits of the type's own Issue or final action; statements use their own. No new right, account, tax or shared setting; an app without the part has no key in its catalog.
- "Mark as sent" keeps its behaviour after the shared part was taken out of it. The seven mutated texts in M that I counted stand there exactly once.

## For the join
Migration 0272 and reader 203 are provisional; `line-host.test.ts`, `CLASSIFIED` (1827), the table count (334), the CI evidence split for shards 302 and 303 and the button counts in `learn-tour.test.ts` collide with other pieces. The owner's two questions (which mail service; several reminders on one yes) stay open and block nothing here.
