Verdict: ACCEPT
29176c7deb73d8e6b773a10f44f9651b57660814

Read once: the difference 334315abb6..29176c7deb, by git only. I ran no test: "tested" means that I read the test and it asserts the point.
M3 = db/migrations/0403_mailboxes.sql, M4 = db/migrations/0404_outlook.sql, P = packages/postgres-provider/src.

## Blocking
Nothing. Outlook cannot be reached in the product as it stands, so no person or company meets the points below today. **The first four must be cured before Outlook is opened**, in the piece of work that adds the app file.

## Before Outlook is opened
1. **A sign-in that failed is never told.** M4:154 `mail_sign_in_told` exists, but nothing calls it, not even a test. The person reads "You are signed in at Microsoft. In a minute the mailbox stands in your list" (P/mailbox-acts.ts:274) before Microsoft has been asked for the key.
   Example: the owner of Harbour Rentals signs in again with a private account by mistake. They read that sentence; the mailbox stays "Paused", and nothing says "that was another account". The same silence follows no address, a refusal, an address already used, and a token that was not accepted.
   Two lines of the record are therefore not true: "that person is told what became of it", and "refused in words" for an account without an address.
   Cure: show the outcome in words, on the list or on the page of the way back; one test for each outcome.
2. **When our own app secret runs out, every Outlook mailbox stops for a wrong reason.** P/mail-outbox-work.ts:340: a call for a key that Microsoft refuses for our app's sake becomes "server not reached", and no log line is written. After 24 hours each paper is closed. No customer can mend it, and nobody at our side is told.
   Cure: a log line with the error code, a reason of its own, and a date to renew the secret by.
3. **The address may not be the one the mail comes from.** P/mail-outlook.ts:176 takes the claim `email`. Microsoft writes about it: "isn't guaranteed to be correct", and to use it only as a suggestion. The signature proves that Microsoft wrote it, not that the mailbox has that address.
   Example: a private Microsoft account that was made with another provider's address. Mail goes from the account's own mailbox. I expect either a refusal or another sender at the customer's; only a real try shows which.
   Cure: a test mail first, and the first paper only once a person has seen its sender. Correct "an address is only ever the one Microsoft named" to say what that proves.
4. **In the local demo the way back would always say "not yours".** Its cookie for the chosen person is `SameSite=Strict` (apps/web/src/app-server.ts:2177), so a browser does not send it on the way back from Microsoft, and the server then takes the ordinary demo person. The tests set the cookie by hand and cannot see this. The signed-in store has `Lax` and is fine. But real calls are allowed only in the local demo's mode today (P/connector-transport.ts, `realProviderCallsAllowed`). The opening has to settle both together.

## Small (none blocks)
5. "Only the last one counts" (step-catalog.ts:2083): each sign-in that was begun stays good for its ten minutes. The last one that comes back wins. No harm: all belong to the same person.
6. A sign-in that never came back, or was never taken, keeps its sealed halves for good. They are of no use after ten minutes; a sweep could empty them.
7. If a key is renewed in the very seconds in which the owner signs in again, the sign-in ends without a result and is begun again. Rare, for a paused mailbox renews nothing.
8. The way back has one title ("Connect Outlook") and one reader. The next outside service needs a way to choose between them.

## The owner's table, corrected in plain words
The rights match the grants (M4:164-167). Four lines should say more:
- `mail_sign_in_told`: the page MAY ask what became of a person's own sign-in. Today it does not ask.
- `mail_sign_in_take`: across all customers of the installation, up to twenty at a time, with the sealed code; each once.
- `mail_sign_in_done`: it also ends a mailbox that still waited for its passkey, and lets a paused one go on.
- `connection_secret_put` for the mail login: it writes a key of any customer's mailbox, also of one at an ordinary mail server, and of no other kind.

## What I looked for and found
**1. The three things.**
- The guard now asks everybody for the owner's seat but the workers of the list and the owner of the tables (M3:65). Where a passkey switches a mailbox on, it asks for the seat of who signed (M3:58). Tested with a login that is made later and inherits the pages' rights: a bank connection yes, a mailbox no. Its control is in.
- The table took over all my lines of slice 1.
- "No email leaves at the moment: the part that sends is not running" stands before the yes, on the paper's page while it waits, and in the list; only where there is a mailbox.

**2. Signing in.**
- Bound to one person, one company and one state of 256 random bits, kept as a digest; once; ten minutes; asked in one update, so two at a time cannot both win. Another owner with the whole address gets nothing; tested.
- It is NOT bound to one session, and the record says so. The same person on a second device can end it. I accept that: nobody else can.
- Code challenge and nonce are there. The return address comes from the app's settings, never from a request.
- The code is not shown on the page, which is not stored and sends no referrer. Our logs hold no address of a request. The code does stand in the browser's history and could stand in a proxy's log, but it works once and only with the app's secret and the sealed half.
- Somebody who wants the owner to connect THEIR mailbox needs a state that the owner began, and then the owner's passkey, which shows the address. "Sign in again" takes only the same account (tenant and person).
- Rights: `openid`, `email`, `offline_access`, `Mail.Send`. Microsoft names `Mail.Send` as the least that sends. No mail can be read.

