# MAIL-1 — email that really leaves and arrives, and one message for any channel

Status: BUILT (slices 1 and 2, closed; later slices wait for the owner's answers)
CI tier: pull request
Branch `packet/MAIL-1` from `packet/BATCH-286` d13877511. Critical: leaves the company, keys, personal data, once only. Migrations 0403 (slice 1) and 0404 (slice 2), provisional: the stream has to be without a gap, so they take the next numbers here and are renumbered by whoever joins. Design read twice: REVISE at 42bee077b, ACCEPT at d793fd53b with six changes (`origin/claude/review-MAIL-1-design-2`); all six and the short list are in this text and in the code. Code read: slice 1 ACCEPT at 334315abb, slice 2 ACCEPT at 29176c7de (`origin/claude/review-MAIL-1B-code`); its four things and a guide are in the last round, below. What a real try needs: `docs/guides/connect-email.md`. (In MAIL-2 they are 0405 and 0406.)

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** "Send by email" (`declareDocumentEmail`) as it is; four lists in `engine-sources.ts` (mailboxes, mail sent, mail that did not arrive, stopped addresses); acts in `step-catalog.ts` that a company puts on those lists. Yes, on types it made itself. No page, no new change kind, no second outbox.

## For the owner: nothing below is open; each line needs your yes before it lands

**Questions, with what is built until you answer**
1. **May a message ever go without a person's press?** Built: no. Advised: later to colleagues, once each has a work address they proved, by a rule tied to its exact words, signed with the passkey, with a limit for each day. To customers: not in the first year.
2. **Pay every year to read Gmail?** Built: nothing. Advised: no. An app password, or a company's own internal Google project, needs no assessment.
3. **Who reads a mailbox?** Nothing is read in slices 1 and 2. Advised: who connected it and whom they name; the owner of the company may take over a mailbox whose person has left.
4. **Open real sending?** Built: closed, and more than by a switch: no code of the product can dial a mail server at all. Advised: for one company and one mailbox, beginning with "Send a test". **In this order: the mail worker runs first, then the first mailbox is connected;** the other way round what people say yes to waits without end.
5. **Who may connect a mailbox?** Built: the owner's seat alone, each time with the passkey. Naming others is a later question, the same for programs (DOOR-1).
6. **Several emails on one yes?** Built: no, one yes for each email (ADR-0088, R4).

**One new login:** `north_star_mail_worker`, no table right, no right of a person, for a process of its own. *It hands over the emails people approved and opens the keys of mailboxes, and nothing else.*

| Slice | Function | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|---|
| 1 | `connection_secret_read` (exists, narrower) | connector worker, **new:** mail worker | reads a sealed key | the kind of connection belongs to this login | Each process opens only its own kind of keys. The old one can no longer open a mailbox's key; the mail process can open the sealed keys of every customer's mailboxes, and no other key. |
| 1 | `mail_due` | mail worker | reads | across all customers of the installation; nothing but IDs come out | It learns which mailboxes have something waiting, also paused and ended ones, so that nothing there stays open for ever. |
| 1 | `mail_next` | mail worker | writes | closes what is overdue; for a new attempt: mailbox live and not paused, its person still there, the day's limit, stopped addresses, everything 0284 compares | It takes the next approved email of one mailbox, after everything was compared again. |
| 1 | `mail_answer` | mail worker | writes | the ticket of that one attempt, used once | It writes down what the mail server said, marks the paper as sent, stops one address that is not there, and pauses a mailbox whose password is refused. |
| 1 | `mail_box_put` | runtime | writes | owner's seat, a live company, a connection that is not there yet | The owner fills in a mailbox. It sends nothing until the passkey. The owner's seat is of the whole customer: who holds it looks after the mailboxes of all its companies. |
| 1 | `mail_box_password` | runtime | writes | owner's seat; same address, host and user name | The owner gives a new password, and what waits goes on. |
| 1 | `mail_box_words`, `mail_box_end`, `mail_box_take_over`, `mail_box_test` | runtime | writes | owner's seat; taking over: its person is no longer here | Name, signature, answers address and limit, and, at Outlook, which sender the owner saw on a test, before any paper goes; end it; take it over, with a passkey of one's own; send a test to the mailbox itself. |
| 1 | `mail_box_of` | runtime | reads | an active member of that company | From which mailbox an email would go, and what is left of today. |
| 1 | `mail_settle`, `mail_withdraw` | runtime | writes | who may send that paper now; for a test, or a paper that is gone, the owner's seat | A person says what became of one nobody knows of, or takes back one that waits. |
| 1 | `mail_stop_put`, `mail_stop_lift` | runtime | writes | who may send papers in that company | An address gets no more mail, or gets it again, with a reason. |
| 1 | `mail_rights`, `mail_boxes_read`, `mail_rows_read`, `mail_stops_read` | module runtime (the reading half of the same process) | reads | mailboxes and tests: owner's seat; stopped addresses: who may send papers; emails: joined to the papers this person may open | The four lists. `mail_rows_read` itself asks only for tests and statements: it gives the reading login every paper's email of that company, address and subject too, and the list then keeps what this person may open and shows an address only to who may see the customers' address field. |
| 2 | `mail_sign_in_begin`, `mail_sign_in_use`, `mail_sign_in_told` | runtime | writes; the last one reads | owner's seat; the same person, once, ten minutes; the last one: who began it | The way to Microsoft and back belongs to one person and works once, and that person is told what became of it, on the page they come back to. |
| 2 | `mail_sign_in_take`, `mail_sign_in_done`, `connection_secret_put` | mail worker | reads, writes | a sign-in that came back and was not used; for a key: a kind of its own | The mail process, not the pages, turns the code into a key, renews it, and stores the account that was named. It takes sign-ins of all customers of the installation, up to twenty at a time, each once; a new mailbox ends one that still waited for its passkey, and a sign-in again lets a paused one go on; it may write a key of any customer's mailbox, also of one at an ordinary mail server, and no other key. |

**Changed bodies, no new right:** `connection_staff_authority`, `_terms`, `connection_consume` ask a mailbox apart and leave everything else to 0150's own; `document_email_apply` and `_terms` add the mailbox to 0379's own; `document_email_next`, `_answer`, `_hand_over`, `_state`, `_signable`, `document_reminded`, `document_emails_of`. **A guard on two tables** (`kind_guard`): whatever function of 0150 writes a mailbox connection or its key, a worker must be its own, and every other login but the installer's needs the owner's seat of its person, also one that is made later and takes over the rights of the pages (DOOR-1); where a passkey switches it on, that person is who signed; `connection_add`, `connection_set_status`, `connection_secret_put` and `_retire` keep their text and are narrower by it.
**Moved inside:** the old writer of an email is `document_email_write` now, and no login may call it by itself.
**Two key files on the host,** never in the repository: mail gets a sealing key of its own (`NORTH_STAR_MAIL_KEK_FILE`), so whoever holds the bank's key file opens no mailbox. The serving process reads it too, because it seals the password that is typed; no function gives it a sealed one back. In slice 2 the secret of the one app you register at Microsoft (`NORTH_STAR_MAIL_APP_FILE`).

## The 12 cures, in short

| # | The fault | The cure |
|---|---|---|
| 1 | senders stop each other's mail; "later" has no place; two ways to a double | section 2 |
| 2 | "surely not taken" could not be told at Outlook | section 4: "later" only from 429 or before the send call; section 3 for the mail server |
| 3 | notices tell what a role hides | later slice: `tellings_put` asks, for that person, the list, the record AND every field the view goes by, and again at the handing over; else nothing is written |
| 4 | a colleague has no address | later slice: a work address on the person's own account, proved by a code or set by the owner, used for nothing else. Rules wait for it |
| 5 | the owner's list was not whole; the wall stood on one side | the list above; section 1 |
| 6 | `Mail.Send` alone is not enough to connect | section 4 |
| 7 | nobody could settle "unknown" | `mail_settle` in slice 1; ADR-0088 amended: a person looks in Sent where the mailbox is not read |
| 8 | a rule's switch was not tied to the rule | later slice: the switch holds the digest of words, receiver and limit; any change puts it off and says so; switching on takes the passkey |
| 9 | twenty rows on one yes | left out; question 6 |
| 10 | a mailbox without its person; other readers | section 1. For receiving: the source asks the list of readers for everybody, a robot is on it only when named; who may not read sees nothing on a record's page, not even that mail came; after "End" stored mail keeps its time and a press blanks it at once |
| 11 | "the address it came from" cannot be known | later slice: "It says it is from ...", a warning when it is not the address we wrote to or the receiving service's own check failed; its files fill no form without it. Tied by our Message-ID only, Gmail's thread dropped, and only after a try with a real mailbox |
| 12 | a good address was stopped for our own fault | section 3, last lines |

## 1. A mailbox and its key (slice 1)
- **A mailbox is a connection** (0150) of kind `mail-server` or `mail-outlook`, plus one row `platform.mailboxes`: address, name shown, signature, address for answers, limit of the day (200 at the start, 1,500 at most), host, port and user name, who connected it, why it is paused. One mailbox that sends for each company; the row says so with an index, not the form.
- **Whose keys.** A small list, `connection_key_logins()`, says which login opens the keys of a kind of connection; a kind that is not there belongs to `north_star_connector_worker`, as today. `connection_secret_read` and the guard on the two tables ask it. DOOR-1 adds its own lines and changes nothing else.
- **The generic ways do not reach it:** what they write to a kind in that list asks the owner's seat (`standing_is_owner`, 0245), not the right `connector_configure`.
- **Connecting.** An act on the list "Mailboxes" asks address, host, port, user name and password. The password is an answer of a new kind, `secret`: it is sealed when it arrives, for exactly this connection, and from then on the page carries only the sealed text; it is never drawn, never in the confirmation, never in a log. Then the passkey decision `connectionActivate` shows address, host, port, user name and company. As today it is offered only in a store claimed for the demo.
- **The same address twice** inside one customer (as Outlook and as mail server, or for two companies) is refused until one is ended. It is not compared with another customer's: nothing proves whose a typed address is, so that would lock its owner out and tell who uses it. For Outlook the account Microsoft names stays unique everywhere (0150).
- **A new password** for the same address, host and user name is given by the owner's press; anything else is another mailbox with a passkey of its own.
- **Its person leaves** (account ended, or the seat lost): the next pass pauses it, "The person who connected it is no longer here." The owner takes it over: it becomes theirs, waits for THEIR passkey, and the history shows it. What waits goes on after that, or ends after 24 hours as "Not sent".
- **End:** the key is retired, the mailbox stays in the list as ended, what waits is stopped by name.

## 2. The outbox carries several senders and "later" (slice 1; cure 1)
`document_emails` stays the only outbox. New columns: the connection, the address, name, signature and answers address as they stood at the yes, and `purpose` (`paper`, or `test`: then record, paper and customer are empty, by a check).
- **Closing is apart from handing over.** What is overdue is closed first ("unknown", 24 hours, mailbox ended), whatever state its mailbox is in; only a new attempt asks for a live one.
- **Each worker takes only its own.** `document_email_next` (old login, stand-in) takes only messages without a mailbox; `mail_next` only messages of the mailboxes that are live. A message is never ended because another sender asked. The event `senderChanged` goes.
- **Attempts are numbered,** each with a ticket of its own. A new attempt starts only when the last word on the message is "later"; the primary key and a unique number for each attempt say it, under the lock that is there.

| Word | Written when | Afterwards |
|---|---|---|
| handing over n | everything was compared again | an answer is due in 6 minutes |
| later | by the ticket, **only while attempt n is being handed over**; after "unknown" it is refused and nothing changes | again after 1, 5, 30 minutes, then every 2 hours |
| sent, not sent | by the ticket, also late, also after a person's word | the end |
| unknown | nobody answered in time | never again by itself |
| "It went", "It did not go" | a person, on an unknown one | the end, unless the service still answers: then **its** answer counts, and the page shows both |

- **24 hours** after the first attempt, or after the yes where none was made: "Not sent: it could not be handed over for a whole day", with the last reason. "Do not send it" takes back one that waits.
- **"It did not go" waits** until 15 minutes after the attempt began. The worker does not hand over the last dot when more than 60 seconds have passed on either clock (one that stands still while a machine sleeps, one that does not), and waits five minutes for the answer to it. So the attempt can no longer send when the person may speak. Left over, and accepted by the read: a machine that falls asleep in the instant between that check and the dot, for more than 15 minutes, against a server that still keeps the line open.
- **The day's limit** counts at the handing over, first attempts only, in the company's own day, under a lock for the mailbox. At the yes it is asked too, with what waits. Over it at the yes: refused in words. Over it at the handing over: it waits for the next day inside its 24 hours.
- **What a person reads before the yes** (the page and the passkey): from which mailbox and name, to whom, subject, words with the signature under them, where answers go, the file, how many went today and what is left. SQL compares the mailbox's revision at the yes: a changed signature asks for a new one. At the handing over it is not compared again, or a take-over would stop what waits.
- **"It went" is a send:** it writes the same "marked as sent" row (0243) as the service's own yes, once, unless one stands.
- **Messages count as gone** while they are being handed over, sent or unknown; "later" counts as "still can go" for a reminder's day.

## 3. The ordinary mail server (slice 1)
- **One guarded way out to a typed host,** `guarded-connection.ts`, which HTTPS can use later (DOOR-1): it looks the name up once, refuses the whole name if ANY address is private, local, our own, multicast, reserved or an IPv6 address that carries such an IPv4 (`::ffff:`, `64:ff9b::`, 6to4, Teredo), connects to exactly the address it checked and follows no redirect. The host must be a name with a dot, never a number. Our own public addresses that no interface shows come from a setting of the host (`NORTH_STAR_OWN_ADDRESSES`), which can only refuse more. **Closed:** the product binds no look-up and no dialling to it, whatever a switch says; only the tests hand one in, and `connector-egress-sites.test.ts` holds that. Closed is a reason of its own ("sending real email is not open yet"), and the page says "Nothing will leave" before the yes.
- **`mail-server-transport.ts`** speaks 465 (TLS from the start) or 587 (STARTTLS; what came in clear before TLS stands is thrown away, and it goes on only with nothing left over), TLS 1.2 or newer, certificate checked against the name. Nothing about us, no address and no password is said before TLS. AUTH PLAIN or LOGIN. Line 2,000 bytes, answer 32 KB, all bounded.
- **One writer** (`mail-message.ts`) makes the email: plain words, one file, Message-ID of ours with 128 random bits, encoded words for names and subject. No line of a header can hold a line break. No package is added.

| What the server does | Answer |
|---|---|
| no address, no connection, no TLS, wrong certificate | later |
| 4xx at any step, also after the last dot; 421 | later |
| the line breaks before the last dot was handed to it (RFC 5321, 4.1.1.10: it must drop the message) | later |
| any other 5xx or nonsense before the message (greeting, EHLO) | later, with its reason |
| the password is refused (535, 534, 530) | later, and the mailbox is paused: "The mail server no longer accepts the password." |
| 5xx to sender, receiver, DATA or after the last dot; too large by its own SIZE | not sent, with the reason |
| 250 after the last dot | sent: "Taken by the mail server", never "arrived" |
| silence, a break or nonsense once the last dot may have gone | unknown |

- **An address is stopped** only when the server refuses THAT receiver (RCPT TO) with 5.1.x, or without such a code with 550, 551 or 553. A full mailbox, "too large", "looks like spam" and a refused sender only add a line. Only the receiver of our message, never an address the server names.
- **Stopped** also by a person ("wants no mail"). Asked at the yes and at the handing over; lifted by a person, with a reason; both stay in the history. Stops are for each company, whatever the letter case.

## 4. Outlook (slice 2), against recorded answers only
- **Rights asked:** `openid`, `email`, `offline_access` and `Mail.Send`. Microsoft's page therefore shows three or four lines, and the form says so. No `User.Read`: account (tenant from `iss`, person from `sub`) and address come from the signed ID token; signature, issuer, audience, time and our nonce are checked. An account whose token names no address is refused, and the page of the way back says so; a typed one never takes its place. The signature proves that Microsoft said the address, not that emails come from it: so a test goes first, and the owner types the sender they see on it. Until it is the mailbox's address no paper goes. `account_ref` holds `tenant:sub`: `sub` never changes for one person at one app, and the user ID (`oid`) would need one right more.
- **The way there and back:** state (256 bits, stored as a hash), PKCE and nonce, tied to person and company, once, ten minutes. **Other than the design said:** not to the session, because the parts below the page are not told which session a request is of; a second device of the same person can end what the first began, nobody else can. The one way back, `/steps/back`, is of any act that leads to an outside service and says what became of it on the page of an act; it only stores the code, sealed; the mail process turns it into a key. Then the passkey, which shows the address Microsoft named.
- **The transport learns two things:** a text body (`text/plain`, the whole email in base64), and a call whose answer is a key: `connector-transport.ts` seals the named members itself and hands back only the rest, so no caller ever holds one.
- **Renewing:** the version number of `connection_secret_put` settles two workers; no lock is held during the call. The old key at Microsoft is not taken away when a new one comes, so a crash is harmless. `invalid_grant` pauses the mailbox: "Outlook no longer accepts the sign-in." The act for a new password is "Sign in again" here, and must come back with the same account. No send call begins later than 60 seconds after its attempt. The person who settles an "unknown" looks in Sent and in Drafts.

| What Microsoft answers | Answer |
|---|---|
| renewing the key fails or cannot be reached (nothing was handed over yet) | later |
| our own app key is refused (`invalid_client`) | later, with a reason of its own and a line in the log; no mailbox is paused |
| 202 | sent: "Taken by Outlook" |
| 429 | later, not before its `Retry-After` |
| 401 | later, after one renewal; a second one pauses the mailbox |
| 400, 403, 404, 413 | not sent, with the reason |
| 5xx, or anything the send call throws | unknown |

- **"End"** retires the key here and says "Take it away at Microsoft too", with the link: Microsoft can only end ALL sign-ins of a person, with a right we do not ask.
- Files of 2 MB and more are refused at the yes: one call carries 4,000,000 bytes and the file stands in it twice in base64, so Microsoft's 3 MB would not fit. Our Message-ID may be replaced: nothing in slices 1 and 2 leans on it.

## 5. Lists and acts
| List | A row | Acts on it |
|---|---|---|
| Mailboxes | one mailbox: address, kind, how it stands and why, sent today, left today | connect, new password, words and limit, send a test, take over, end |
| Mail sent | one email that was handed over: record, day, by whom, from, what became of it | none |
| Mail that did not arrive | one that is unknown, not sent, stopped or waiting, with the reason in words | it went, it did not go, do not send it |
| Stopped addresses | one address, since when and why | stop one, let it get mail again |

The two of emails grow for good, so they say how far back they go (92 days, up to ten years). An address is shown only to who may see the customer's address field. "Send a test" goes to the mailbox's own address with fixed words, so it reaches nobody else and needs no second passkey; it counts for the day and stands in "Mail sent".
**Refusals, each ending with "Nothing was sent.":** no mailbox; paused, and why; address stopped, since when; the day's limit; file too large; mailbox changed since you read it; and all of 0284.

## 6. Threats
| Threat | What stops it |
|---|---|
| A key stolen from the database | sealed under a key file of mail's own; the passkey signs host and account |
| The mail process taken over | only mail keys, no person's right; it can hand over what is approved. **Left over:** it can use mailbox keys while it runs |
| The page process taken over | it can seal a password but no function gives it a sealed one back |
| A host that leads into our own network | the guarded connection; two ports |
| Hidden lines in a name, subject, signature or file name | strict form in TypeScript and SQL; the writer encodes every part |
| A server that lies, stalls or sends without end | bounds and deadlines; the worst is "unknown" |
| Two workers, a crash, a machine that slept | numbered attempts, tickets, section 2 |
| Another company's mailbox | the company comes from the message; the mailbox must be of the same one, asked in each function |

**The design changes:** a message whose declaration is gone is stopped by name, as today; mailboxes and stops are rows and stay. **Undo:** what waits can be stopped by changing or voiding the document; what went cannot be taken back.

## 7. Slices
1. **The ordinary mail server sends the papers of today** (sections 1, 2, 3, 5, 6). `CODE FINAL MAIL-1A`.
2. **Outlook** (section 4), against recorded answers. `CODE FINAL MAIL-1B`.
Later, each with its own design read: 3. a message without a paper · 4. Gmail sends · 5. notices to colleagues (cures 3, 4, 8) · 6. receiving by a mail server, Gmail with an app password too (cures 10, 11) · 7. receiving by Outlook · 8. a workflow begins with a message, a file from mail fills a form.
**Left out for now:** rules to customers, paid reading of Gmail, files of 20 MB, several on one yes, a chat tool, HTML, copies, marketing mail.

**Done when** (slice 1), on types the code does not name, against a mail server of ours inside the tests that counts what it took: killed after the last dot, it counts one and the page says unknown, and it stays one; too busy twice, then one; two workers, one; a sleeping worker answers "later" after a person's word and nothing goes; company A's worker leaves B's mail alone; a second company sees and gets nothing; the day's limit holds with two workers; the old login cannot open the key, the new one no other; an address is stopped only for its own fault; the owner's clicks from connecting to a settled "unknown".
**Controls:** sent again after unknown; "later" taken after unknown; over the limit; a key read by the other login; another company's mailbox; sent to a stopped address; a private address dialled; settled too early; without the owner's seat.

## What stands after slice 1
**Blocks used:** "Send by email" and its button, lists over a source, the acts of the step catalog, the asks of a form (one new kind: `secret`), the passkey decision `connectionActivate`. New for every company alike: four sources, eleven acts. **What a company sets up:** in Customize it puts the lists and acts on a page of its own; then its owner fills in the mailbox and says yes with the passkey.

| Done when | Test |
|---|---|
| killed after the last dot: one, unknown, stays one; busy twice, then one; two workers, one; the late "later" after a person's word | `test/postgres/mailbox-outbox.test.ts` |
| each worker its own messages, each login its own keys; the second company sees and gets nothing; the day's limit with two workers; a stopped address; the person who left, the take-over, the end | the same |
| the owner's clicks from connecting to a settled "unknown", on a made-up application; the password on no page; the lists by role | `test/postgres/mailbox-lists.test.ts` |
| what each answer of a mail server means, TLS, bounds, private addresses, the writer of the email | `test/unit/mail-server-transport.test.ts` |
| nothing in the product dials | `test/architecture/connector-egress-sites.test.ts` |

**What was run for slice 1,** in the sandbox (Node 22.22.2, PostgreSQL 16), each file by itself: 79 test files that name or use what was touched. PostgreSQL: mailbox-outbox 16, mailbox-lists 10, document-emails 13, -kinds 8, -reminders 12, role-sends-email 11, role-papers-email 1, connection-core 59, staff-decision-registry 11, application-grants 4, address-authority 21, migrations 10, link-later-stands 19, file-off 14, own-buttons-clicks 3: all pass. Unit and architecture: all pass but these five, which are not of this work:
- `link-set-later.test.ts` (one test) is red on the base this branch began from; `packet/BATCH-286` has the cure already. So has `workflow-record-created-approval.test.ts`, the only file the type check refuses.
- three tests of `dependency-boundaries.test.ts` and one of `repository-hygiene.test.ts` ask `docker ps`, which the sandbox does not have. GitHub's run has to show them.

Type check of both parts (but for that one file), eslint, Prettier, `regen-shared --check` and `check-expected-red.sh`: clean. The pictures of the database were taken again; a fresh company's own is unchanged.
**Controls run red and put back:** mail-key-of-a-mailbox-for-the-old-login · mail-later-after-unknown · mail-unknown-goes-again · mail-of-another-company · mail-connected-without-the-seat · mail-over-the-day · mail-settled-by-a-stranger · mail-to-a-private-address · mail-password-on-a-page. Pointed at the live text of 0403 and run again: email-of-a-voided-document · email-to-an-old-address · email-through-another-service · email-old-amount-sent · reminder-of-an-old-amount · reminder-used-up-by-nothing · email-of-a-paid-amount · int1a-wall-connection-secret-read.

**Limits.** One mailbox that sends for each company; plain words and one file; 1,500 emails a day at most; a stopped address is a company's own; a mail server on another port than 465 or 587 is refused.
**Test it yourself.** `node --import tsx --test test/postgres/mailbox-lists.test.ts` walks the owner's clicks. By hand, in the demo: a page with the list "Mailboxes", then "Connect a mailbox" with an address under `example.com`; the passkey page shows host and address; send a paper: before the yes the page says "Nothing will leave", and after it the email stands in "Mail that did not arrive" as one that waits.
**Not verified:** no real mail server was ever spoken to, so what a certain provider answers in practice is unknown; the mail worker is tested as a function, but no service on the host starts it yet, so in the demo an email said yes to stays waiting, nobody closes it after 24 hours, and it holds back another one of that paper until "Do not send it". The page before the yes, the page of the paper and the list say so: "No email leaves at the moment: the part that sends is not running."; nothing was looked at in a real browser on a phone.

## What stands after slice 2
**Blocks used:** the same lists and acts, two acts more ("Connect Outlook", "Sign in again"), one thing more an act may answer with: a link to the sign-in of an outside service, by HTTPS only. For the reader, under RULE ZERO: that link needs one address to come back to, `/steps/back`; it stands in `general-blocks.baseline.json` under `general`, says what the act came to on the page of any act, and knows no kind of mailbox. **What a company sets up:** nothing in Customize but those two buttons. **Closed:** no product code brings an app at Microsoft, so the act says that this app is not registered there, and the address the way back leads to does not exist.

| Done when | Test |
|---|---|
| closed as the product stands; the way back is of one person, once, in ten minutes, not even of another owner; another app's token connects nothing | `test/postgres/mailbox-outlook.test.ts` |
| the address Microsoft named waits for the passkey, then sends, one key for several emails; 429 waits as long as it says; no answer is unknown and stays one; a paper of 2 MB is refused at the yes | the same |
| the sign-in ends: paused; only the same account takes it up again; who lost the owner's seat meanwhile connects nothing; no key in clear in the database or a log | the same |
| what each answer means, one renewal, a call for a key gives the caller none, the signed token | `test/unit/mail-outlook.test.ts` |
| the way back, on the page of an act of a made-up trade | `test/unit/step-buttons.test.ts` |
| nothing in the product brings an app | `test/architecture/connector-egress-sites.test.ts` |

**What was run for slice 2,** in the sandbox, each file by itself: 46 test files that name or use what was touched. PostgreSQL: mailbox-outlook 10, mailbox-outbox 16, mailbox-lists 10, connection-core 59, document-emails 13, -kinds 8, -reminders 12, role-sends-email 11, role-papers-email 1, staff-decision-registry 11, application-grants 4, migrations 10: all pass. Unit, web and architecture: all pass but the four tests that ask `docker ps`, as in slice 1. Type check (but for the one file of `packet/BATCH-286`), eslint, Prettier, `regen-shared --check` and `check-expected-red.sh`: clean. The pictures of the database were taken again.
**Controls run red and put back:** mail-guard-by-the-name-of-a-login · mail-sign-in-by-another-owner · mail-sign-in-twice · mail-sign-in-of-another-account · mail-sign-in-without-the-seat · mail-outlook-unknown-goes-again · mail-token-of-another-app; and, on the test as it stands now, mail-key-of-a-mailbox-for-the-old-login · mail-over-the-day.
**Found by a run over midnight:** the test of the day's limit took yesterday's count when it ran across the company's midnight; it asks for the company's own day now. The product counted right.

**Limits.** Microsoft's app (its ID, its way back, its secret) is no setting yet: `NORTH_STAR_MAIL_APP_FILE` is named above and read by nobody, so opening Outlook is a small piece of work of its own. A company with a mail server and one that wants Outlook has to end the first. Papers under 2 MB.
**Test it yourself.** `node --import tsx --test test/postgres/mailbox-outlook.test.ts`. By hand, in the demo: "Connect Outlook" on the list "Mailboxes" says that it is not registered at Microsoft yet.
**Not verified:** Microsoft was never called. The recorded answers are ours, written after its pages; learn.microsoft.com could not be opened from the sandbox and one search stood in for it. It confirmed `sub`, `oid` and `iss`; it found nothing on when the claim `email` is missing (we refuse then, in words). The first try with a real app has to look at the size of one call, at `Retry-After`, and at the page a person sees there.

**The three things of the read of slice 1:** (1) the guard on a mailbox's connection asks everybody but its own worker and the installer for the owner's seat, tried with a login of another name that takes over the rights of the pages (`mailbox-outbox.test.ts`); (2) the owner's table says more in six lines; (3) the page before the yes, the page of the paper and the list say that nothing sends at the moment, and question 4 says in which order to open.

## The last round (after the read of slice 2)
**Blocks used:** the same list and acts, one act more ("Who the test is from"); the page of the way back stays general and can now ask again by itself. No new right, login or grant: the sender is said through `mail_box_words`, and the page calls `mail_sign_in_told`, which it could already.

| The read's point | What stands now | Test |
|---|---|---|
| 1. a failed sign-in is told | the page looks again by itself, its address without the code, until it says what became of it and what to do: connected, goes on, not finished, not usable, no address, another account, used already, not reached, our own key, too late; nobody but its person is told | `mailbox-outlook.test.ts`, `step-buttons.test.ts` |
| 2. our own app key ran out | reason `appRefused`, words for the company, the log line `MAIL_APP_KEY_REFUSED` with Microsoft's number; no mailbox is paused, and what waits goes on once the key is renewed, at its next try, at most two hours later | `mailbox-outlook.test.ts`, `mail-outlook.test.ts` |
| 3. the sender is seen first | the database refuses every paper from a mailbox at Outlook until its owner typed the sender of a test that went, and it is the mailbox's address | `mailbox-outlook.test.ts` |
| 4. the way back in the local demo | the demo's cookie is `Lax` only in a demo that has a way back, `Strict` as before in every other; the cookie of the real sign-in is another one and unchanged | `mailbox-outlook.test.ts`; once in Chromium by hand: from another site to the way back, the person was known and the page went on by itself |

**What was run,** in the sandbox: PostgreSQL: mailbox-outlook 11, and 15 test files of mailboxes, emails, papers by role, connections, passkeys, grants and migrations: all pass. 32 unit and web files that name what was touched: 630 pass. Architecture, each file by itself: all pass but the four tests that ask `docker ps`, as before (three in `dependency-boundaries.test.ts`, one in `repository-hygiene.test.ts`), and two of `test-lock-observability.test.ts` that need a user who is not root (a folder closed to writing stops root from nothing): "the matrix refuses to run when it cannot record its lease" and "the wrapper refuses when it cannot record its own lease". GitHub's run has to show these six. Type check (but for the one file of `packet/BATCH-286`), eslint, Prettier, `regen-shared --check` and `check-expected-red.sh`: clean. The picture of the database was taken again.
**Found by that run, older than this round:** `run-commit-check.test.ts` was red since slice 1, and the lines above that say all architecture tests passed missed it: the mail worker ends transactions of its own and was not on the list. It is listed now with its reason: its own login, no person or robot set, its functions decide.
**Controls run red and put back:** new: mail-paper-before-the-sender-was-seen · mail-sign-in-told-to-another; again on the changed test: mail-sign-in-by-another-owner · mail-sign-in-twice · mail-sign-in-of-another-account · mail-sign-in-without-the-seat · mail-outlook-unknown-goes-again.
**Limits.** The 24 hours of an email stand also while our own key is refused: what waited longer is closed, with that reason beside it. The line in the log comes once for each email that is tried and each sign-in. A person who closes the page of the way back too early sees only the list.

## Amended openly with slice 1
ADR-0080: Outlook, Gmail and own servers in place of Resend; a typed host through the guarded connection. ADR-0088: "unknown" is looked up by a person where the mailbox is not read; the stop list; the retries.

## Facts, as corrected by the read (28 December 2026)
| Fact | |
|---|---|
| Microsoft and passwords | From the **end of January 2027** sending with a password is off by default for **existing** companies (an administrator can switch it on again); companies made after that do not get it. The end is to be told in the second half of 2027. The form for a mail server says: "Is your mail at Microsoft? Choose Outlook." |
| Microsoft, first companies | one app, registered with a work account; no cost, the same day. **"Verified publisher" is not needed**: the company's administrator agrees once. For many companies: verified publisher, free, minutes once the partner account is checked; that check has no promised time |
| Limits at Microsoft | 10,000 receivers a day and 30 messages a minute for each mailbox; beside it a limit for the whole company to outside addresses: 5,000 a day on a trial, 100 from an onmicrosoft.com address |
| Size of one call at Graph | not found; files of 3 MB and more need another way and `Mail.ReadWrite` |
| Our Message-ID | not found that Microsoft or Google keeps it. **Planned for: not kept** |
| Keys at Microsoft | 90 days, a new one each time, the old one stays; a changed password does not end it |
| Gmail, sending | review up to 10 days, no cost found; before that up to 100 people behind Google's warning page. Keys end after 7 days only in "testing" |
| Gmail, reading | outside assessment every 12 months; Google names no price. Not needed with an app password (two-step sign-in, may be missing for work accounts) or a company's own internal project (Google Workspace only) |
| Mail server | nothing to register, no cost |

**Not checked:** the read did not check Gmail's quota units, its rule on training, SPF or DKIM for Google's receivers, Graph's change feed, RFC 8314 and 3464. No provider was called.

## Sources
Microsoft (learn.microsoft.com): graph/api/user-sendmail · graph/outlook-things-to-know-about-send-mail · graph/outlook-large-attachments · graph/throttling-limits · defender-office-365/outbound-spam-sending-limits-troubleshoot · entra/identity-platform/refresh-tokens · entra/identity-platform/publisher-verification-overview · entra/identity/enterprise-apps/manage-app-consent-policies · answers/questions/1421147. Passwords: techcommunity.microsoft.com, article 4489835
Google: developers.google.com/workspace/gmail/api/auth/scopes · developers.google.com/identity/protocols/oauth2 (and its pages on sensitive and restricted scopes) · support.google.com/mail/answer/185833 · support.google.com/cloud/answer/13464323 and 13465431
Standards: rfc-editor.org/rfc/rfc5321 · rfc5322 · rfc8314
