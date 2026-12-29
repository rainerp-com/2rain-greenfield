Verdict: ACCEPT
334315abb656017baa5356fb1be1c991bd2cbfa6

Read once, slice 1 (MAIL-1A) against d1387751165, by git only. I ran no test: "tested" below means that I read the test and it asserts the point.
M = db/migrations/0403_mailboxes.sql. P = packages/postgres-provider/src.

## Blocking
Nothing.

## For the join, one thing that must not be forgotten
**DOOR-1's new login passes by the guard on a mailbox's connection.** M:58 asks for the owner's seat only when `session_user = 'north_star_runtime'`. DOOR-1 (cf303f10bd) makes `north_star_program`, which inherits every right of that login under another name. Then the guard asks nothing, and 0150's functions ask only for the right to connect.
Example: Harbour Rentals gives its stock program a role with that right. The program writes a new sealed key over the mailbox's, or pauses the connection, and the papers stop. It cannot read the key, change where the mail goes, or give the passkey.
On this branch alone it cannot happen, and both sides are closed, so it does not block here.
Smallest cure, best in M now: turn the question round. Whoever is not a worker login and not the installer needs the owner's seat. Or, at the join, name both logins in M:58. One test: a program with that right is refused for `connection_secret_put` and `connection_set_status` on a mailbox.
Also there: DOOR-1's `connection_key_put` asks no kind. The owner could give a mailbox's connection a program key. It should refuse the kinds of `connection_key_logins()` that are not its own.

## Small (none blocks)
1. An approved email waits without end where a mailbox has its passkey, for no app starts the mail worker. Nobody closes it after 24 hours, and it holds back another email of that paper until "Do not send it". The record says so. Before opening: the worker runs first, then the first mailbox.
2. M:838 says "live" for every connection that is not a draft. One paused by 0150's general `connection_set_status` would read "It sends" while nothing goes. No product code calls that function today.
3. M:763 and M:712: a person says "It went", the paper is marked as sent, and then the server's own late "not taken" arrives. The email says refused; the mark on the paper stays. Only a crossing of minutes.
4. `NORTH_STAR_OWN_ADDRESSES` (P/guarded-connection.ts:80) is compared as text. The same IPv6 address written another way does not match. The machine's own interfaces are still refused.
5. The design named break-it controls for "sent to a stopped address" and "settled too early". The control file has nine others. Both are asserted by tests (`stopped:addressStopped`, `mail.tooEarly`), so a round for this alone is not worth it.
6. "Send there again" says that it reads the address, but hides it from who may not see it. The hiding is right.
7. The 24 hours run from the yes, or from the passkey where one signs. The record also says "after the first attempt". The code is the stricter one.

## The owner's table, corrected in plain words
Every right in it matches the grants (M:909-917), and I found none beyond it. These lines should say more:
- **Reading the emails of a company** (`mail_rows_read`, M:850): it does not itself ask which papers a person may open. It gives the reading login every paper's email of that company, address and subject too. The list then keeps what the person may open. Only tests and statements are held back inside, for the owner.
- **What is due** (`mail_due`): it looks across all customers of the installation, and gives only IDs.
- **The mail login** can read the sealed keys of every customer's mailboxes, and no other key.
- **The owner's seat** is of the whole customer, not of one company: who holds it looks after the mailboxes of all its companies.
- **The answer of the mail login** (`mail_answer`) also marks the paper as sent, stops one address and pauses the mailbox.
- **The old writer of an email** is moved inside as `document_email_write`. No login may call it by itself.

## What I looked for and found
**1. Cures and changes.** All six changes are in; the first five have a test that asserts them, the sixth is words only:
- An overdue, ended or 24-hour-old email is closed before a live mailbox is asked for; paused and ended ones still get their turn (M:582, 654, 667).
- One place marks a paper as sent, for the server's word and a person's, and only if no send stands (M:690).
- A new password for the same mailbox needs the owner's press, no new passkey (M:356).
- No way out in the product, and the page says that nothing will leave.
- An address stands once in a customer, whatever its capitals (M:99).
- The table names the changed functions, the guard and the key files.
Of the twelve cures, 1, 2 (its mail server half), 5, 7, 10 and 12 belong here and are in and tested. The rest are slice 2's.

**2. The migration.**
- Every new function has a fixed search_path. Every new one in `platform` is a definer. One loop takes PUBLIC off all of them (M:905).
- Older bodies against their last text: `document_email_compared` holds 0379's comparison whole, in its order. Only "the sender changed" left it; `document_email_next` asks for the same sender instead. The writer, the passkey functions and `document_email_terms` keep their old bodies under a new name and ask more on top.
- The dropped check on events comes back as a list of states, one hand-over and one answer for each attempt, and a trigger for the order (M:166-195). "Handing has a ticket and a time" and "a reason is needed" still stand.
- The guard on the two connection tables covers inserting and changing. No function deletes a row there or changes a kind.
- No protection was lost.

