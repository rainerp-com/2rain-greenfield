Verdict: REVISE
42bee077bb9dfbb7bec315b7dccd526194110c6c

Read against the code at that commit with git only; nothing was run. Provider pages opened on 28 December 2026. The shape is right: one outbox widened, the yes compared again at the handing over, "unknown" never repeated, notices with a moment, a login of its own. What follows is where it would lose or double a message, tell the wrong person, or ask the owner for less than it takes.

## Faults, by weight

**1. The once-only store does not carry three senders or "later"; the design lists its functions as existing, "as today".**
- a) Three senders stop each other's mail. `document_email_next` takes the oldest message whoever it is for, and `document_email_hand_over` ends it with `senderChanged` when another sender asks (0284, restated in 0379). Case: one owner has two companies, A on Outlook and B on Gmail. The Outlook pass picks up B's invoice and stops it for good.
- b) "Later" has no place. `document_email_events` has place 1 for the handing over, once for ever; a message with place 1 is made "unknown" at the next look, and `document_email_answer` takes only `sent` and `notSent`.
- c) Two ways to a double. The worker sleeps past the 120 seconds and the message is "unknown"; a person says "It did not go" and sends a new one; then the worker writes "later" and the old one goes too. And if the late answer is "sent", the person's word has already used place 3, so the truth is refused.
- Cure: pick by connection, and never end a message because another sender asked. Number the attempts, each with its own ticket. "Later" is taken only while that attempt is being handed over, never after "unknown". "It did not go" waits until the attempt can no longer answer. A late "sent" is always written beside the person's word, and shown. Say what stands after 24 hours: "Not sent".

**2. "Surely not taken" cannot be told apart at Outlook and Gmail.**
Case: the line breaks after the whole email went out. `connector-transport.ts` gives `connector.unavailable` for that, and the same code for "no such host" and "connection refused". Read as "no connection made", the message goes twice.
Cure: for the two HTTPS services "later" comes only from an answer that says so (429), or from a failure BEFORE the send call (renewing the key). Everything thrown by the send call is unknown, unless the transport learns a code of its own for "never connected".
The mail server's row lacks its answers. Later: 4xx at any step, also after the last dot, and a break before the last dot was handed to the line (RFC 5321, 4.1.1.10: the server must then drop it). Not sent: 5xx, also after the last dot. Silence or a break once the last dot may have gone is unknown.

**3. The pass that writes notices down asks with the robot's rights, and so tells what the person may not know.**
Case: a view "margin under 10 %" tells the job's technician; their role hides the margin. Today they are not told: `notice-read.ts` asks each view AS that person, and `notice-source.ts` lists the fields a view goes by, because "what it goes by would be told by its being there". The robot sees the margin, `tellings_put` asks only whether the person may read the list, and the technician gets an email "Look at this job". The same for a record kept from a role (READ-SCOPE-1). "What the person may not read is never sent" is then untrue.
Cure: `tellings_put` asks for that person the list, the record AND every field the view goes by, and again at the handing over. Otherwise nothing is written.

**4. A colleague has no email address in the system, and question 1 rests on "colleagues".**
`staff_accounts` (0045) holds a name and `recovery_contact`, free text used to recover a sign-in. The design says "the colleague a link names" and not which address. If it becomes a field on an employee record, whoever may change that record turns "to colleagues" into "to anybody", by a rule, without a press.
Cure: "colleague" is an active member with a work address on their own account, proved once by a code or set by the owner, and used for nothing else. Name the column and the function in the owner's list. Without it rules to colleagues cannot start.

**5. The list for the owner is not whole, and the wall of the new login stands on one side only.**
- `connection_secret_read` still opens every key for `north_star_connector_worker`, so also the keys of mailboxes. Cure: it refuses mail connections, and the new login gets only those.
- Missing, though needed: the list of environments (`workflow_environment_ids`, today the workflow worker only); reading the live mailboxes and their mark; pausing a connection whose key is refused (`connection_set_status` asks for a person); keeping and using up the sign-in state with its PKCE secret; who changes the code into a key; `connection_secret_put`, which the serving login has already and would now use for a typed password; where the platform's own app secret lies.
- `connection_guard` lets only the connector worker pass as a worker: a changed body, to be named.
- The words the passkey signs (`document_email_terms`) become empty without a file, and do not name the mailbox. The design wants both.
Cure: one row each, with its plain sentence. A login of its own is right.

