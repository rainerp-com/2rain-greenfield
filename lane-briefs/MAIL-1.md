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

THE READ OF THE DESIGN: REVISE at 42bee077b (29 December, 02:35Z). Full text: `git show origin/claude/review-MAIL-1-design`. The shape is right. The owner has ordered email to be BUILT closed against a test stand-in and to be shown the accounts and costs after that; nothing opens and no real host is ever called. RULINGS:
- ORDER: slice 1 = the ordinary mail server sends the papers of today (nothing to register, clear answers), with the four answers, the settling of "unknown" by a person, the day's limit, stopped addresses, "Mail sent" and "Mail that did not arrive", a test to oneself, name and signature under a message, an address for answers. Slice 2 = the same through Outlook, against recorded answers. Later: a message without a paper; Gmail sending; notices to colleagues; receiving through a mail server (Gmail with an app password too) and Outlook; the rest. Left out for now: slice 8 (rules to customers), slice 9 (paid assessment), files of 20 MB, several rows on one yes, a chat tool.
- FIRST the design again for slices 1 and 2, whole, and all 12 cures in short: "DESIGN READY AGAIN MAIL-1". The same reader reads only the difference. Meanwhile write the stand-in mail server of the tests and the red tests. THEN build: "CODE FINAL MAIL-1A" for slice 1, then "CODE FINAL MAIL-1B" for slice 2.
- Every fact marked "wrong" or "not found" in the read is corrected in the design. Plan for a Message-ID that is not kept.
- Shared with DOOR-1, and yours because you build first: (a) the narrowed reading and renewing of sealed keys of 0150, by login AND kind of connection, one pair of functions, the old connector login no longer reads a mailbox key; (b) the one guarded outgoing connection to a host a person typed (name looked up once, private, local and own addresses refused, that very address used, no redirect), in a file of its own that HTTPS can use later. DOOR-1 uses both.
- Who may connect: the owner's seat alone for now, with the passkey, as in DOOR-1. A mailbox whose person has left: the owner of the company may take it over or end it, and that is in the history.
- FOR THE OWNER'S LIST, with the read's advice as the default built: the design's five questions, each login, right and function with one plain sentence, whole.

THE SECOND READ OF THE DESIGN: ACCEPT at d793fd53b (29 December, 02:30Z), with six changes and a short list, taken by you without another read. Full text: `git show origin/claude/review-MAIL-1-design-2`. All six go in before the code they touch; 3, 4 and 6 also into the owner's table. RULING on 4: no live connection is bound anywhere, the demo switch included; the tests hand in their own dialler, and one test proves that without it nothing is dialled. Now build slice 1: "CODE FINAL MAIL-1A", then slice 2.


## SLICE 1 IS READ, 29 December: ACCEPT at 334315abb (claude/review-MAIL-1A-code). Three things with slice 2
1. NOW, in 0403: the guard on a mailbox's connection (line 58) asks for the owner's seat only when the login is `north_star_runtime`. Turn it round: EVERY login that is not one of the named workers or the installer needs the owner's seat, so that a login made later (DOOR-1's `north_star_program`, which inherits the rights) is never let through unasked. One test with a login of another name that inherits.
2. The owner's table corrected in the six lines the read names (`mail_rows_read` gives the reading login every paper's email of the company; the list does the narrowing).
3. An approved email waits without end where a mailbox stands and no mail worker runs. The page and the review say so in words ("No email leaves at the moment: the part that sends is not running"), and the steps for opening say: the worker first, then the first mailbox.
Then slice 2 to its end: CODE FINAL MAIL-1B; the same reader reads slice 2 and these three.


## SLICE 2 IS READ, 29 December: ACCEPT at 29176c7de (claude/review-MAIL-1B-code). One last small round, then the packet rests
1. The four things of the read, now and not on the day it opens: a sign-in that failed is told (`mail_sign_in_told` is called; the page says what happened and what to do); our own app secret that ran out has a reason of its own, a line in the log and words for the owner, and every mailbox goes on by itself when it is renewed; the first thing after connecting Outlook is a test mail, and a person confirms the sender they see before any paper goes; the way back in the local demo works (its cookie), without making the cookie weaker behind the real sign-in.
2. The two lines of the record that said a person is told, true.
3. A short page `docs/guides/connect-email.md`, for a person who is no programmer: what a real try with an ordinary mail server and with Outlook needs, step by step, what costs money and what was not found out. No names, no keys.
Push BUILT MAIL-1. I read the lines myself. Later slices (rules without a press, mail that arrives) wait for the owner's answers; do not begin them.
