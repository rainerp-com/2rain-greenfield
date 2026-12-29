# MAIL-1 — email that really leaves and arrives, and one message for any channel

Status: DESIGN
CI tier: pull request
Branch `packet/MAIL-1` from `packet/BATCH-286` d13877511. Critical: leaves the company, keys, personal data, once only. Migration 0475 and later, provisional. No code yet.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** "Send by email" (`declareDocumentEmail`, widened), one act in `step-catalog.ts`, the views that tell somebody (`tells`), three lists in `engine-sources.ts`, the start of a workflow (START-1) and filling a form from a file. Yes, on types it made itself. No page, no new change kind, no second outbox.

## For the owner: nothing below lands before your yes

**Questions**
1. **May a message ever go without a person's press?** ADR-0088 leaves that to you. Advised: yes to colleagues first, by a rule the company switched on, with a limit for each day (section 4). To customers later, as a yes of its own.
2. **Reading Gmail costs money every year** (section 5). Advised: send with Gmail, receive with Outlook and ordinary mail servers first.
3. **Who reads a mailbox?** Advised: only the person who connected it, until they name others.
4. **Real sending is demo-only by your ruling D11** (`connector-transport.ts`). Opening it for mail is a decision after slice 1 is reviewed; this design opens nothing.
5. **Who may connect a mailbox?** The right exists (`connector_configure`), but nobody has it and nothing gives it (0150). Advised: the owner of the company, and who they name in "Staff roles". Until your yes it is given in tests only.

**One new login**, `north_star_mail_worker`, for a process of its own. Without it the process that reads strangers' mail could also open the keys of a bank or a shop: today `north_star_connector_worker` may read every key. It gets no table and no right of a person.

| Function (all new unless said) | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `document_email_next`, `document_email_answer` (exist) | mail worker, taken from `north_star_workflow_worker` | writes | as today, and that the connection is live and of the message's company | Hands over what a person approved and writes the answer. |
| `mail_secret_read`, `mail_secret_put` | mail worker | reads, writes keys | the connection is a mail connection and is live | It opens and renews the keys of mailboxes, of nothing else. |
| `mail_received_put`, `mail_file_put` | mail worker | writes | the mailbox is live; the company comes from the mailbox | It stores what arrived, once, with its place in the mailbox. |
| `message_apply` | `north_star_runtime` | writes | the confirmed press and that person's right, as `document_email_apply` | A person sends a message without a paper. |
| `message_settle` | `north_star_runtime` | writes | who may send that message | A person says what became of one that is unknown. |
| `message_stops`, `message_stop_set` | `north_star_runtime` | reads, writes | an active member who may send there | Addresses that get no mail, and why. |
| `mail_boxes`, `mail_box_set` | `north_star_runtime` | reads, writes | who may manage connections; for who may read it: whoever connected it | Which mailboxes there are, who may read each, how long mail is kept. |
| `mail_received_rows`, `mail_received_tie` | `north_star_runtime` | reads, writes | the person is on the mailbox's list; for tying, they may read the record | People read mail and say which record it belongs to. |
| `tellings_put` | `north_star_workflow_worker` | writes | the view is live and tells; the person is an active member who may read that list | A notice is written down once, so there is a moment to send. |
| `message_rule_set` | `north_star_runtime` | writes | who may publish the design | Switches a rule of question 1 on, and off at once. |

**A list of readers for each mailbox** is a new way to get to something: it is given by the person who connected it, never by a role.

## What is there already (read, 29 December)
- The outbox `document_emails` (0284) with its proofs: once for each yes, compared under lock at the handing over, "unknown" never repeated. It stays the only outbox (ADR-0088) and is widened. Its paper, record and customer are required today.
- A pass of 20 emails and a sender's 60 seconds exist (`document-email.ts`); a daily limit, a list of stopped addresses and a look-up of "unknown" do not. ADR-0088 wants the last two before any real sender.
- Connections, sealed keys and the passkey decision `connectionActivate` (0150) fit. Two things do not: `account_ref` refuses an `@`, so it holds the provider's own account ID and the address stands on the mailbox; and one account feeds one company only, so two of your companies need two addresses. That is right: a message never has to guess its company.
- `connection_inbox` (0150) keeps bodies for ever and takes 256 KB of JSON. Mail does not go there.
- `personal_inbox` (0066, 0144) has "read" marks and a function for them that the serving login may call today. Talks (0063) stay unused.
- PDFs we make are 1 MB at most. A company's whole file store is 100 MB.