**6. "Outlook needs only `Mail.Send`" and "their page names the one right" are not true.**
Step 3 of connecting reads the address. `Mail.Send` and `gmail.send` cannot: Gmail's own profile call refuses `gmail.send`, and Graph's `/me` wants `User.Read`. A lasting key at Microsoft needs `offline_access`.
Cure: ask also for `openid`, `email` and, at Microsoft, `offline_access`. Take account and company from the signed ID token, store tenant and user ID as the account, and say on the form that two or three lines will stand there. Mail right: still only `Mail.Send`, or `gmail.send`.

**7. Slice 1 leaves out what ADR-0088 asks for before any real sender.**
It wants a looked-up answer for "unknown, check". Slice 1 asks no right to read, so there is no look-up, and `message_settle` is in no slice. After the first silent answer an invoice stays "unknown" and nobody can write down what became of it; a reminder that is unknown is refused for that day for good (`emailReminderUnknown`).
Cure: `message_settle` in slice 1, with "look in your Sent folder" and the time. Amend that sentence of the ADR openly: a person looks where the mailbox is not read.

**8. The switch of a rule is not tied to what was switched on.**
Case: Ann switches on "When a repair is Ready, email its technician". Bob publishes other words and another link. The rule goes on, in Ann's name, with words she never read. The design stops a rule only when it is gone.
Cure: the switch holds the digest of the rule, its words, its receiver and its limit. Any change puts it off, and says so. Where people sign in, switching on takes the passkey: it stands for all the yeses after it.

**9. Twenty ticked rows on one yes is a question ADR-0088 keeps for the owner, and it is not among the five.**
R4: one message for each approval; the amendment of 23 December: "Several on one yes is a question for the owner". The design builds it in a half sentence. It also meets ROLE-SEND-1's limit of five emails in 15 minutes for a role (0379).
Cure: make it question 6, or leave it out. One at a time until then.

**10. A mailbox has no one after its person, and other readers go round its list.**
- The person who connected it leaves: nobody can name readers, change the time it is kept or connect it anew, and the key goes on sending and reading. Cure: when their account ends the connection pauses and says so; the owner of the company may take it over, which starts with an empty list of readers and is in the history.
- "Mail received" is a source for any list, card, report, workflow and assistant. The design asks the list of readers in one function for people only. Cure: the source asks it for everybody, a robot is on it only when named, and on a record's page who may not read sees nothing, not even that mail came.
- Not said: what happens to stored mail after "Disconnect". Cure: the time it is kept goes on, and a press blanks it at once.

**11. Tying: "the address it really came from" cannot be known, and Gmail's thread is not certain.**
The From line can be written by anybody. A customer forwards our quote; whoever has it can answer with our Message-ID and any name, and that stands on the record as an answer.
Cure: "It says it is from ...", with a warning when it is not the address we wrote to, or when the receiving service's own check failed. Its files never fill a form without that warning. Tie by our Message-ID only and drop Gmail's thread.
And at Outlook the tie may not work at all: see the table. Slice 6 must not start before one try with a real mailbox.

**12. "Refused for good" stops the address, also when the address is not at fault.**
Case: the server answers 552 "too large" or 554 "looks like spam", or our own sender is refused. The customer's good address goes on the stopped list, and next month's invoice does not go.
Cure: stop only on a refusal of that receiver (5xx to RCPT TO, or a report with "failed" and 5.1.x), and only the receiver of OUR message, never an address named in the report. A full mailbox or "delayed" only adds a line.

