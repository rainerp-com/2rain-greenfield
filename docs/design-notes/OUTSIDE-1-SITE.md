# OUTSIDE-1, slice 6 · The public site, guests, requests, checkout and "Make the order"

Status: DESIGN, 29 December 2026, corrected the same day after two independent reads (`docs/execution/packets/OUTSIDE-1-SITE.md` says what stands where). Nothing here is built and nothing was run. Tier: **Critical** (strangers, money, company separation). Read on `packet/BATCH-289` 0966c3a1b7; MAIL-1 at ef287d805e, MAIL-2 at
a4a29c2b14 and DOOR-1 at 2870fe2b82, its slice 4 at dc2388958f, by git only, for they are not merged. `cm` = `packages/canonical-model/src`, `pp` = `packages/postgres-provider/src`, `cu` = `packages/customization/src`, `web` = `apps/web/src`, `api` = `apps/api/src`;
four digits and a line = `db/migrations`. A sentence with a file and a line was **read**. *Inferred* is what I conclude from it. *Not tried* is what nobody has run. Numbers of limits, sizes and days are proposals.

## For the owner

1. A visitor looks at what you chose, picks dates, asks whether something is free and what it comes to, and fills a basket without signing up; it is still there when they come back in the same browser.
2. At checkout they give a name, make a sign-in and see exactly what your company asks of them in this case; what they send is a request in a list of your own, and a person of yours presses "Make the order" after reading every difference in price and dates.
3. You set all of it with blocks: what is shown, what is asked and when, how long things are kept, what the button makes, your terms and your privacy page.
4. The first pieces serve your own staff and need no yes, and all the rest is built and tested behind the closed door, for opening a real site stays a yes of its own.
5. *"May three more database logins be built, closed? One keeps baskets and one only cleans up pictures: neither reaches a table. The third answers questions and saves requests. It is not on the internet, it can read what its company's prices and bookings rest on, and it can write only a new request."* Advice: yes.
6. *"May two emails go out without a person's press: a code to an address somebody just typed, and 'we received your request' to an address that was proven by such a code? Both have fixed words, nothing the sender wrote, and at most five a day to one mailbox."* Advice: yes. The yes of 29 December was for customers and staff. This one is about strangers, so it is asked.
7. *"Until email works, may somebody without a passkey send a request with name and phone, marked 'Not proven'?"* Advice: yes, without files and with a smaller daily number.
8. *"May what you choose really be erased after a time, by itself, by a rule that you sign once with your passkey? It cannot be brought back, and the history then says 'erased' where the words stood. Bills, stock, tax and signed papers never go. If somebody else in your company can approve, that person confirms the rule too. Every record stands in a list for seven days first, and anybody you allow can stop it there. Backups keep a copy until they run out. A photo of an identity paper goes too when a bill was issued, if you ticked it as no proof for the books."* Advice: yes, with 180 days for requests nobody answered and 30 for a photo of an identity paper. How long you must keep something by law you ask your own adviser. No real form is opened to strangers before that is built.

Opening a real site stays a yes of its own.

## 1. What exists and what is missing

| Needed | Today (read) | Missing |
|---|---|---|
| Read records as a stranger | `outside_records`, `outside_record`, `outside_picture` for `north_star_visitor` (0409:177-184, 0411:218); door, holder, plan and restore number asked at each read (0408:153-168) | **The pages themselves:** no function gives a visitor an address, a title, words, or the parts of a page. Which company an address belongs to stands nowhere |
| Look further than 24 | `outside_records` takes `after` (0409:177); the order is the record's ID (0412:397) | The page says only "There are more. Ask us." (`web/outside-page.ts:234`). No order by a shown field, no narrowing |
| The component | `outsideDocument` (`web/outside-page.ts:301`) | It always wants the band for staff, brings the script of the staff pages (`:13`) and says `lang="en"` (`:351`) |
| Is it free | The query `booking.availability` for a signed-in reader (`pp/booking-availability.ts`, 0352) | A door for every block; an answer of only yes or no |
| What does it come to | "Price of the time" of a **saved** record (`cm/time-price-source.ts`, `pp/price-of-time.ts`) | Time that is not saved, goods, and both together |
| What a step needs | `guardMove`: texts, numbers, files, signature, lines, credit, bills paid, "when, then" (`cu/guard-move.ts:135-205`) | `when` only between fields, so no "photo of the insurance only when ..."; at most 4 looked-at things on a step (`cm/move-condition.ts:107`); nobody can read beforehand what is still missing |
| Header and lines at once | `documentGenerations` `create`: header and **one** list of lines, all or nothing, once for each source under a lock (`pp/docgen-capability-executor.ts:1177`, `:1283`) | Choices and addresses are not copied (`cm/document-generation.ts:324-329`), a date with a time only where the target has no lines (`:310`), no files, no second list of lines, no comparing with what was said before |
| Who saves what a stranger sent | Nobody. An app of a company may make a draft by one database function (DOOR-1, `DOOR-2-SLICE-2.md`) | A function of the site's own that makes a whole request, and a guard of its own (section 8) |
| A contact who signs in | An account stands for one contact **record** (0116:15-23), made when staff send something | A person who has no record yet |
| Email | One mailbox for each company, one yes for each email, always with a paper (MAIL-1) | A message without a paper is its slice 3, not built |

## 2. The public process

**One recommended way: a process of its own, `staff site`, on an address of its own, with two logins and nothing else.**

- **Logins.** `north_star_visitor` reads, `north_star_guest` (new, section 6) keeps what a guest began. At the start it checks that each is itself, in no group and without special power, as the contact process does (`api/staff-main.ts:680-694`). It joins
  `SERVICE_DATABASE_SETTINGS` and the list of those that face the internet (`api/staff-services.ts`), so the supervisor keeps it from privileged logins. Customers' pages (slice 7) get a second process with `north_star_customer`, not a third login here.
- **It saves no record.** A request is made by the desk (section 7), a process that is not on the internet, by one function that only makes, `outside_record_make`, under a guard of its own, `site_desk_never_writes` (section 8).
- **Its address.** One host for each company's site, on a registrable domain that is neither the staff's nor the contacts': a passkey belongs to a domain **and all hosts below it**, so a shop below that domain could ask for one. The start refuses such a
  setting. Several companies never share a host, for they would share cookies.
- **How it finds the site.** New table `outside_sites`: host, tenant, environment, company, language. An installer's command writes it. `outside_site(host, restore number)` gives the company's name, language, look, the first page and one of `open`, `shortly`,
  `none`; `outside_page(host, address)` gives title and parts of a page, from the plan (`outside_out`), never from the design. An unknown host gets an empty answer. The restore number is asked here, for the three functions of today are not given one.
- **What it may never load or call:** the staff application, its gateways, the runtime or reading logins, a key file but its own, company code, any address outside. A test walks its imports and compares them with a closed list. A page loads nothing from
  elsewhere: `default-src 'none'`, and `'self'` for styles, fonts, pictures, script and forms; no frame, `nosniff` (as `secureResponse`, `api/staff-protocol.ts:173`). A page without a form has `referrer-policy: no-referrer`; **a page with one has `same-origin`**, for otherwise a browser sends `Origin: null` with an ordinary form (as `api/staff-erp-transport.ts:234`). Every page works **without script**, a passkey alone needs one; one small script may make the rest quicker.