## 1. Three senders behind one interface
`MailSender` stays. One writer of ours makes the email text (RFC 5322) for all three: plain words, at most one file, and a Message-ID of ours with 128 random bits. No package is added. The answers become four:

| Answer | When | Then |
|---|---|---|
| sent | the service took it | said as "Taken by Outlook", never "arrived" |
| not sent | it was refused for good | on the list, with the reason |
| **later** (new) | it was surely not taken: too busy, no connection made | same message, same yes, again after 1, 5, 30 minutes and 2 hours, for 24 hours; everything is compared anew each time |
| unknown | an answer is missing after the words went out | never again by itself |

| | Outlook (Microsoft Graph) | Gmail | Ordinary mail server |
|---|---|---|---|
| Way out | `connector-transport.ts`; `graph.microsoft.com`, `login.microsoftonline.com` | the same; `gmail.googleapis.com`, `oauth2.googleapis.com` | a small transport of its own |
| Right to send | `Mail.Send` of the signed-in person [M1] | `gmail.send`: sends, reads nothing [G1] | the password; it cannot be narrowed |
| Right to receive, asked apart | `Mail.Read` | `gmail.readonly`, "restricted" [G1] | the same password |
| Limits of theirs | 10,000 recipients a day, 30 messages a minute [M2]; 10,000 calls in 10 minutes, 4 at once, for each mailbox [M3] | 2,000 messages a day, 500 on a trial [G2]; 6,000 units a minute, a send is 100 [G3] | the server's own |
| Taken | 202; Microsoft says the work is not complete then [M1] | 200 with the ID and the thread | 250 after the last dot |
| Unknown | 5xx, or silence after sending | the same | silence after the last dot |

- **What the one way out must learn:** a text body (`text/plain`; Graph takes the whole email that way [M1]), and a call whose answer is a key: it is sealed inside the transport and never handed to the caller.
- **Outlook needs only `Mail.Send`** because our file is small. Files of 3 MB and more need a draft and `Mail.ReadWrite` [M4]: not asked for; such a file is refused before the yes, "This file is too large to send from here."
- **Renewing keys** is done by one worker under a lock, the new key stored before the old one is dropped. A refused key pauses the connection and tells who connected it: "Outlook no longer accepts the sign-in. Connect it again." Google drops a Gmail key when the person changes their password, and after six months unused [G4]; Microsoft's lasts 90 days, and each renewal brings a new one [M5].
- **The mail server** does not fit "HTTPS on 443, listed hosts": the company types the host. Its transport, `mail-server-transport.ts`, is one new line in `connector-egress-sites.test.ts` and an open amendment of ADR-0080. It speaks only 465 (TLS from the start), 587 (nothing is said before TLS stands) and 993 for reading [R1]; checks the certificate against the name; looks the name up once, refuses every private, local and own address, and connects to the address it checked; bounds each line, the whole answer and the time. The host stands in what the passkey signs.
- **Not for Microsoft accounts:** Microsoft is taking passwords away from sending: off by default for new companies from the end of December 2026, end date to be told in the second half of 2027 [M6]. The form says "Choose Outlook". Google takes only an app password with two-step sign-in [G5].
- **An "unknown" is looked up** where the mailbox may be read: our Message-ID in the Sent folder. Found: sent. Not found proves nothing: it stays unknown, and a person looks and says "It went" or "It did not go".

## 2. A message without a paper
**The design.** `declareDocumentEmail` is widened: the paper may be left out; `to` is the customer's address field, or the colleague a link names; `ways` says inside the app, email, or both; `gate` is the act of that type whose right is asked (default: change the record). The same form and the same draft kind of the assistant, no longer first line.
**The act.** `sendMessage`, `onlyByYes: 'sends'`. A press on a record, on ticked rows (20 at most, each read), or proposed by a workflow: then it waits in the one list where workflows ask. An assistant or a program proposes the message by its name only; it never gives an address or words.
**What a person reads before the yes:** from which mailbox, to whom, subject, words, the file if any, how many went today and what is left of the day.
**Stored:** the same outbox: way, connection, the kind of cause and its ID, "not after". Paper, record and customer may be empty, together and only as the design says. A unique key on cause, receiver and way: one cause sends one.
**A way** is a sender registered by its kind. A chat tool is one more entry with its own form of receiver.