## Take along
- Names: IPv6 addresses that carry a private IPv4 (`::ffff:`, `64:ff9b::`, 6to4) count as private. Throw away what came in clear before STARTTLS. The mail login holds the same master key file as the others; give mail a key of its own (`kek_id` exists).
- "Disconnect asks the provider to end it": Google can. Microsoft offers only "end ALL sign-ins of this person", with a right of its own. Say "take it away at Microsoft" and give the link.
- Keys at Microsoft: the old one is not taken away when a new one comes, so a crash while renewing is harmless. The lock need not be held during the call; the version number in `connection_secret_put` settles two workers.
- Outlook's message IDs change when a mail is moved, unless its immutable ID is asked for.
- 200 workflow starts a day for a mailbox: one robot uses them up and real customers start nothing. Add a limit for each sender, and tell when it is reached.
- Say when a message counts for the day: at the handing over.
- Words of messages without a paper stay for ever, as the outbox cannot be changed. Say how long, or blank them as received mail is.
- The same mailbox can be connected twice, as "Gmail" and as "mail server", for two companies: the unique key is for each connector. Compare the address too.

## Rule zero and what exists
Good: one outbox, one act, one inbox, START-1's row, the file store and form filling that exist, all set up in Customize on a company's own types. No second list and no fixed page. Two conditions: START-1 was itself sent back (who may set the row, the limits on starts), so slice 7 takes its cured form; and "waits for your yes" stays outside, as the design says.

## Which first: the ordinary mail server (slice 3), Outlook straight after
Slice 1 becomes the common part and the mail server; slice 2 Outlook; a message without a paper after that.
- It works on the first day with any mail host and nothing to register. Personal Gmail also works, with an app password; Google says a work account may not offer one.
- It is the simplest to get right once: a clear yes after the last dot, a clear no for a wrong address (Outlook takes everything and complains later into a mailbox we do not read), no sign-in round trip and no key to renew.
- Against it: a transport of its own with a typed host, and a password that opens the whole mailbox. If the first company's mail is at Microsoft, Outlook goes first: Microsoft switches password sending off from the end of January 2027.

| | What the owner does | Cost | Time |
|---|---|---|---|
| Mail server | nothing; the company types host, address and password, or an app password | none | same day once built |
| Outlook, first companies | registers one app (Microsoft Entra, a work account, a web address for the way back) and gives us its ID and secret; the company's Microsoft administrator agrees once | none | the same day. **"Verified publisher" is not needed for this**: unverified, the consent goes to an administrator, and in a small business that is mostly the owner |
| Outlook, many companies | "verified publisher": partner account, own domain | none | minutes after the partner check; that check has no promised time |
| Gmail, sending | a project, domain, privacy page, film | none found | up to 10 days. Before that, set to "in production", it works for up to 100 people behind Google's warning page; the 7-day end is only for "testing" |

All of this still waits for question 4 and the review of slice 1.

## Too much for the first year; what is missing
- Leave out: Gmail receiving (slice 9: with an app password the mail server slice reads it already), rules to customers (8), files of 20 MB, workflows begun by mail (7) until people have read mail there for a while, several rows on one yes, a chat tool.
- Missing: the company's name and signature under a message, and an address for answers when the sending mailbox is not the one people read; "Send a test" before the first real one (it is in the steps, not in the slices); a warning when our copy cannot be found in Sent.