- **Every press** (keep, ask, send, hand over, empty) is checked to come from this very host, by `sameOriginPost` (`api/staff-protocol.ts:157`): two shops under one domain are one site for a browser, so `SameSite=Lax` does not part them.

| Away | A visitor meets | Nobody loses |
|---|---|---|
| The staff worker | All as before. After a new design "Back shortly" until it was checked (`outside_dark`, 0408:153). New pictures wait | The basket |
| The staff application | All as before: pages come from the database | |
| The desk (section 7) | Pages and basket go on. Each question says "Ask us". Sending says "Not sent. Your basket is kept" | The same press later sends once |
| The database | One fixed page from memory, status 503 with `Retry-After`: "Back shortly". Nothing old is shown, for it may have been taken off | What was kept before |
| The scanner | No place for files is offered; a step that needs one says "Ask us" | |

**The same component.** `web/outside-page.ts` is cut in two: `outside-parts.ts` draws a page from words alone (kinds of parts, look, language), without preview, script or reader; the preview puts its band around it. Both are held to one set of made-up answers.
**The difference.** The preview reads with staff's rights and prints the ID of a choice this release does not know (`web/field-value-format.ts:359`). The visitor's reader leaves such a value out in the database (0409:127, 0412:359). So the site turns the answers of
`outside_records` into words by its own small function, never by the staff's `displayFieldValue`; what it has no word for is left out with its label. The preview then says "Not shown outside: this choice is not known". A control plants an unknown choice, stage and unit.

**Looking further.** The view says by which shown field it is ordered and by which shown choice or yes-or-no people may narrow it, and gives a search in its shown texts. The page gets "More", a link. The reader changes for it: a migration.

## 3. Addresses, the key, and a backup that is put back

- **An address** holds the record enciphered. From the one key file come **two derived keys** (HKDF, two labels): one marks, one enciphers. The mark is HMAC-SHA-256 over **the purpose** (`record`, `next page`, `picture`), host, view and record, for a picture also door and field,
  **each part with its length before it**, cut to 16 bytes. What follows is enciphered by AES-256 in counter mode with that mark as its start. Reading back makes the mark again and compares it **in constant time** (`timingSafeEqual`). So the same record keeps the same address, and a changed one, or one of another
  purpose, view or host, is nothing. Before it stands the number of the key. Everything needed is in Node's own `crypto`. *Not tried.* **A wrong address and a hidden record get the same page.**
- **"More"** has an address of the purpose `next page` that holds the last record alone, never a value the list is ordered by. The reader looks up the place of that record now. Is it not shown any more: "This list has changed", from the beginning.
- **An address opens nothing.** Each read asks again whether the record is shown. The key only keeps the ID to ourselves (that of an imported record is a digest of its row, `OUTSIDE-1-WINDOW.md`, section 3). A lost key is changed; it lets nobody in.
- **The key** is a file on the server of the site, 32 random bytes, never in the database or in a backup of it. **One sealed copy is kept elsewhere,** or a lost server ends every address people have saved; the installation guide says where. **Changed on schedule:** the new one writes, the old one still reads for 90 days and
  leads to the new address; then old addresses are "not here". **Stolen:** the old one stops at once, without the 90 days.

| After a backup is put back, with a new restore number | |
|---|---|
| The site | Closed until an owner opens it again: the door carries the old number (0408:158) |
| Addresses | Good again once it is open: the key is not in the backup |
| Guests, baskets, codes, sign-ins | Ended. Each row carries the number, and each question asks it. The visitor starts empty and reads "We had to start again" |
| Requests sent after the backup | Gone, with every other record of that time. The guest ended too, so whoever sent one begins again. The guide for restoring says to the office: people may hold a word that nobody can find |
| Numbers | A number can be given a second time. So the sender is never told the record's number but **a random word of 8 letters**, kept with the request |
| Emails | What was already handed over is never sent again by itself (MAIL-1, section 2) |

With the old number nothing above ends. So the site's process also gets the number from its own settings and does not start when the database says another (as `contact_realm_matches`, 0116:482).

## 4. Pictures

- `/p/<key number>.<door, view, record and name of the field, enciphered as in section 3>`; no file name, no company. The name is the one the reader gives out (`outside_picture_marks`, 0411:163), not the field's ID. Always a JPEG we made, at most 512 KB (0411:19).
- **For everyone:** `private, max-age=300` with a digest of the copy as its mark: the browser keeps it for five minutes, then asks, and gets "unchanged" only after door, record and field were asked again. Never a shared store between us and them, for it would go on
  showing what was taken off. **For customers: `no-store`,** always: the session is not in the address, so the next person at the same computer would see it. `OUTSIDE-1-WINDOW.md`, section 9, is corrected. Pages themselves are `no-store` for both.
- One size (800 points) is enough on a phone. *Inferred:* a page of 24 cards can weigh over 2 MB, so only the first two load at once and the rest while scrolling; a second size is made only if section 14 cannot be met.

## 5. Limits

Counted at the site before the database is asked, by address (an IPv6 network of 64 bits is one, as `sourceOf` in DOOR-1), and in the database for guest, company and all. The address comes from the connection, or from the one server in front that is named in the
settings (`clientAddress`, `api/staff-protocol.ts:135`), never from a header a visitor can write.

| First figures, to be measured in the piece | One guest | One address | An IPv6 network of 48 bits | One company | In all |
|---|---|---|---|---|---|
| Pages | 60 a minute | 120 a minute without a guest | 600 a minute | none | 4 at once, 50 waiting 1 second |
| Pictures | 300 a minute | 600 a minute | 3,000 a minute | none | 2 at once |
| Questions (section 7) | 30 in 10 minutes | 400 an hour | 1,200 an hour | 2,000 an hour | 3 at once |
| New guests | | 20 an hour | 60 an hour | 2,000 a day | |
| Sent requests | 5 a day; "Not proven" 2 | 40 a day | 80 a day | 200 a day, never empty; "Not proven" 50 of them; the company sets both | |
| New sign-ins, and codes of the hand-over (section 6) | 5 a day | 30 a day | 90 a day | 1,000 a day | |
| Codes by email | 3 an hour and **5 a day for one mailbox, over all companies of the installation**, the confirmation counted with them | 10 an hour | 30 an hour | 200 a day, apart from the company's papers | |
| Files | 5, together 25 MB | 50 MB a day | 150 MB a day | 500 MB kept, apart from staff's room | |
| Everything else kept for guests | 50 lines, 64 KB | 2 MB a day | 6 MB a day | 256 MB kept; when it is full, the oldest baskets without a sign-in go first | |
| One call | 64 KB, arrived within 10 seconds; a file of 10 MB within 60 seconds, 2 at once | | | | an answer within 2 seconds |

