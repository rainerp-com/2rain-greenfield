YOUR ID: MAIL-1
EMAIL THAT REALLY LEAVES AND ARRIVES, AND ONE MESSAGE FOR ANY CHANNEL. CRITICAL, DESIGN ONLY for now. Migration 0475.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

STANDS TODAY: a queue that sends a paper once for each yes (docs/execution/packets/SEND-MAIL-1.md, 0284, packages/postgres-provider/src/document-email.ts) behind `MailSender` (packages/runtime/src/mail-sender.ts) with a stand-in only; an email must carry a file. Notices inside the app come with batch 285. Sealed keys and connections (0150), one way out (connector-transport.ts: HTTPS on 443, listed hosts, refused outside the demo). Old, unused tables for talks and inboxes (0063, 0066). NOTHING receives mail.
DESIGN, at most 200 lines:
1. **Three senders** behind the one interface: Outlook (Microsoft Graph), Gmail, and an ordinary mail server with a password (the third the owner named works so; say how it fits the one way out, or what small transport it needs). Read the providers' own documentation for limits and rights, and ask for the least right that works.
2. **A message without a paper**, to a colleague or a customer, by any channel the company connected (in the app, email, later a chat tool): started by a press, a workflow's step, or a notice that became true. Today a notice is worked out when a person looks, so nothing has a moment to send: say what stores it, once for each person and cause. A short code for sign-in and a confirmation to a customer must fit in later.
3. **A mailbox that receives:** each message stored once, tied by its thread to the record it answers where that is certain, files scanned, who may read which mailbox, how long it is kept. A place from which a workflow may begin (packet/START-1) and from which a file may be read into a form. A text in an email is data: it never steers an assistant or picks a company.
4. **A yes stays a yes:** nothing leaves without a person's press, or a rule the company switched on in plain words, with a limit for each day. "Unknown whether it left" is never sent again by itself. Bounced and refused mail is a list.
5. What a company does to connect its account, in steps a person can follow; what the owner of the platform has to register with each provider, what it costs and how long approval takes: with sources.
6. Threats, logins and grants with one plain sentence each; slices, smallest useful first; all of it testable against stand-ins.
Push "DESIGN READY MAIL-1" and stop there.