## Facts
| Fact in the design | Found | Page |
|---|---|---|
| `Mail.Send` suffices for a whole email with a small file, sent as `text/plain` in base64; 202 is not "done" | confirmed; but see fault 6 for the address and the lasting key | learn.microsoft.com/graph/api/user-sendmail; /graph/outlook-things-to-know-about-send-mail |
| Files of 3 MB and more need a draft and `Mail.ReadWrite` | confirmed | /graph/outlook-large-attachments |
| 4 MB for one call | not found | |
| 10,000 receivers a day, 30 messages a minute | confirmed; beside it a limit for the whole company to outside addresses, 5,000 a day on a trial, 100 from an onmicrosoft.com address | /defender-office-365/outbound-spam-sending-limits-troubleshoot; Exchange Online limits |
| 10,000 calls in 10 minutes, 4 at once | confirmed, for each app and mailbox | /graph/throttling-limits |
| Microsoft keys: 90 days, a new one each time | confirmed; the old one is not taken away; a changed password does not end it | /entra/identity-platform/refresh-tokens |
| Verified publisher: free, minutes once the partner account is checked | confirmed | /entra/identity-platform/publisher-verification-overview |
| "Unverified, many companies cannot agree to it" | half true: people cannot, their administrator can | /entra/identity/enterprise-apps/configure-risk-based-step-up-consent |
| "In some companies the IT administrator must agree" | true for sending; for READING an administrator must agree by Microsoft's default: `Mail.Read` is on the list people may not grant, `Mail.Send` is not | /entra/identity/enterprise-apps/manage-app-consent-policies |
| Password sending "off by default for NEW companies from the end of December 2026" | **wrong.** Moved: end of JANUARY 2027, off by default for EXISTING companies (an administrator can switch it on again); new companies after January 2027 do not get it. End date: told in the second half of 2027 | techcommunity.microsoft.com, article 4489835 |
| `gmail.send` "sensitive", `gmail.readonly` "restricted" | confirmed | developers.google.com/workspace/gmail/api/auth/scopes |
| Outside assessment every 12 months, several weeks | confirmed | .../production-readiness/restricted-scope-verification |
| What it costs: 540, or 15,000 to 75,000 USD | Google names no price. Read on 13 December by a security firm: 675 to 3,000 for the lower level, 3,000 to 9,000 for the higher (currency not stated; Google picks the level). One seller's page, not Google's: ask for a quote | support.google.com/cloud/answer/13465431; stingrai.io/blog/google-casa-assessment-2026 |
| A company's own project for itself alone escapes it (left open) | confirmed: "internal use" needs no verification. The project must belong to that company's Google Workspace and serve only its people; each company makes its own. Not for personal Gmail | the same page; support.google.com/cloud/answer/13464323 |
| Sensitive review up to 10 days, with a film | confirmed | .../sensitive-scope-verification |
| Google keys: 7 days in testing, six months unused, changed password | confirmed; also 100 keys for each person and app, the oldest ends without a word | developers.google.com/identity/protocols/oauth2 |
| 2,000 messages a day, 500 on a trial | confirmed | knowledge.workspace.google.com, Gmail sending limits |
| App password only with two-step sign-in | confirmed; may be missing for work accounts; ends when the password changes | support.google.com/mail/answer/185833 |
| Gmail's history mark can be too old | confirmed: at least a week as a rule, then 404 and a full look | developers.google.com/workspace/gmail/api/guides/sync |
| Our Message-ID kept by Graph | **not found.** Microsoft: the email is copied "more or less intact". A Microsoft forum answer on its password server says ours may be replaced and moved to `X-Microsoft-Original-Message-ID`. Plan for "not kept" | outlook-things-to-know-about-send-mail; learn.microsoft.com/answers/questions/1421147 |
| Our Message-ID kept by Gmail | **not found.** Only a forum: kept when well formed | groups.google.com, comp.mail.sendmail |
| [G3], [G7] in detail, [G10], [M7], [R1], [R2] | not checked | |

## The owner's five questions
1. **Without a press?** Yes to colleagues first is the right advice, once a colleague has a proven work address, the switch is tied to the exact words and signed with the passkey, and each rule has its limit; to customers not in the first year.
2. **Pay for reading Gmail?** No: send with Gmail, and read it through an app password or the company's own internal Google project, which need no assessment.
3. **Who reads a mailbox?** Only who connected it and whom they name, but the owner of the company must be able to take over a mailbox whose person has left.
4. **Open real sending?** Not now: decide after the first slice is built and reviewed, for one company and one mailbox first, starting with "Send a test to myself".
5. **Who may connect a mailbox?** The owner of the company and whom they name, given to a person and never through a role, each time with the passkey.