**3. Keys.**
- The page seals the code and the verifier and can read neither back. Only the mail login takes them, and only with the app's secret do they make a key.
- The transport takes the keys out of an answer before any caller sees it. An error that would carry one is cleaned. The short key lives in memory only, sealed.
- Renewed twice: the version number lets one win, and Microsoft does not take the old key away. Lost on the way: the old one is still good. Refused, locked, or consent taken back: the mailbox pauses and its mail waits.
- A key of a mailbox that was ended is retired here; the page tells the person to take the app away at Microsoft too.

**4. Sending.**
- "Later" only for 429, for 401, or before the call. A 5xx, a cut line, a time-out or an unexpected answer is "unknown" and never goes again by itself. No call begins after 60 seconds; five minutes for the answer fit into the six of the attempt.
- 400, 403, 404 and 413 are "not sent". 202 is "taken", as Microsoft describes it, not "arrived".
- A copy lands in Sent, by Microsoft's own rule. Whether it changes sender, name or message number is not known.
- A file of 2,000,000 bytes or more is refused at the yes; by my count a smaller one fits into the call of 4,000,000 with some 350,000 to spare. The bytes come from the same approved record as in slice 1.

**5. Closed: proven by reading.** `outlookApp` is only passed on and never made in product code. No product code calls `registerMailOutboxWork` or `selectConnectorTransport`. `NORTH_STAR_MAIL_APP_FILE` is read by nobody. Without an app the act says that it is not registered, `/steps/back` does not exist, and no link to Microsoft is made. A test holds the first point. A store without a mailbox goes the same road as before.

**6. The migration 0404.**
- Every function has a fixed search_path; every one in `platform` is a definer, and PUBLIC is taken off the new ones. The new table is closed by row rules, has no grants, and lets nobody delete.
- The seat is asked at the beginning, at the way back and again when the key comes. `connection_secret_put` keeps 0150's text and rules; only who may enter is wider, and the guard on the table holds that to the kind. `document_email_from` does what it did and asks the size first. No protection was lost.

**7. Rule zero and the assistant.** Two acts more in the general catalog, and one general answer: a link that leads on, HTTPS only. `/steps/back` is of any act and is listed as general. Neither act is marked for the assistant.

**8. Tests and controls.** Seven new controls, each on keys, who may, or once only. One older test (the day's limit) now asks for the company's own day, which is right. The check that no product code says "sent" names the new file. Nothing was weakened. The recorded answers are our own, so they prove our side only.

## What a real try needs, in plain words for the owner
- **An account for the app.** Outlook asks who we are. Somebody registers "2rain" once in a Microsoft business directory, with a work account. I know of no fee for that, but found no official page that says so. Not yet needed: Microsoft's "verified publisher". Without it, the page says "unverified", and other companies usually need their administrator's yes. It asks for a Microsoft partner account and a web address of our own.
- **What we enter there:** the one return address, the four rights above, and a secret with an end date. The secret goes into a file on the server, never into a message.
- **Two mailboxes for trying:** one Microsoft 365 business mailbox (a paid licence for one person, or one you have) and one free private Outlook account. Plus one address elsewhere to receive.
- **A little work first:** the app file, the mail worker started, and points 1 to 4 above.
- **The steps:** sign in; read what Microsoft shows; passkey; "Send a test"; look at the sender in the mail that arrived and at Sent; send a paper of 100 KB and one just under 2 MB; take the app away at Microsoft and see that the mailbox pauses; sign in again with the wrong account, then with the right one.
- **Nobody's customers:** only our own addresses until all of that is right.

## For the join (only what is new)
- 0404 follows mail's 0403: renumber both. The controls that name the files go along: 12 of MAIL-1 (8 name 0403, 4 name 0404), 7 of SEND-MAIL-1 and 1 of INT-1a.
- DOOR-1 (45ea837ca0) now refuses a program key on every kind of `connection_key_logins()`, by itself, whichever comes first. With M3:65 my point of slice 1 is closed on both sides. If DOOR-1 adds a line there, it must add it to 0404's text, for that one replaces 0403's.
- BATCH-286 stands at 8362754479: since 1542cb513d one test changed, nothing that touches mail.
- Sum again: tables (386 here), controls (2,634 here), refusal words, CI lists, the snapshot. `/steps/back` stays in the list of general blocks.

## Not read
The snapshot, except by search. The full bodies of the other lanes. Whether GitHub's run is green. Microsoft was not called; four of its public pages were looked at (sending, keys, claims, publishers).