- **Nobody can use up a company's figure for all.** Above half of it, in each row that has one, every address and every network of 48 bits has **a tenth of its own figure, with or without a sign-in**, for a program can make itself a passkey. Only somebody whom a person of the company linked to a customer is free of that. Staff are told at half, and when it is far more than usual, on every page, with "Raise it" and "Close the form" beside it.
- **How sending is counted:** by requests, for guest, address, network and company, under a lock in the database and in the transaction that saves. What is refused or sent again is not counted.
- **Files count against the outsiders' room also after sending,** until a person of the company takes the request on; then they count as the company's.
- **Over it:** status 429 with `Retry-After` and one sentence, "Too many at once. Try again in a minute." For sending it adds how to reach the company. Nobody is shut out for good, and no puzzle of an outside service is used.
- **Behind a shared address** (an office, a phone network): for pages and pictures whoever has a guest key is counted by it and no longer by the address. **Questions, keeping and sending count for both,** or twenty guests of one address would have twenty times the limit; so there the address has the wider figure. A guest is made by a press on our own page, so reading robots have none. Twenty new guests an hour are the narrow place; over it
  looking goes on, and keeping waits.
- **A scraper** can copy what is public, page by page, and we say so in the owner's terms. It gets no IDs, no number of records and no unlisted record. **A flood** that fills the line itself belongs to the server in front; the installation guide says so.
- **Staff stay fast** because outside work has connections of its own (6 to read, 4 for guests, 4 for the desk), ends after 2 seconds, takes no lock staff wait for, and is ended by the server's own job when it stands open (0409:237). **Proof:** 10,000 calls in a
  minute while a staff page is timed; it may be at most a tenth slower.

## 6. Guests