**Notices get a moment.** Today a view that tells is worked out when a person looks. A pass each minute, on the scheduler that exists, asks each view whose design says "also tell by itself":
- It asks with the rights of the robot of the design, as workflows do, and groups by the link that names the person. It takes 500 at most; more, a failed or a cut read changes nothing and says so.
- True and not standing yet: one row in `personal_inbox`, channel `view/v1`: view, record, person, since when. No longer true: the row ends. True again later: a new row, a new cause. At most one a day for the same view, record and person.
- **When it is switched on**, what is true already is written down and not sent. So 500 old notices send nothing.
- What was true only between two passes is not told.
- **The email holds the company's own words and a link to sign in; no name and no figure of the record.** What the person may not read is never sent, and a right lost later needs no taking back.
- "Mark as read" then works by a function the serving login may call already (`personal_inbox_mark`), which learns the new channel. `NOTICE-READ-MARKS.md` needs no new grant any more, for views that tell by themselves.
- "Waits for your yes" is an answer about whoever looks, and no robot can ask that. It needs one more thing in the catalogue: an engine says WHOSE it is. Its own small piece, and wanted soon.

**Later, place left, not built:** a sign-in code (words sealed and never shown in a list, "not after" ten minutes, tried once, written only by the sign-in process) and a confirmation to a customer (a cause of its own kind).

## 3. A mailbox that receives
**Fetching.** Every two minutes, by asking; no door from outside is needed. Outlook: what changed in one folder, from a kept mark [M7]. Gmail: the history from a kept mark; when Google no longer has it, a full look from the last day read [G6]. Mail server: the message numbers of one folder; if the server numbers anew, compared by digest. It begins on the day of connecting: no old mail is taken in. Nothing in the mailbox is changed or marked as read.
**Once.** Message and new mark are stored in one transaction. Unique: mailbox and the provider's ID; beside it the digest of the whole message.
**What is kept:** from, to, subject, day, the words as plain text (HTML turned into text, 1 MB at most, "cut" is said), names and sizes of files, our reading of its thread. The original stays in the company's mailbox. Nothing is drawn as HTML, no picture is fetched, links are shown as text.
**Files** go through the scanner and the file store that exist: 10 MB each, 20 for a message. A virus: not kept, and said. Scanner down: "being checked", and nobody opens it. Mail may fill half of a company's file store, then files stay "in your mailbox" with a press to fetch one.
**Tied to a record only where it is certain:** it answers a Message-ID of ours, or stands in the thread Gmail gave us for a message of ours; and mailbox and message are of the same company. The page says "Answers your email of 3 March" and shows the address it really came from, never "from the customer": a sender is easily forged. All other mail waits in the list; the same address on one customer's record is shown as a suggestion, and a person ties it. Subject lines count for nothing.
**Who reads.** Whoever connected it, and the people named on that mailbox. A company can also choose "whoever may open the record it answers". Off at the start.
**How long.** The company chooses 30 days to 2 years, 180 days at the start. Then words, addresses and files are blanked; the row with day and digest stays, so it is never fetched again. Tied mail is kept as the files of that record are.
**The lists:** "Mail received", "Mail sent", "Mail that did not arrive": sources any list, view, card or record's page can use.
**A workflow may begin here.** As with START-1's clock, a ROW says "this mailbox begins that workflow", and the workflow's released start is "a message". What is handed over: the message's ID as the fixed occurrence, day, company of the mailbox, the record if tied. Never begun by our own mail, a bounce or an automatic answer (`Auto-Submitted`), and 200 a day at most, so two robots cannot answer each other for ever.
**A file into a form.** "Fill from a file" gets a second place to choose from: files of mail this person may read, scanned. The rest is as today: the person checks and saves.
**A text is data.** It chooses no company, record, address, act or rule. An assistant sees it only where the company allowed it for that mailbox, marked as a stranger's text, and what it proposes needs the same yes as before. Google forbids using such mail to train a general AI model [G7]; the same is promised for every mailbox.