**3. Keys.**
- The typed password is sealed before anything else is done with the form. The seal is bound to customer, company, connection, slot and version.
- After that only the sealed text travels: in the confirmation, the step back, the page after a refusal. The field is always drawn empty. A company cannot fix a password on a button.
- The database gets only sealed bytes, as parameters, so its statement log cannot hold the password. Receipts, digests and errors hold none. The worker logs a code only, and a key that turns up in an error is cut out.
- Of what the browser keeps, only marks of "fill from a file" come from a form. A password is not one.
- Only the mail login reads a mailbox's key. The old connector worker gets no row, and the mail login no other kind's; tested both ways. The page login has no way to read a sealed key back or to use it for another host.

**4. Once only and the states.**
- Two workers: one takes the row, the other skips it; a second hand-over of an attempt is also refused by an index.
- A kill before the last dot or after it, and a lost answer: "unknown", and the trigger forbids another attempt.
- "Later" counts only while its own attempt is being handed over, so it cannot revive an unknown one.
- No last dot after 60 seconds, five minutes for the verdict, six for the answer, fifteen before "It did not go". The four fit, also with a slow server.
- The day's limit is counted under the mailbox's lock. A person who left pauses the mailbox. Who takes it over gives a passkey of their own. An ended mailbox closes what waits.

**5. The way out.**
- The name is looked up once. Every address it gives must be public, and the checked address is the one dialled, so a changing name gains nothing.
- Ports 465 and 587 only, TLS 1.2 or later, certificate and name checked. No STARTTLS, or words in clear behind it: refused, before any password.
- Control characters in the headers and odd addresses are refused, dots are doubled. A server's answer is bounded in length and time, its text never kept.
- CLOSED: outside tests nobody calls `registerMailOutboxWork`, `deliverToMailServer` or `guardedConnection`, no dialler exists in the product, and a test holds that. Both apps still run the stand-in that sends nothing.
- A store without a mailbox takes the same road as before, with the same words. The passkey for a connection has facts only in a demo store.

**6. Rights and words.**
- Mailboxes, tests and statements: rows for the owner only. Emails: only of papers the person may open. Addresses: only for who may see the customer's address. Stops: only for who may send.
- Every act on a mailbox asks for the owner's seat in the database itself. "It went", "It did not go" and "Do not send it" ask for the right to send that very paper.
- A second company sees nothing and can end or lift nothing; tested.
- The passkey page draws every signed fact: address, host, port, user, name, where answers go. Only who filled it in or took it over can sign.

**7. Rule zero and the assistant.**
- Four sources and eleven acts in the general catalog; the company places them in Customize. No new page, no wire to one page. The older email page only shows more facts.
- The assistant cannot connect, test, settle or lift a stop: none of these acts is marked as one it may propose, and it has no other way to them. For slice 1 that is right: a key, and "I looked and it did not go", are a person's.

**8. Older tests and controls.** Eight controls (seven of SEND-MAIL-1, one of INT-1a) now point to 0403 and break the same thing. One old answer, "the sender changed", became "not taken by this service", by design. The test on way-out sites names the new file with one site. CI's job lists only moved. Nothing was weakened.

## For the join (c03926e398; the branch now stands at 1542cb513d, no database change since)
- 0403 is taken by BATCH-286, DOOR-1 and START-1 too. A new number for mail must also go into the 15 controls that name the file (7 of MAIL-1, 7 of SEND-MAIL-1, 1 of INT-1a).
- `connection_key_logins`: DOOR-1 adds its line there and must not write `connection_secret_read` anew. See also the guard above.
- `test/evidence/INT-1a.expected-red.json` is changed by both: DOOR-1 takes one entry out, mail points one elsewhere. Keep both.
- `surface-runtime.ts` is changed by 286, START-1 and mail: sealing must stay the first thing in `submitStepButton`. I found no second way for a typed form in 286 or START-1.
- 286 gives `placeOf` a second argument and adds "started by a scan": a `secret` ask must never be one that a scan fills.
- Counts (tables, functions, expected reds) are to be summed, pins taken again, the snapshot made anew. COST-FOLLOW-1 meets mail only in test lists.
- 286 changes no function of email or connections.

## Not read
Slice 2. The schema snapshot, except a few lines on the events' checks. The full bodies of BATCH-286, DOOR-1, START-1 and COST-FOLLOW-1: file lists, searches and the parts named above. The older engines around the lists, except where mail touches them. Whether GitHub's run is green. No real mail server or provider was tried, by me or by the lane.
