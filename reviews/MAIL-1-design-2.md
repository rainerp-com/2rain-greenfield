Verdict: ACCEPT
d793fd53b2278ae5ee2aff3b0ea5605416f05cf5

The reader wrote: "Verdict: ACCEPT, with the changes below". The changes named below are part of the acceptance.

Read: the difference 42bee077b..d793fd53b, against the code at that commit, with git only; nothing was run. The seven cures asked for work on the code as it stands, once points 1 to 6 are in. The lane can take all of them, and the short list, without another read of the design; the code read looks for each by its number. Points 3, 4 and 6 change the owner's list, so they go in before the owner sees it.

## Real faults, by weight

**1. A mailbox that is paused or ended is never looked at again, so its messages never end** (cures 1, 7, 10).
`mail_next` takes "only messages of the mailboxes that are live", and `mail_environments` lists only customers who have one. But that same step is what makes an overdue message "unknown" (0379, first lines of `document_email_hand_over`) and what must write "Not sent" after 24 hours.
- Case a: message 1 is being handed over and the worker dies; the mailbox is paused. Message 1 stays "handing over" for ever, and `mail_settle` takes only an "unknown" one.
- Case b: five invoices wait, the password is refused, nobody repairs it. After 24 hours they still wait, and every new yes for them is refused (`emailWaiting`).
Cure: closing is apart from handing over. `mail_next` first closes what is overdue (unknown, 24 hours, mailbox ended), whatever state the mailbox is in; only a new attempt asks for a live one. `mail_environments` gives every environment with a message in the queue of a mailbox.

**2. "It went" does not say that the paper counts as sent.**
Today an accepted answer writes the "marked as sent" row (0243) in `document_email_answer`. The design has a new `mail_answer` and a person's "It went", and says it of neither. Case: the server was silent, the person finds the invoice in Sent and presses "It went"; the invoice still stands as not sent.
Cure: both write that row as today, once, unless one stands. "It went" also counts as gone in `document_emails_gone`. When the service says "not sent" after "It went", the page shows both and a person takes the mark back with the act that exists.

**3. A mailbox with a refused password has no way back.**
The acts are connect, words and limit, test, take over, end. The company changes its password at the provider, the mailbox pauses, and the only way is "End", which stops everything that waits, and to connect anew.
Cure: an act "Give the new password": owner's seat, same host, address and user name, then live again; what waits goes on inside its 24 hours. Another host or address is always a new mailbox with a new passkey, and `mail_box_put` changes nothing on one that is live. One more line in the owner's list. In slice 2 the same act is "Sign in again", and it must come back with the same account.

**4. In the labelled demo a real host would be called, while question 4 says "Built: closed".**
The guarded connection refuses "outside the demo". With `NORTH_STAR_CONNECTOR_DEMO=1`, which the maps use too, it dials and a real email leaves. The ruling is that no real host is ever called. The other side of it: where it is closed, a yes would be tried for 24 hours and end as "could not be reached".
Cure: until question 4 is answered nothing in the product binds the live connection, whatever the switch says. The tests hand in the dialling function and the look-up, as `fetchImpl` is today; they need that anyway, because their server stands on a private address. No setting may choose them. DOOR-1 says the same of its use: a stand-in only until the owner opens it. Closed is its own reason, not "later", and the page says before the yes "Nothing will leave", as with the stand-in.

**5. "The same address twice is refused while one is live": where is not said, and everywhere would be wrong.**
For a mail server nothing proves that an address is yours: the owner types it. Case: customer X types the address of customer Y with a host of their own. If it is unique over all customers, Y can not connect their own mailbox, and X learns who uses it.
Cure: unique inside one customer's environment only. For Outlook the account named by Microsoft stays unique everywhere (0150).

**6. The owner's table is not yet whole or exact.**
- Section 1 narrows `connection_add`, `connection_set_status` and `connection_secret_retire`; they are not under "Changed bodies". Nor is `document_emails_gone`, with point 2.
- `mail_stops` shows addresses to any active member. A role from which customers' addresses are kept (READ-SCOPE-1) reads them there: a stop has no document whose right could be asked. Cure: who may send papers in that company AND may see the customers' address field; for others the row stands without the address.
- `mail_settle` asks "who may send that document". A test has none, and a document can be archived or its declaration gone. Cure: then the owner's seat, or nobody can ever settle it.
- The serving process also reads mail's key file, because it seals the password. Say so beside the two key files.

## At most once: yes
- Two workers: one queue row under a lock, numbered attempts, one ticket each. Restart: "unknown", never again. Late answer: "later" counts only while its attempt is being handed over; "sent" is always written. "It did not go": 15 minutes, and the worker gives up at 60 seconds by two clocks before the last dot. Left over: a machine that falls asleep in the instant between that check and the dot, for more than 15 minutes, against a server that still keeps the line open (RFC 5321 asks for at least 5 minutes and names no most). That needs all three at once; accept it and write it down.
- One ticket gives one answer: after its "later" that ticket is spent. Say it.

## The guarded connection: sound
One look-up, every address checked, that one used, the name checked in the certificate, what came before TLS thrown away, no redirect. Add to the list: `100.64.0.0/10`, `0.0.0.0/8`, link-local, `64:ff9b:1::/48`, and where "our own" public addresses come from (a setting of the host). The error a person reads never quotes what the server said.

## Short list, for the lane
- After the last dot wait longer than the 60 seconds: the standard asks a sender for 10 minutes there, and a server that scans a PDF slowly makes needless "unknown" ones. Five minutes, the answer due after six, still leaves 15 for the person.
- Any other 5xx or nonsense BEFORE the last dot (greeting, EHLO, AUTH) is in no row of the table: "later", with its reason shown.
- "Not sent: could not be reached for a day" gives the last reason too (wrong certificate, day's limit).
- Over the day's limit at the handing over: it waits for the next day inside its 24 hours; the limit is not an end.
- The mailbox's revision is compared at the yes only. Compared at the handing over as well, a take-over would stop what waits, against section 1.
- A take-over must set the connection back to draft and empty `enabled_by`: `connection_consume` takes nothing else.
- The password is sealed for a connection before there is one: `connection_add` makes its own ID. `mail_box_put` takes the ID given and refuses one that exists.
- A message that waits can be stopped only by changing or voiding the document; now it can wait 24 hours. "Do not send it" on the list, by who may send it.
- Outlook: the `email` claim is missing for some accounts (Microsoft's page on scopes). Then refuse in words; never take a typed address in its place. No send call begins after 60 seconds. The person is told to look in Sent AND Drafts: Microsoft takes the email before it is moved.

## The other faults
3, 4, 8 and 11: the text promises the cure, whole. 9: left out, and it is question 6. The facts marked wrong or not found are corrected.