## 4. A yes stays a yes
- **By press:** as today. The passkey stays where people sign in.
- **By a rule** (question 1). The rule stands in the design: which message, when, to whom, how many a day; the approver reads it as one sentence: "When a repair moves to Ready, email its technician. At most 40 a day." It can only name a message with fixed words and a receiver from a link; never a typed address, never a paper that names money. Off until a person switches it on, as an ordinary act; off again at once. It is theirs: they leave or lose the right, it stops and says so.
- **Limits for each day,** counted under a lock in the database, in the company's own day: for the rule (needed), for the mailbox (200 at the start, 1,500 at most), for one receiver by rules (5). Over a rule's limit: it waits in the list for a person and never goes by itself the next day.
- **Stopped addresses:** refused for good, or a person wrote "wants no mail". Compared again at the handing over. Taking one off is a person's act, with a reason.
- **Bounces** need the mailbox to be read: a delivery report [R2] that names our random Message-ID adds "Came back" to that message and stops the address. A forged one can only come from who had the message. Where mail is not read, the list says: "Mail that comes back to this mailbox is not seen here."

**Refusals, in words:** no mailbox connected; the mailbox is paused; the address is stopped, and since when; the day's limit is reached; the file is too large; the customer has no address; changed since you read it; one went already for this. Each ends with "Nothing was sent."

## 5. What a company does, and what the platform owner has to register
**Company, Outlook or Gmail.** 1. "Connect a mailbox", choose which. 2. Sign in at Microsoft or Google; their page names the one right. In some companies the IT administrator must agree first; the form says so and has a text to send them. 3. Back here: read the address, the company and what it may do; say yes with the passkey. 4. "Send a test to myself". Receiving is a second, separate yes. **Mail server:** host, address, user name, password; then steps 3 and 4. The password is sealed at once and never shown again.
The way back from the provider is checked against the person's own session, once, within ten minutes, with PKCE; the account must be the one shown.

| | What you register | Cost | How long |
|---|---|---|---|
| Microsoft | An app for all companies, with a web domain of yours, and "verified publisher": needs a company account in the Microsoft AI Cloud Partner Program [M8] | none for verification [M8] | minutes once the partner account is checked [M8]; that check is not promised a time. Unverified, many companies cannot agree to it |
| Google, sending | A project, your domain, privacy page, a film of the use; review of a "sensitive" right | none found | up to 10 days [G8] |
| Google, receiving | The same, and a security assessment by an outside firm, **every 12 months** [G9] | not published by Google. Found: 540 USD a year in a forum, 15,000 to 75,000 USD from a seller of another way. Ask for a quote | several weeks [G9] |
| Mail server | nothing | none | none |