- **Begins** with the first thing somebody **keeps**: a line, dates, an answer in a form. Looking makes none; asking whether something is free keeps the dates, so it makes one. (A talk with the assistant will be one more, slice 9.)
- **What it is:** a random key of 256 bits in a cookie (`__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, 30 days) and one row in `outside_guests` with only its digest, company, restore number and last visit. What was begun stands in `outside_begun`: which form, its
  answers, its lines, a revision; at most 50 lines and 64 KB. No price is taken from the browser, ever.
- **`north_star_guest`**, a new login without a table: `guest_begin`, `guest_keep`, `guest_kept`, `guest_empty`, later `guest_file`, `guest_hand_over` and `guest_return`. Each takes host and key and finds company and guest itself. The visitor's login stays one that never writes.
- **Never a principal.** A guest is in no list of people, roles or memberships, and no function that takes a person takes a guest. A trail row never names one: a request is written by the site (section 8) and names its random word. *Control:* a guest's ID handed to
  every function that takes a principal gives nothing.
- **A guest sees what everyone sees,** also after typing an email the company knows.
- **Over to the sign-in and back, in one browser.** `guest_hand_over` makes a code of 256 bits, good for five minutes, for this guest, this form and the one address it goes to; only its digest is kept. It travels behind the `#`, which no server log sees, as invitations do today. **It moves nothing and tells nothing
  of the basket;** it only says to which site the way leads back. After the sign-in the contacts' address gives a second code, tied to the first, and `guest_return` takes it together with **the guest's cookie**: only when both belong to the guest who began does the session start, and in that same commit what was begun
  moves to the signed-in person and the guest ends. Good once. Without that cookie, late, twice or elsewhere: "Begin again", **nothing moves, no session starts**, and the basket stays where it was. Somebody who comes back without a basket, only to see what they sent, is made a guest by the hand-over itself, within the limits. So a link that somebody sends on leads nobody into another person's basket, in neither direction. The person reads what came along before anything is sent.
- **How long things are kept,** each row emptied by the worker:

| What | Until |
|---|---|
| Answers, lines and digest of a guest | 30 days after the last visit; the bare row, only dates, goes after 90 days |
| A name, phone, email or file typed at checkout and not sent | **24 hours**, for the next person at that computer would read it |
| Somebody who signed in at checkout (`outside_people`, section 10) | 30 days after the last visit, like a guest, unless a person of the company linked them to a customer |
| A visitor's internet address | Only in memory, and as a keyed digest in the database for one day, for the limits. **Never in a log** |

- **"Empty and forget me"** stands on every page after the first thing kept: it does all of this at once for this browser. None of it is a record of the company, so it needs no new decision on erasing.

## 7. The two questions with a live answer

**The open point, decided: `engine-sources.ts` is widened by a source that is *given* something.** `OUTSIDE-1.md` asked whether a query of the release would do. It would not: each page that asks `booking.availability` today finds it by the name of its binding and
knows its arguments, which is a private wire, and a price as a second query would need a new permission for each type. The catalogue has gone this way four times already: `asks`, `chooses`, `answersText`, `ofOneRecord` (`cm/engine-sources.ts:363-396`).

- **`given`** says what is asked once (for whom, from, until) and for each line (which record, how many), **in the shape a button's questions have**, `StepAsk` and `StepAskLines` (`cm/step-catalog.ts:313-342`), moved to a file both read. So one form draws both.
  Such a source is offered for no list, report or file. "Is it free" calls the query that exists; "What does it come to" is slices 4c to 4e of `OUTSIDE-1-PRICE.md`. Staff use both first, by the block "Try it".
- **"Try it" takes any source with `given`,** by the catalogue, and knows neither booking nor price. *Its test registers a made-up third question and draws it without a change to the block.* A company's own query from its sandbox code, with declared inputs, must fit as such a source later; the shape of `given` is chosen so.
- **Doors stand in two catalogues:** in `engine-sources` as a list (whose pages are open, since when, by whom, what is left out) and in `engine-facts` as something that happened (opened, closed, closed by itself), so a company's own rule can tell somebody. A fact names a
  record type that owns it (`cm/engine-facts.ts:36`): the company's own record. *Not verified:* a door that closes in a trigger is no act of a person; the piece checks whether the fact may then be told.
- **Who asks for strangers: the desk,** a process that is not on the internet, reached only over a local socket, built like the answering half of DOOR-1 (one pass for one call, 30 seconds, asked again at every step). It has a login of its own, `north_star_site_desk`,
  and **the site is a program of the company there, not a person**: our own process never speaks in an owner's name (`OUTSIDE-1-PRICE.md`, section 6, says the same now).
- **Its rights** are made by the owner's passkey over the door and by nothing else: only the reads that the signed questions and forms rest on, and never one the opener does not hold. Nobody can give it any by hand, no role page offers it, and closing the door ends them. The door still closes when its opener loses one of them.
- **It is no app.** Its account has no key, and no front of DOOR-1 takes one for it; it does not stand among the apps with "New key"; it cannot `do` and cannot `ask`.
- **The desk does not take the site's word.** For each call it asks itself: guest key and host; the door open; the form as signed; **each record named shown now by the view that the form names, through the same reader**; the highest number that may be asked. **"For whom" is never taken from the site: for a stranger the desk says "nobody",** so no customer's price can be asked.
- **What a taken-over desk could do** (said to the owner, as DOOR-1 does): while a call of a guest is running, read of that one company the record types and price lists its questions rest on, also their fields that no view shows, and the running design; save requests of the signed form with wrong words, a wrong price said or a need left out, up to the limits. It could change
  nothing that is there, make no other record, and reach no other company, no ledger and nobody's rights. Its reads are held to its live call at each table, as `program_scope` does it for apps (0404 at dc2388958f, its section 7).
- **What leaves:** yes, no or "Ask us"; an amount with its currency, the days counted, "before tax" and the moment. Never how many are free (unless the company says so), who has it, the name of a list or rule, or why not. Every refusal is "Ask us".
- **The size of a fleet.** "Are 1, 2, 4, 8 free?" tells it in a few steps, so slowing down alone hides nothing. What hides it is **a highest number that may be asked,** which the company sets for each view (1 at first); above it "Ask us", for a small and a large fleet
  alike. Beside it: three different numbers for one thing and overlapping days in a day for one guest, and the limits of section 5 for one thing over all guests. An honest limit: up to that number the size can be learned, and by asking day by day also how busy
  one shown thing is. The owner reads both sentences before signing.
- **The price shown and the price billed stay one calculation:** the amount comes from `billingPlannedPrice` and the ranking of `findStartingPrice`, the code that bills and saves. The desk writes amount and moment into what was begun; the browser only shows it. A page
  adds nothing up itself. Several currencies or one line without a price: no total, only which lines have none.
- **Tax:** each amount says "before tax", and the page "Tax is worked out on the order." A company adds its own sentence. No amount with tax is shown until the tax rules can answer the same question.

## 8. Requests

- **What it is:** a record type of the company's own, with fields, lines and stages like any other. Nothing in it is ours. We ship a ready-made one as saved design, and a company opens, changes or takes it off.
- **The block "Ask outside"** (`declareOutsideForm`, new, for no block today says what a person who is no member may fill in): the record type; which of its fields and which one list of lines, in order, with the company's words; **from which shown views a line may be chosen;** which
  step of the type says **what is asked**, or, where the company wants no step, what is ticked on the form itself; how many days it is kept; what stands on the page after sending. Beside it three kinds of part for a page (`cm/page-parts.ts`): `form`, `dates`, `basket`. **The basket is the lines of a form that was not sent yet,** so no engine knows a shop: a form without
  lines asks for a visit. It works on types with and without stages, with and without lines.
- **The site does no step.** What a guest began stands in `outside_begun` until it is sent, so **a request is a record only once it is sent, and its first stage is already the received one;** a type without stages is received by being saved. A step that the form names, such as "Take it on", is named only as the list of what is asked. A person of the company does it later, and it is judged again then.
- **What sends it.** The desk, in one transaction: ask what section 7 says it asks, and the limits; work the values out through **the ordinary gateway**, so numbers, rules and starting values are as for a person; make the request by the one function below; then judge `whatIsNeeded(type, step, record)` (section 9) on the new record with its lines and files. Is something missing that the sender can bring,
  all of it is undone and the page says what. What only the company can answer (a paper accepted, somebody checked, a credit limit) stops no sending: it stays open for the step a person does, and the sender reads only "The company looks at this." **That is said whenever the step has such a need, met or not,** else a stranger would learn that a limit is passed or something is booked. **"Can the sender bring this?" is one property of each kind,** beside its function, read by the compiler (may it stand on a form) and by the desk (is the sending undone); a kind that does not say counts as the company's, and a test asks every kind.
- **A function and a guard of its own.** `outside_record_make`, for the login `north_star_site_desk` alone, shares the small helpers of 0404 and asks again itself: door open and form as signed, restore number, guest, limits, first stage, and under its lock that each named record is still shown. **It only makes, never changes: header, all lines, files, history and the mark in one act, and never a line later.**
  Table, columns and company come from the release and the door, never from the caller. The desk's login has no right to write a table, and `site_desk_never_writes` refuses it at **every** table outside that act (the net of `program_guard_tables`, laid once more for this login). At the commit an act that is not whole leaves nothing. `program_act_write` and the other functions of an app are not touched. The guard of the trail and the history (`program_row_allowed`, 0404) knows only `north_star_program` and gets one branch for the desk: only as the site, only of its own company, "done" only of the act just written; it stands in the record of the piece and in the owner's list.
- **What the passkey signs** is the form whole: the type, fields, lines, views, words and days; **the step it names with its needs and their "when"; the first stage.** A changed step waits for a new yes: until then the form is closed, not the site.
- **A stranger never fills in what a person has to answer.** The compiler refuses a form with a field that a gate looks at, by `gateIds` as DOOR-2 cures it (S1-1): moves, buttons, approvals, and a save rule of another type through a link. **One exception:** what the step that the form names asks for, and only where it is something the sender can say or bring: a text, number, date or choice filled in, a file,
  a line, words agreed to. A gate that wants a *certain* answer (this yes-or-no is Yes, this choice is Accepted) is never on a form, also not from that step. What another step, an approval or another type's rule looks at as well stays closed even then. A change of the design that makes a field such a gate closes the form until a new passkey. The compiler also refuses a field for an amount.
  *Its test:* made-up types, one field for each kind of gate. *Its control:* one gate is not looked at.
- **What starts by itself after a record is made** (followers, notices, emails, workflows) **starts for a request only if its approver said "also from people outside".** One shared question asks it, by the mark of the record; a kind that does not ask it does not start. The approver reads there what the thing does by itself. It holds for whatever starts later by that record too (a date on it, a condition), not only for its making.
- **Sent once:** the key of the act is made in the database from the row that was begun, not taken from the page alone, for all guests are one program and none may read another's first answer. The same press, also from two windows or after a lost answer, reads the first answer; other content under it is refused.
- **Who wrote it,** in the history: "Sent from outside, on the site of the company", with the random word and "who it is was not checked" or "signed in". Kind `SERVICE`. Never a colleague, never "Automatic", never the name of an app, and never the name the stranger typed as if it were known. The history keeps by which signed form it came, so it can be found who allowed it; that owner is not named as the one who did it.
  On its page: "Sent by somebody outside. Nobody has checked it." That goes when a colleague changes it or takes it on.
- **The price said** is written by the desk into a field named "Said on the site", with the moment. No approval by amount may go by it: the compiler refuses that.
- **One request is one row** in the list "What came from outside" (an engine source over the marks: when, which form, the word, proven or not, how many lines), never one for each line and never in "What apps did". The list is cut by days in the database (as S3-1 of DOOR-2). **Put away** is an act on it, also over ticked rows: the request whole, with its lines, by a person, as long as nobody worked on it and nothing was made from it.
- **What an outsider's words can never do.** They are text: escaped everywhere, never a link, a heading, a formula in a file (`packages/runtime/src/report-csv-cell.ts`) or an instruction. The assistant of staff gets them as "told by somebody outside" and may propose nothing from them by itself.
  A choice or a record comes only from what a page shows, by its enciphered address, and the desk asks that again.
- **The office is told** by what exists: the list of the type, and a view with `tells`, which counts on every page for who may see it (`cm/notice-source.ts`). By email to colleagues: when MAIL-1 has its slice for it.
- **The sender** sees at once, on the page, "We received it", their random word, what they sent, the price said then and "This is not a booking yet." **The random word opens nothing, anywhere;** the answer never holds the record's ID or revision.
- **The two emails** (once a message without a paper exists, MAIL-1, slice 3, and the owner said yes). *The code:* the code, the site's name and "If you did not ask for this, do nothing". *The confirmation:* only to an address that was **proven by a code**, with fixed words, the random word and the link to the site. Neither holds a name, a text or a file name that the sender typed.
- **Nobody answers:** the list shows the oldest first, and an ordinary rule on days reminds. After the days the company set, the words and files go and the row stays, but for what a bill, a booking in the books or a signature rests on. That is erasing in a record, which needs a new decision (question 8, `OUTSIDE-1-ERASING.md`). Until it is built a request can only be closed or archived, and therefore **no real form is opened to strangers before piece E.** Building and testing go on; a site that only shows and keeps a basket may open earlier.

## 9. Checkout without fixed steps

**One reader, `whatIsNeeded(type, step, record)`,** gives for a step each thing it asks: its kind, the field or place, whether it is met, and the sentence. It reads both places where a design keeps this today: conditions of the move (`cm/record-fact.ts`) and the rules `guardMove` writes for files, signature and
"when, then" (`cu/guard-move.ts:676-731`). Three readers use it: the page of a record for staff ("What this step still needs", a source of one record), the checkout, and "Waiting for you" (slice 7). **The step itself is judged as today, under its lock,** and reader and step call **the same function for each kind;** the reader only shows. A test on random designs
stays as a second net. Checkout draws text, number, choice, date, file, line and "I agree" from the kind alone.

- **A stranger reads only what we need of them.** Kinds a form may show: something filled in, a file, a line, words agreed to; with slices 7 and 8 a signature and a payment. Any other (a credit limit, something booked, a paper accepted) is the company's to answer: "The company looks at this", never which it is or why.
- **Every requirement gets a "when"** (today only `whenThen` has one): the choices, links, stages and yes-or-no of `cu/when-then.ts`, and new there: an amount or a day over or under a value; the same of any line and of the record a line names; "has no" of a valid paper. So "photo of the insurance when a machine is over 50,000 and the
  customer has no valid one" is two ticks. The number of things on a step goes from 4 to 12.
- **A need that appears tells a stranger something about the field its "when" reads.** So on a form the compiler refuses a "when" over a cost, and the owner's terms name every field a "when" reads that is not shown outside.

| Missing fact | How every step can ask it | Outside service? |
|---|---|---|
| Met on a linked record | **New fact `linkedHas`:** the record behind a link is named by **at least one** record of a chosen type in one of these stages. (`linkedHereIn` asks that **every** one is, and only of what links to the record itself, `cm/record-fact.ts:1010`.) **The link is optional:** without one the fact asks about the record itself, "an accepted paper names this request". Always the same company, not archived, and read under the step's lock | no, **first** |
| Still valid until a day | The same fact with a date of that record not before a date of this one, such as the last day of the hire; an empty date is no | no, **first** |
| Looked at and accepted by a person | The same fact: the stage "Accepted" of the company's own type for papers, reached by a step that a role may make. For the record's own link `linkedIn` does it today | no, **first** |
| Identity checked | The same fact over a type for it: by whom, when, until when. A person who looked at the paper writes it; later a service writes the same record. We keep the answer, not the paper | by hand no; by a service a yes and a price |
| An amount or part paid | `billsPaid` knows a share and held money (`cm/bills-paid.ts:15-26`). **Widened:** a fixed amount, or an amount field of the record, also before there is a bill | by hand no; by card slice 8 |
| A card kept | The same fact over a type that the payment service writes | slice 8 |
| Words agreed to | **New kind `wordsAgreed`** (section 13). Who agreed is kept as "somebody outside", never as a person of the company | no |

So one new fact, one widened and one new kind answer six wishes, on every type and for staff. For a new customer the link is empty: then checkout asks for the file on the request, a person of the company accepts it, and the step finds it there by the fact without a link.

**Files from a stranger** (only at checkout, after a name):
- JPEG, PNG or PDF, known by what is in them and not by their name (`validateDocumentContent`, `pp/document-content.ts:56`); 10 MB each, 5 for a request; none for "Not proven". No scanner, no place for files. They wait beside what was begun, in room of their own, and become files of the record in the commit that sends it.
  What is not sent goes after 24 hours.
- **Who opens them:** whoever may open files of that type; staff see our small copy and download the rest, marked "Sent by somebody outside". The sender sees the name only, never the file again: a stolen cookie opens no paper.
- **When they go:** the days on the files field, by the erasing of question 8. A photo of an identity paper is ticked "not a proof for the books", and "Make the order" keeps the tick; without it the file stays for good once a bill was issued. How that goes: `OUTSIDE-1-ERASING.md`.

## 10. Sign-up at checkout

- **What reuses what exists:** the contacts' address and its passkeys (`api/contact-identity.ts`), the restore number, `outside_accesses` and `outside_sessions` (0412:24-60). **What cannot:** `contact_accounts` needs a contact record (0116:15-23), and a stranger has none.
- **So a new table `outside_people`:** a person known by a passkey, or by an email that was proven, of one company, with no link to any record. They see the site, what they began and what they sent, nothing else, until 30 days after their last visit or a new restore number. It is no contact account and **opens no customer's page and no customer link,** though both passkeys live on one address; a control shows it.
- **Passkey:** made on the contacts' address, never on the site, which only leads there and back with the two codes of section 6, and only in the browser that began. **Code by email:** 8 digits, 10 minutes, five tries, good only in the browser that asked, kept as a keyed digest. It may send a request and look; paying, approving and signing always want a passkey.
- **What waits:** the code and the confirmation wait for MAIL-1 on main, its slice 3 and question 6. **Without them:** the passkey, or name and phone marked "Not proven" (question 7).
- **Nobody learns whether an email is known:** the page always says "If this address can get mail, a code is on its way", in the same time, for a known, unknown and stopped address, and staff alone read "This email is also on another record" on the request, and beside it "typed, not proven" where no code proved it. **An address that was only typed joins nobody to anything.**
- **Who they are, a person decides.** On the request stands an act of the step catalogue, "This is a customer we have" or "A new customer": it shows both side by side, links the request, and makes customer and contact by ordinary create. Which type is "a customer" is told by the company's own link from the request, never by a name in our code; it is proved on made-up types. Letting them see that customer's records is a second yes with a passkey (`customerAccess`,
  `cm/step-catalog.ts:1890`, widened) and belongs to slice 7. It moves the passkey to a contact account; the same email is never enough.

## 11. "Make the order"

It is `documentGenerations` with `create`, an ordinary button on any type, widened for all:

1. **Several lists of lines,** each from one list of the source to one of the target, and each may take only lines with a chosen answer (hired to one, sold to another). All in the one transaction that makes the header today, at most 100 lines.
2. **What goes along:** choices (the button says which answer there each answer becomes; one without a partner refuses the design), addresses, and dates with a time also where there are lines, both by the company's calendar (`cm/document-generation.ts:310`, `:590`). **Files** go along as a second link to the same version.
3. **Asked anew, difference first.** The button says which question of section 7 is asked for the source and which field holds what was said before. The review then shows, line by line: said then, now, the difference; free or not. The press carries a digest of what was read; under the lock it is asked again, and if anything moved
   nothing is made and the new figures are shown. The person chooses "the price now" or, where their role may set a price, "the price we said", which stands as an agreed price. Prices are never copied from the request by themselves: a field that is not mapped gets the target's own starting value, as for a person.
4. **One request, one record:** the mark of the source and its lock (`pp/docgen-capability-executor.ts:1177`, `:1283`) hold already; two people who press get one record and "this record already raised one". Taking it back frees the request, as today.
5. **Nothing is booked by it.** "Free" is true for a moment. The order's own step books, under its lock.

## 12. Before outsiders use a page for customers

| What | How | Built in |
|---|---|---|
| **A login of its own for the clean-up of pictures** | `north_star_outside_pictures`, no table, only `outside_picture_due`, `_keep`, `_gone`; the staff worker's login loses all three. Its process holds no other login | piece G1; needs question 5; before any page with a picture opens |
| **Accesses that lapsed end for good** | A job of the worker, `outside_accesses_settle`, reads the changes of customers and contacts since its own last place and asks for each access of theirs, in a transaction of its own; so one that was archived and came back in between is ended too. Letting in, and beginning a session, wait until it is less than a minute behind, else "Try again in a moment" | piece G2; no yes; before slice 7 lets anybody in |

## 13. Several contacts, deposits, terms, privacy

| Point | Recommended standard | How a company changes it |
|---|---|---|
| Several contacts of one customer | Each is let in by staff and sees what the pages for customers show, but **no amounts and no sending** until ticked. Two yes-or-no fields on the contact: "Sees prices and bills", "May order" | "Show outside" and "Ask outside" may name a yes-or-no field of the contact; its own fields and as many as it wants (slice 7) |
| Deposits | None to send a request. Asked at a later step and written down by hand first, as held money of the record (`cm/held-for.ts`), which `billsPaid` can count already | `billsPaid` on any step, with a "when" |
| Terms the buyer accepts | No box until the company wrote terms. Then one box, never ticked beforehand, beside "Send"; the request keeps **the very words** agreed to, their digest and the moment. A new text asks anew | `wordsAgreed` on any step of any type, staff's too; the words are a text of the design |
| Privacy notice | A page of `words`, linked under every form, whose facts are **filled in from what is really set, never by hand:** the basket's cookie for 30 days, each time of the table in section 6, the days a request and its files are kept, and what stays for good once a bill was issued, who reads it, and that **backups keep a copy until they run out, with how long that is** (a setting of the installation; without it no form opens). One cookie, needed for the basket; no counting of visitors, so no cookie banner | The company adds its own words; the filled-in facts stay. We give no legal advice, and the first opening says that the company answers for it |

## 14. Accessibility, phones, languages, loading time

- **Accessibility:** WCAG 2.2 AA, as plan 8.4 says for the application. Every page by keyboard; each error stands at its field and is said aloud; targets of 44 points; nothing told by colour alone. A picture is named by the record.
- **Languages:** one language for each site (`outside_sites`). The company writes its own words. Ours, about sixty, stand in one closed list for each language in code (as ADR-0048), with a test that none is missing; amounts, dates and `lang` follow it. First English, then one more to prove it. Several languages of one site stay out (`OUTSIDE-1.md`, section 9).
- **Loading, on a phone** (360 points wide, 1.6 Mbit/s, 150 ms there and back, processor four times slower), a page of 24 cards with pictures: the largest thing in view stands within **2.5 s**, everything before the pictures weighs at most **150 KB**, nothing jumps (layout shift under 0.1), a press answers within 200 ms, the server within **300 ms**
  in 95 of 100 calls with six at once. *Read:* the database takes 21 to 93 ms of that (`OUTSIDE-1-WHOLE.md`, Times). *Not tried:* all else.
- **How it is measured:** a browser test with the installed Chromium, slowed as above, five loads, the middle one counts; it stands in the browser suite and fails over the target. Weight and calls to the database are counted exactly on every run (as `test/performance/page-budgets.ts`). A look with a screen reader by a person comes before a real opening.

## 15. RULE ZERO, part by part

Every row: a company can build it in Customize without us, and it works the same on a type a company made. The proof owed in each piece is a test on made-up types (Zibbet with stages and lines, Quillon without stages), for "Ask outside" with all four mixes of stages and lines.

| Part | Made by | New block? Why no existing one was enough |
|---|---|---|
| Pages, words, cards, one record | "Outside page", "Show outside" | no; widened by order, narrowing and search |
| Checkout, sending, basket, dates | "Ask outside" with its three kinds of part | **yes:** `create` on a page opens the staff form of a member with rights, and widening it would let a staff form stand before strangers |
| What a step needs, papers, payment, words agreed | `guardMove` and `record-fact.ts` | no; one fact, one kind and a "when" |
| Free, price | `engine-sources.ts` with `given`; the block "Try it" | "Try it" **yes:** no block of today takes something that is not saved. It takes any source with `given` and knows none of them; it also draws the parts `dates` and `basket` |
| Requests | a record type, ordinary lists, `tells` | no |
| "Make the order", "This is a customer we have" | `documentGenerations`; an act of the step catalogue | no, widened; the act is new |
| Limits, highest number that may be asked, days things are kept | settings of the view, form and files field | no |
| Look and language | "Look"; a setting of the site | no |
| Site, desk, logins, addresses, sign-in, the owner's passkey | the platform the blocks run on; none of them names a type, a page or a trade | not a block |

No fifth catalogue; the talk between site, desk and engines goes through `record-fact`, `step-catalog`, `engine-facts` and `engine-sources`. Slice 8 adds a kind of part `pay` and writes the types of section 9; slice 9 adds a kind of part `assistant` that calls the same questions and the same `guest_keep`, and never sends. Neither is designed here.

## 16. The pieces

One lane, about one day each, all behind the closed door. "Yes" means a new right, login, outside service or word of the owner. Each Critical piece gets one read by somebody else. A migration takes its number at the join.
**"No" under "Yes" means no question of its own.** But every new function, table and right, and what is taken away, stands on the owner's list when the piece lands, also for a login that exists.

| Piece | What it waits for now |
|---|---|
| A1 to A8, B1 to B4 | Only BATCH-289 on main, and what each rests on below. The conditions of sections 7 and 9 hold for them |
| C1 to C4 | A8, then in turn; nothing else |
| C5 to C12 | **This text to be accepted.** Besides: C7 for DOOR-1 on main (its small helpers and its tie to a live call); **C6 and C8 for the cure of S1-1 in DOOR-2**, for the form rests on the cured `gateIds`; C12 for MAIL-1 and its slice 3. C8 waits no longer for a step in DOOR-1's function: there is none |
| **A real form open to strangers** | **Piece E**, whole, and a yes of its own. All is built and tested before that |

**A. Good for staff as well; no yes. Start here, after BATCH-289 is on main.**

| # | What a person sees at the end | Rests on | Migration | Its controls (each red for its own reason) |
|---|---|---|---|---|
| **A1** | On any step: "asked only when ...", with amounts, days, lines and the linked record; up to 12 things on a step | `guardMove`, `when-then.ts` | no | the "when" is left out and the step stops everybody; it is always false and lets all through; a line over the value is not looked at |
| **A2** | On the page of any record: "What this step still needs" | A1's reader; a source of one record | no | reader and step differ on one kind; a figure is told to somebody who may not read it |
| **A3** | "Needs a valid paper": of the linked record, in these stages, valid until a day of this record | `record-fact.ts` | no | a paper of another customer; of another company; one that ends a day before; one taken back while the step runs; without a link, a paper that names another record |
| **A4** | "Agree to these words" on any step, kept with the words | A1 | no | another text is kept than was shown; agreed for a stranger's record |
| **A5** | A button that makes a record with several lists of lines, choices, addresses and dates | `documentGenerations` | no | half of the lines stay after an error; a line in both lists; two presses make two |
| **A6** | The same button takes the files along | A5, `document_versions` | yes | a file somebody may not open goes along; one that was taken off |
| **A7** | "A fixed amount or a field is paid" before a step | `billsPaid` | no expected | money of another customer or currency counts; a payment taken back counts |
| **A8** | The preview draws with the shared component, says "Not shown outside: this choice is not known", and follows the company's look | `web/outside-page.ts` | no | an unknown choice, stage or unit prints an ID (normal tests for the rest) |

**B. The questions, first for staff; no yes.** B1 waits for nobody but BATCH-289; B2 to B4 are money, one after the other, in the order of `OUTSIDE-1-PRICE.md`, section 10.

| # | What a person sees at the end | Migration | Its controls |
|---|---|---|---|
| **B1** (4b) | "Try it" on a page of the company: is it free, and in the test a made-up third question; doors as a list | one closed row | the bare number is told; another company's record; more than may be asked |
| **B2** (4c) | and what the time comes to, not saved | no | a fixed start; a quantity multiplied that is not counted; no price told as 0.00; other evidence than the bill's |
| **B3** (4d) | also priced by item or group | **yes** | the item of another company; the price of another customer |
| **B4** (4e) | goods too, with one total | no | two currencies added; a line without a price left out in silence |
| **B5** | "Make the order" shows said, now and the difference, and asks again under the lock; after A5 and B4 (B1 for free or not) | no | the old price is taken in silence; something moves between reading and press |

**C. The site.**

| # | What a person sees at the end | Rests on, waits for | Migration | Yes | Its controls |
|---|---|---|---|---|---|
| **C1** | Tests only: the pages of an open door by host and address, as the visitor's login | A8 | **yes:** `outside_sites`, `outside_site`, `outside_page` | no, functions for a login that exists | a page of the other people; of another company; while closed; with the old restore number |
| **C2** | The same pages in a browser on a test's address, with pictures; enciphered addresses | C1 | no | no; it is started by tests alone | an ID in a page; a changed address, one of another purpose or view; a hidden record answered otherwise than a wrong address; `no-store` missing for a customer's picture; an import that is not on the list; a passkey's domain above the shop |
| **C3** | More, order, narrow, search | C1 | **yes** (the reader) | no | a field that is not shown can be searched or ordered by; one of another company; "More" after a record that is hidden now |
| **C4** | Too many calls meet a kind sentence, staff stay fast | C2 | no | no | the address is taken from a visitor's header; ten thousand calls slow a staff page; five addresses with new passkeys use up the last half of a company's figure; questions counted by the guest alone |
| **C5** | A guest's basket that is there tomorrow and empty after 30 days | C2 | **yes** | **login `north_star_guest`** | another guest's basket; another company's; an old restore number; a guest as a principal; a press that comes from another host of the same domain |
| **C6** | "Ask outside" in Customize with its preview; the door signs it; closed as a kind until its own review | A2, A4 | **yes** (what the door signs) | no | a form changes and goes out unsigned; **the step it names changes** and it goes out; **a field that a gate looks at**; an amount to fill in; an approval that goes by the price said; a "when" over a cost; a need of the company that is met gives another page than one that is not; a kind that does not say who can bring it |
| **C7** | The desk with its tie and its guard over all tables answers "free" and, after B4, "what does it come to", to a guest | C5, B1; **DOOR-1** | **yes** | **login `north_star_site_desk`** | the bare number leaves; the reason leaves; above the highest number; door closed in between; **a hidden record; a record of another view; a customer named by the site**; a right the opener does not hold |
| **C8** | A guest sends by `outside_record_make`; the office finds the request and the list "What came from outside", and can put it away | C6, C7 | **yes** | no more than C7's | two for one press; the first answer of another guest; a type no form names; a request in a person's name; a price from the browser; **a second record in one act; a line under another guest's request; a change of a request; a write to a table of the platform; half an act**; something starts by it without its approver's word; one more than the day's number, by two at once |
| **C9** | Files at checkout | C8, the scanner | **yes** | no more than C5's | unchecked bytes in a record; staff's room used up, also by files already sent; a file of another guest; a file not sent that is there after 24 hours |
| **C10** | Signing up with a passkey, the basket comes along once | C8 | **yes** | question 7 for "Not proven"; the sign-in itself was decided (`OUTSIDE-1.md`, 8.6) | the code taken twice, late, by another; **a link opened in another browser, in both directions**; such a passkey opens a customer link; a known email answered otherwise |
| **C11** | "This is a customer we have" | C8, C10 | **yes** | no | a customer of another company; linked without a press; an address only typed counts as proven |
| **C12** | The code and the confirmation by email | C10; **MAIL-1 and its slice 3** | **yes** | question 6 | another address than the typed one; **a confirmation to an address that was not proven; a typed name in an email; the sixth email of a day to one mailbox through a second company**; a second email after a restart |
| **C13** | A second language; the targets of section 14 hold | C2, C8 | no | no | none (normal tests) |

**E.** Erasing after a time, for records and files, on any type: `OUTSIDE-1-ERASING.md`. E1, which erases nothing, may start now; E2 to E4 wait for that text to be accepted, for the owner's answer (question 8) and for the decision document. **No real form opens to strangers before it.** **G1** and **G2** as in section 12.

**Side by side:** A1 first, then A2, A3, A4 and A7 (all touch the list of kinds, so they join one after the other); A5 with A6 beside them; A8 and B1 beside everything. C1 to C4 run beside B2 to B4. C5 and C6 beside each other, C7 to C12 in turn, each when what it waits for (above) is there. G1 and G2 any time.
**First three to give out: A1, A5, A8.** Without DOOR-1, the cure of S1-1 and MAIL-1 on main, A, B, C1 to C5, C13's language, G1 and G2 can be built; a site that shows and keeps, but does not send, is whole by then.

**Shared files.** What a piece adds stands in a file of its own, with one line in the shared list, so that two lanes meet in one line. *From reading, not tried;* a piece that finds another names it in its record.

| Piece | Shared files it touches | Its own new files |
|---|---|---|
| A1, A2, A3, A4, A7 | `cu/guard-move.ts`, `cu/when-then.ts`, `cm/record-fact.ts`, `cm/move-condition.ts`, `pp/record-facts.ts`, `web/record-fact-forms.ts`, `cu/ai-draft-kinds.ts`: so they join one after the other. A7 also `cm/bills-paid.ts` | one for each fact or kind, and the reader of A2 |
| A5, A6, B5 | `cm/document-generation.ts`, `pp/docgen-capability-executor.ts` | lists of lines; files; the comparing |
| A8 | `web/outside-page.ts` | `web/outside-parts.ts` |
| B1 to B4 | `cm/engine-sources.ts` and `cm/step-catalog.ts` (the shape both read moves out), `pp/engine-readers.ts`; B2 to B4 `pp/billing-quote.ts`, `pp/starting-prices.ts` | the shape of `given`, "Try it", one source for each question |
| C1, C3 | the list of tables of the tenant manifest; C3 the reader of 0412 | its migration |
| C2, C4, C5, C7, C12 | `api/staff-services.ts` (one line for a login) | the processes site and desk |
| C6 | `cu/patch.ts`, `cu/change-kinds/index.ts`, `cu/ai-draft-kinds.ts`, `cm/page-parts.ts`, `cm/outside-door.ts` | the kind, its form, the refusals |
| C8, C9, C10, C11 | `cm/step-catalog.ts` (one line for an act), `cm/engine-facts.ts`, the events a workflow starts by | function, guard, marks, source |
| each with a migration | the schema snapshot, `test/postgres/lock-rights.txt`, the lists in `ci.yml` and `package.json`: made again at the join | |

**What opening a real site still needs:** piece E for every real form, and, each a yes of its own, passwords of the logins, the address and its certificate, the word `outsideDoor`, letting signed-in people draft the kinds (views, pages, forms), and the owner's passkey.

## 17. What could go silently wrong

| Danger | What stops it | Piece |
|---|---|---|
| A page shows what the door does not | Pages come from the plan of the open door; the site knows no design | C1 |
| A choice, stage or unit nobody knows prints an ID | Left out by the reader; the site has no other way to make a word | A8, C2 |
| Another company's site by a wrong host | Host to company in one table; each function finds the company itself | C1 |
| A picture of a customer is seen by the next person | `no-store`, and each request asks the session | C2 |
| A guest reads or fills another's basket | The key's digest in each function; no number of a guest in any address | C5 |
| A guest counts as a person | In no list of principals; tried on every function that takes one | C5 |
| The step lets through what checkout refused, or the other way round | One function for each kind, for reader and step; the step judges alone, later, by a person's press; random designs compare both | A2 |
| A "when" that is never true switches a rule off unseen | The approver reads it as a sentence, and the form says how many of the last 100 records it would have met | A1 |
| A paper of somebody else or an old one counts | Same linked record, company, stage and day in one statement, under the step's lock | A3 |
| "Ask us" hides a rule the company forgot | The preview tells staff which rule answers so | C6 |
| The price sent is one the visitor made up | The desk writes it; the browser's is never read | C8 |
| The price shown is not the price billed | One calculation; asked again under the lock, difference first | B2, B5 |
| Two requests from one press, two orders from one request | One key and one mark for each; the lock of the source | C8, A5 |
| Half a request or half an order | One transaction; undone whole | C8, A5 |
| A request does more than wait | The site does no step; its one function only makes, and its guard refuses every other write | C8 |
| A stranger answers what a person had to check | No field a gate looks at stands on a form, but for what the named step asks and the sender can bring | C6 |
| A line lands under another guest's request | Header, lines, files and mark in one act; never a line later | C8 |
| Something starts by itself for a stranger | One shared question, by the mark of the record; a kind that does not ask it does not start | C8 |
| The step a form names grows, and more or less is asked than was signed | The passkey signs its needs; a change closes the form | C6 |
| The site is taken over and asks about any record or for any customer | The desk asks view, form and door itself; "for whom" is nobody | C7 |
| Our mailbox sends a stranger's words to somebody | Fixed words; a confirmation only to a proven address; five a day for one mailbox | C12 |
| A link leads somebody into another person's basket or sign-in | What was begun moves only at the return, with the cookie of the guest who began | C10 |
| One visitor shuts the shop for all | The upper half is kept for others; every count also by address and network | C4, C8 |
| A company is told how long things are kept, and it is not so | The privacy page reads what is set; no real form before E | C6, E |
| Somebody's words steer the assistant or a workflow | Told as an outsider's; a workflow asks its approver first | C8 |
| Somebody learns that an email, a customer or a limit exists | One answer, one length, one time; staff alone read more | C10, C6 |
| The size of a fleet or how busy it is | A highest number that may be asked; said in the owner's terms up to where it holds | C7 |
| A person is taken for a customer by their email | Only a press of a person links them; seeing records is a second yes | C11 |
| A restored backup brings old guests, codes or sign-ins back | The restore number on each row and asked at each question | C5, C10 |
| Strangers use up the room for files or the day's emails | Room and limits of their own | C9, C12 |
| Papers with personal data stay for ever | No real form is opened before erasing exists; what is not sent goes after 24 hours | C9, E |
| An access that ended lives again | Settled by its own job before anybody is let in | G2 |
| Staff wait because of visitors | Connections, times and locks of its own; measured | C4 |

## 18. What was not verified

- Nothing was run. Every limit, size, time and "about one day" is a proposal; those of section 5 are to be measured in C4 with visitors behind one address.
- Whether one piece after the other of A1 to A4 raises the size of the assistant's first step: BATCH-289 left 25 bytes there, so a new kind needs room first (C6 above all).
- Whether the gateway can work out header and lines first and hand them whole to `outside_record_make`: DOOR-1 does it for one record. DOOR-1, MAIL-1 and MAIL-2 may change before they land.
- Whether every kind that starts by a made record can ask one shared question (C8 begins with the list of them), and whether the cured `gateIds` finds a gate in a company's own code.
- Whether 24 hours are enough for somebody who fetches a paper, and whether the wider figures of section 5 fit a phone network.
- Whether `price` questions can be asked under the rights of a program: the functions behind `billingPlannedPrice` were read for people only. B2 to B4 stand on the open points of `OUTSIDE-1-PRICE.md`, section 12.
- Whether search in shown texts is fast enough on 100,000 records without an index of its own (C3), and whether "how many of the last 100" (A1) can be told cheaply.
- Whether a second link to one file version is allowed everywhere files are counted (A6). Whether a door that closes by a trigger can be told by `engine-facts` (B1 lists it, the telling may need a piece of its own).
- The law on terms, privacy, identity papers and prices with or without tax for private buyers, in any country: a company asks its own adviser.
