Verdict: REVISE
6ae45acdaa4726be3ea5ca4799169a9321df7152

Read by git only: the design, the lane's record, the changes in OUTSIDE-1 and OUTSIDE-1-WINDOW, and the code and DOOR-1 (2870fe2b82) at the places named below. Nothing was run. The shape is right: a process of its own, a domain apart from the passkeys, pages from the open door only, no price from the browser, a desk behind a socket. Seven things need a cure in the text. None of them touches part A or B.

**May start now, without waiting for the second read: A1 to A8 and B1 to B4.** The rulings below on sections 7 and 9 apply to them. C1 and C2 may follow once must 3 is in the text. C5 to C12 wait for the cured design.

## Musts
1. **Question 5 tells the owner something untrue.** "None of them reaching a table" holds for the guests' login and the pictures' login, not for the desk. The desk is built like the answering half of DOOR-1 and works through the ordinary gateway. That login has SELECT on platform and record tables (0404:968-1036 there). Cure: say it (text below), and add to section 7 what a taken-over desk could read and write, as DOOR-1 does.

2. **Email to an address somebody else typed.** Section 8 sends "the same by email": what they sent, the price, the word. So a stranger could have our mailbox send their own text to any victim. Question 6 says "fixed words", which contradicts it. Cure:
   - The code email holds the code, the site's name and "If you did not ask for this, do nothing". The confirmation goes **only to an address that was proven by a code**, and holds fixed words, the random word and the link to the site. Neither holds a name, a text or a file name that the sender typed.
   - Add a limit for one mailbox **for each day, over all companies of the installation** (5 is enough). 3 an hour is 72 a day, and again for each company.
   - An address that was only typed joins nobody to anything. Staff read "typed, not proven" beside "This email is also on another record".
   - Controls: a confirmation to an unproven address; a typed name in an email; the sixth email of a day through a second company.

3. **The hand-over to the sign-in and back is not tied to the browser that began it.** The code behind the `#` can be sent to somebody else as a link. Then a victim signs in over the attacker's basket, or comes back signed in as the attacker and types their own name, phone and papers there. "The person reads what came along" does not stop the second case. Cure: what was begun moves only **at the return, in the browser that holds the guest's cookie**. The code back is good once, for that cookie alone. Without it: "Begin again", nothing moves, no session starts. Controls: a link opened in another browser, in both directions.
   Also here: every press (keep, ask, send, hand over) checks that it comes from this very host. Two shops under one domain count as the same site for a browser, so `SameSite=Lax` does not part them. `sameOriginPost` does it already.

4. **The limits for a whole company are a switch a stranger can throw.** With ten addresses somebody uses up the 200 requests or the 2,000 questions, and the shop is shut for the day or hour. The same goes for the 200 codes by email. That is not "nobody is shut out". Some things have no limit at all. Cure:
   - Above half of a company's figure the rest is kept for people with a proven sign-in and for addresses that have used little. Staff are told at half, and can raise it.
   - "Counted by the guest and no longer by the address" must go for questions and sending: both count. Else 20 guests of one address have 20 times the limit. The address gets a wider figure instead.
   - An IPv6 network of 48 bits gets a figure too, for one connection often owns 65,536 networks of 64.
   - New rows: new sign-ins and hand-over codes for each address and day; all bytes kept for a company's guests (2,000 guests a day with 64 KB for 30 days is almost 4 GB); size and time of one call.
   - Files keep counting against the outsiders' room **after sending**, until a person of the company takes the request on. Else staff's room is what fills up.

5. **The desk must not take the site's word.** The design says a record comes only from a shown page, but it is the site that reads the address. If the site is taken over, it could ask about any record. Cure: the desk itself asks, for each call: guest key and host; door open; form signed; **each record shown now by the view the form names, through the same reader**; the highest number. And "for whom" (section 7, `given`) is never taken from the site: for a stranger the desk says "nobody", so no customer's price can be asked. Controls: a hidden record; a customer named by the site; a record of another view.

6. **What the sending step may do is a list of what is forbidden.** Such a list grows old with each new kind of step. Cure: the compiler takes a step only if everything in it is on a short list of what is **allowed**: move this record's own stage, check needs, keep agreed words. Everything that would start by itself after it counts: followers, notices, emails, workflows. The database asks the same. **What the passkey signs covers the step too,** with its needs, their "when" and the first stage, so a changed step waits for a new yes. And say what sending is on a type without stages: then saving is sending (section 15 promises such a type).

7. **What is kept of a stranger, and for how long, is not true as promised.** Point 3 for the owner and the privacy page say "days a request is kept", but until piece E nothing is ever erased: name, phone and words stay for good. Question 8 speaks of identity papers only. Cure:
   - Rule: **no real form is opened to strangers before E is built.** Building and testing go on. A site that only shows and keeps a basket may open earlier.
   - The privacy page is filled in from what is really set, never by hand, and says that backups keep a copy until they run out (how long).
   - `outside_people` is emptied like guests after 30 days without a visit, unless a person linked them. The bare rows of guests go after 90 days.
   - Say what is kept of a visitor's internet address. Advised: only in memory, and as a keyed digest in the database for one day. Never in a log.
   - A name, phone, email or file typed at checkout is kept 24 hours if it is not sent, not 30 days, for the next person at that computer would read it. Every page after the first thing kept has "Empty and forget me".