Until Google has approved, keys end after 7 days in its test mode [G4]. **Each company also has to** let its domain vouch for its mail (SPF or DKIM, for Google's receivers [G10]); with its own Outlook, Gmail or server that is mostly done.

## 6. Threats

| Threat | What stops it |
|---|---|
| A key is stolen from the database | sealed; the master key is a file on the host; the passkey signs the account; "Disconnect" ends it here and asks the provider to |
| The reading process is taken over by a mail | own login, only mail keys, no rights of a person, bounded sizes, no HTML; it can store rows and hand over what is approved. **Left over:** it can use the mailbox keys while it runs |
| A mail server's name leads into our own network | private addresses refused, the checked address is the one used, three ports |
| Hidden lines in an address or subject add receivers | strict form in TypeScript and SQL, as today; the writer encodes every part |
| Two workers, a crash, a restart | one handing over at a time under a lock; "later" only for what was surely not taken |
| Another company's mail or mailbox | the company comes from the mailbox's row; asked in each function |
| A mail steers the assistant | section 3; nothing it proposes runs without a yes |
| A flood of mail | 500 messages a pass, the day's bounds, half the file store; the mailbox pauses and says so |
| A colleague reads a private mailbox | readers named by whoever connected it; the change is in the history |

**Two at once:** the outbox lock, the unique cause, the mailbox's revision. **Undo:** a message that waits can be stopped; one that went cannot be taken back; connecting ends by "Disconnect", which stops what waits. **The design changes:** a message whose declaration is gone is stopped by name, as today; mailboxes are rows and stay; a rule or workflow that is gone starts nothing, and that is told.
**Cost on 10,000 records:** the outbox and the mail lists are read by index and page; a view that tells costs one list read a pass. 10,000 mails of 10 KB are about 100 MB. To be measured in slices 5 and 6.

## 7. Slices, smallest useful first
Each stays closed in the real sign-in, and live calls stay demo-only until question 4.
1. **Outlook sends the papers of today.** Connecting, keys, the new login, the four answers, day limit of the mailbox, stopped addresses, "Mail sent" and "Mail that did not arrive".
2. **A message without a paper,** by press or proposed by a workflow, inside the app and by email.
3. **The ordinary mail server sends.** Needs no registration: if Microsoft's takes long, it goes first.
4. **Gmail sends.**
5. **Notices are written down once** and may be sent to the colleague, with question 1.
6. **Receiving:** Outlook and mail server; tying, files, readers, blanking, bounces, looking up "unknown".
7. **A workflow begins with a message** (after START-1), and a file from mail fills a form.
8. **Rules to customers**, only on your own yes. 9. **Gmail receives,** if you pay for it.

**Tested against stand-ins only:** recorded answers for the two HTTPS services, and a small mail server of ours inside the tests, which counts what it took, dies after the last dot, answers late and lies. No test has a key or a network.
**Done when,** on a made-up type: killed after the last dot, the stand-in counts one and the page says unknown; too busy twice, then one; two workers, one; a notice true for a week sends one, and nothing for what stood at the start; the same mail fetched twice stands once; an answer finds its record and a forged one does not; a second company sees and gets nothing; the day's limit holds with two workers; all of it is set up, changed and taken off in Customize by hand and by a draft of the assistant.
**Controls ("break it")** for: sent again after unknown; a rule over its limit; a key read by another login; mail tied over two companies; read by who is not named; sent to a stopped address.

## Left out
Copies and several receivers; HTML mail; answering inside a thread; calendars; old mail; shared mailboxes of Outlook (other rights); marketing mail, which needs consent and a way to unsubscribe; a chat tool.

## To be amended openly, with slice 1, 3, 5 or 6
ADR-0080: Outlook, Gmail and own servers in place of Resend; a typed host for mail. ADR-0088: receiving (R7 left it out), a message without a template, rules by themselves after your answer.

## Not checked
- **No provider page could be opened from this sandbox.** The facts marked [M], [G] and [R] come from a search that read those pages; each is to be read again before slice 1. Prices of the assessment are hearsay.
- Whether Outlook and Gmail keep our Message-ID. If not, slice 6 needs their own ID of the sent message; for Outlook that needs the right to read. A try with a real mailbox decides it.
- The size Graph takes in one call (4 MB is told, not found in its pages); our largest PDF becomes about 2 MB there.
- Whether a company's own Google project for itself alone escapes the assessment.

## Sources
Microsoft (learn.microsoft.com): [M1] graph/api/user-sendmail · [M2] defender-office-365/outbound-spam-sending-limits-troubleshoot · [M3] graph/throttling-limits · [M4] graph/outlook-large-attachments · [M5] entra/identity-platform/refresh-tokens · [M7] graph/delta-query-messages · [M8] entra/identity-platform/publisher-verification-overview. [M6] techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835
Google (developers.google.com): [G1] workspace/gmail/api/auth/scopes · [G3] workspace/gmail/api/guides/quotas · [G4] identity/protocols/oauth2 · [G6] workspace/gmail/api/guides/sync · [G7] workspace/workspace-api-user-data-developer-policy · [G8] identity/protocols/oauth2/production-readiness/sensitive-scope-verification · [G9] identity/protocols/oauth2/production-readiness/restricted-scope-verification
Google help: [G2] knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace · [G5] support.google.com/mail/answer/185833 · [G10] support.google.com/mail/answer/81126. Prices: groups.google.com/g/google-apps-script-community/c/wlibwqM0hlg, truto.one/google.md
Standards: [R1] rfc-editor.org/rfc/rfc8314 · [R2] rfc-editor.org/rfc/rfc3464