## Rulings on what the lane asks
**Section 7, the live question: yes, a source that is given something.** Not a query of the release: agreed, for the reason given. Conditions:
- The desk speaks as a program of the company, not as the person who opened the door: **agreed**, and OUTSIDE-1-PRICE section 6 is corrected. Its rights are made by the owner's passkey, are never more than the signed questions need and never more than the opener holds. Nobody can give them by hand, and closing the door ends them.
- **"Try it": needed.** No part of a page takes something that is not saved. It must take **any** source with `given`, by the catalogue, and know neither booking nor price. The test registers a made-up third question and draws it without a change to the block. A company's own query from its sandbox code, with declared inputs, must fit as such a source later. Without that, a company can use the block only for our two questions.
- **"Ask outside": needed.** A form for people without a right may not be a widened staff form. It is general if must 6 is met for types with and without stages, and with and without lines.
- The highest number that may be asked, 1 at first: **yes**. The two honest sentences to the owner: yes. The limit for one thing over all guests follows must 4.

**Section 9, one reader, the step judges alone: yes.** Conditions:
- The reader and the step call **the same function for each kind**, the step under its lock. The random test stays as a second net.
- **`linkedHas`: yes, as one new fact.** The link is optional: without it the fact asks about the record itself ("an accepted paper names this request"), else a new customer's paper needs yet another fact. Always the same company, not archived, and read under the step's lock.
- **`billsPaid` widened: yes. `wordsAgreed`: yes.** It keeps who agreed as "somebody outside", never as a person of the company.
- **A "when" on every requirement: yes.** But a need that appears tells a stranger something about the field it reads. On a form the compiler refuses a "when" over a cost, and the owner's terms name every field it reads that is not shown outside.
- From 4 to 12 things on a step: yes.

**Section 3, the enciphered addresses: yes, the construction is sound.** Conditions:
- Two keys, both derived from the one file. The purpose stands in the digest (record, next page, picture), and each part has its length before it. Compared in constant time. A wrong address and a hidden record get the same page.
- **"Also `after` goes this way" does not work once a list is ordered by a field** (C3). The address holds the record alone, and the reader looks up its place now. If it is gone: "This list has changed", from the beginning.
- A key that was **stolen** is replaced without the 90 days. A key that is changed on schedule keeps them.
- "Never in a backup" means not in the database's. Keep one sealed copy elsewhere, or a lost server kills every address people have saved.

**Section 8, seen from the outside pages.** DOOR-1's writer today holds a record in its first stage before and after the write (`program_act_write`), so the send step is a real widening. I agree that C8 waits. The key of a press must belong to the guest, so that nobody reads another's first answer with it. The random word opens nothing, anywhere.

**Section 2:** yes to a process and a domain of its own, and to a second process for customers. **Section 4:** yes. **Section 10:** yes to `outside_people` as a table apart. A control must show that such a passkey opens no customer link, for both live on one address. **Section 11:** yes. **Section 12:** yes to G1 and G2, both before the pages they protect. **Section 13:** yes to all four standards, the privacy page as in must 7.

**"Yes: no" in table C** (C1, C9, C10, C11, G2): agreed that they need no question of their own. But every new function, table and what is taken away stands on the owner's list when the piece lands, also for a login that exists.

## Shoulds
1. Pages with a form need `referrer-policy: same-origin`. With "no referrer" a browser sends `Origin: null` with an ordinary form, and `sameOriginPost` refuses it. The staff pages met this already (`staff-erp-transport.ts:234`).
2. After a backup the guest is ended, so "whoever sent one may press again" is not so: they begin again. Say it, and tell the office that people may hold a word nobody can find.
3. The piece that erases (E) needs a decision that names a **timed** erasing. ADR-0010 wants a person's yes and a preview for each one.
4. "This is a customer we have" goes by the company's own links between types, not by a type called customer. Prove it on made-up types.

## For the owner: these stay theirs
5. *"May three more database logins be built, closed? One keeps baskets and one only cleans up pictures: neither reaches a table. The third answers questions and saves requests. It is not on the internet, it can read what its company's prices and bookings rest on, and it can write only a new request."* Advice: yes.
6. *"May two emails go out without a person's press: a code to an address somebody just typed, and 'we received your request' to an address that was proven by such a code? Both have fixed words, nothing the sender wrote, and at most five a day to one mailbox."* Advice: yes. The yes of 29 December was for customers and staff. This one is about strangers, so it is asked.
7. *"Until email works, may somebody without a passkey send a request with name and phone, marked 'Not proven'?"* Advice: yes, without files and with a smaller daily number.
8. *"May what strangers send really be erased after a time you set? Until that is built, no real form is opened to them."* Advice: yes, 180 days for requests nobody answered, 30 for a photo of an identity paper.

Opening a real site stays a yes of its own.
