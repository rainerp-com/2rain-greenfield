# OUTSIDE-1, slice 6 · The public site, guests, requests, checkout and "Make the order"

Status: DESIGN, 29 December 2026. Nothing here is built and nothing was run. Tier: **Critical** (strangers, money, company separation). Read on `packet/BATCH-289` 0966c3a1b7; MAIL-1 at ef287d805e, MAIL-2 at
a4a29c2b14 and DOOR-1 at 2870fe2b82 by git only, for they are not merged. `cm` = `packages/canonical-model/src`, `pp` = `packages/postgres-provider/src`, `cu` = `packages/customization/src`, `web` = `apps/web/src`, `api` = `apps/api/src`;
four digits and a line = `db/migrations`. A sentence with a file and a line was **read**. *Inferred* is what I conclude from it. *Not tried* is what nobody has run. Numbers of limits, sizes and days are proposals.

## For the owner

1. A visitor looks at what you chose, picks dates, asks whether something is free and what it comes to, and fills a basket, all without signing up; it is still there when they come back in the same browser.
2. At checkout they give a name and how to reach them, make a sign-in, and see exactly what your company asks of them in this case, no more.
3. What they send is a request in a list of your own; a person of yours presses "Make the order" and first reads every difference in price and dates.
4. You set all of it with blocks: what is shown, what is asked and when, how many days things are kept, what the button makes, your terms and your privacy page.
5. The first pieces help your own staff too and need no yes: "what is still missing before this step", rules that hold only in some cases, papers valid until a day, and orders with several kinds of lines.
6. All is built and tested behind the closed door; opening a real site stays a yes of its own.
7. **May three more database logins be built, closed?** One keeps baskets, one answers questions and saves requests, one only cleans up pictures; none reaches a table. *Advice: yes.*
8. **May two emails with fixed words go out without a person's press,** the code to sign in and "we received your request", only to the address typed a moment ago, with limits for each day? *Advice: yes; nothing else goes by itself.*
9. **Until email works, may somebody whose device has no passkey still send a request,** with name and phone, marked "Not proven"? *Advice: yes, for otherwise they cannot reach you at all.*
10. **May the words and files of a request really be erased after a time you set?** Today the application never erases a record or its files, so this needs a written decision of its own. *Advice: yes: 180 days for requests nobody
    answered, 30 days for a photo of an identity paper; until then no company can ask strangers for such a photo.*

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
| Who saves what a stranger sent | Nobody. An app of a company may make a draft by one database function (DOOR-1, `DOOR-2-SLICE-2.md`) | The site as such a program |
| A contact who signs in | An account stands for one contact **record** (0116:15-23), made when staff send something | A person who has no record yet |
| Email | One mailbox for each company, one yes for each email, always with a paper (MAIL-1) | A message without a paper is its slice 3, not built |

## 2. The public process

**One recommended way: a process of its own, `staff site`, on an address of its own, with two logins and nothing else.**

- **Logins.** `north_star_visitor` reads, `north_star_guest` (new, section 6) keeps what a guest began. At the start it checks that each is itself, in no group and without special power, as the contact process does (`api/staff-main.ts:680-694`). It joins
  `SERVICE_DATABASE_SETTINGS` and the list of those that face the internet (`api/staff-services.ts`), so the supervisor keeps it from privileged logins. Customers' pages (slice 7) get a second process with `north_star_customer`, not a third login here.
- **Its address.** One host for each company's site, on a registrable domain that is neither the staff's nor the contacts': a passkey belongs to a domain **and all hosts below it**, so a shop below that domain could ask for one. The start refuses such a
  setting. Several companies never share a host, for they would share cookies.
- **How it finds the site.** New table `outside_sites`: host, tenant, environment, company, language. An installer's command writes it. `outside_site(host, restore number)` gives the company's name, language, look, the first page and one of `open`, `shortly`,
  `none`; `outside_page(host, address)` gives title and parts of a page, from the plan (`outside_out`), never from the design. An unknown host gets an empty answer. The restore number is asked here, for the three functions of today are not given one.
- **What it may never load or call:** the staff application, its gateways, the runtime or reading logins, a key file but its own, company code, any address outside. A test walks its imports and compares them with a closed list. A page loads nothing from
  elsewhere: `default-src 'none'`, and `'self'` for styles, fonts, pictures, script and forms; no frame, no referrer, `nosniff` (as `secureResponse`, `api/staff-protocol.ts`). Every page works **without script**; one small script may make it quicker.

| Away | A visitor meets | Nobody loses |
|---|---|---|
| The staff worker | All as before. After a new design "Back shortly" until it was checked (`outside_dark`, 0408:153). New pictures wait | The basket |
| The staff application | All as before: pages come from the database | |
| The desk (section 7) | Pages and basket go on. Each question says "Ask us". Sending says "Not sent. Your basket is kept" | The same press later sends once |
| The database | One fixed page from memory, status 503 with `Retry-After`: "Back shortly". Nothing old is shown, for it may have been taken off | What was kept before |
| The scanner | No place for files is offered; a step that needs one says "Ask us" | |

**The same component.** `web/outside-page.ts` is cut in two: `outside-parts.ts` draws a page from words alone (kinds of parts, look, language), without preview, script or reader; the preview puts its band around it. Both are held to one set of made-up answers.
**The difference.** The preview reads with staff's rights and prints the ID of a choice this release does not know (`web/surface-runtime.ts:19932`). The visitor's reader leaves such a value out in the database (0409:128, 0412:359). So the site turns the answers of
`outside_records` into words by its own small function, never by the staff's `displayFieldValue`; what it has no word for is left out with its label. The preview then says "Not shown outside: this choice is not known". A control plants an unknown choice, stage and unit.

**Looking further.** The view says by which shown field it is ordered and by which shown choice or yes-or-no people may narrow it, and gives a search in its shown texts. The page gets "More", a link. The reader changes for it: a migration.

## 3. Addresses, the key, and a backup that is put back

- **An address** holds the record enciphered: `HMAC(key1, host, view, record)` cut to 16 bytes, then the record's ID by AES-256 in counter mode with those 16 bytes as its start; reading it back checks the first half. So the same record keeps the same address, a
  changed one is nothing, and one of another view or host is nothing. Before it stands the number of the key. Also `after` goes this way. Everything needed is in Node's own `crypto`. *Not tried.*
- **An address opens nothing.** Each read asks again whether the record is shown. The key only keeps the ID to ourselves (it can be a digest of an imported row, `pp/record-file-import.ts:363`). A lost key is changed; it lets nobody in.
- **The key** is a file on the server of the site, 32 random bytes, never in the database or a backup. **To change it:** the new one writes, the old one still reads for 90 days and leads to the new address; then old addresses are "not here".

| After a backup is put back, with a new restore number | |
|---|---|
| The site | Closed until an owner opens it again: the door carries the old number (0408:158) |
| Addresses | Good again once it is open: the key is not in the backup |
| Guests, baskets, codes, sign-ins | Ended. Each row carries the number, and each question asks it. The visitor starts empty and reads "We had to start again" |
| Requests sent after the backup | Gone, with every other record of that time. Whoever sent one may press again: the mark that it was sent is gone too, so it is made anew |
| Numbers | A number can be given a second time. So the sender is never told the record's number but **a random word of 8 letters**, kept with the request |
| Emails | What was already handed over is never sent again by itself (MAIL-1, section 2) |

With the old number nothing above ends. So the site's process also gets the number from its own settings and does not start when the database says another (as `contact_realm_matches`, 0116:482).

## 4. Pictures

- `/p/<key number>.<door, view, record and name of the field, enciphered>`; no file name, no company. The name is the one the reader gives out (`outside_picture_marks`, 0411:163), not the field's ID. Always a JPEG we made, at most 512 KB (0411:19).
- **For everyone:** `private, max-age=300` with a digest of the copy as its mark: the browser keeps it for five minutes, then asks, and gets "unchanged" only after door, record and field were asked again. Never a shared store between us and them, for it would go on
  showing what was taken off. **For customers: `no-store`,** always: the session is not in the address, so the next person at the same computer would see it. `OUTSIDE-1-WINDOW.md`, section 9, is corrected. Pages themselves are `no-store` for both.
- One size (800 points) is enough on a phone. *Inferred:* a page of 24 cards can weigh over 2 MB, so only the first two load at once and the rest while scrolling; a second size is made only if section 14 cannot be met.

## 5. Limits

Counted at the site before the database is asked, by address (an IPv6 network of 64 bits is one, as `sourceOf` in DOOR-1), and in the database for guest, company and all. The address comes from the connection, or from the one server in front that is named in the
settings (`clientAddress`, `api/staff-protocol.ts:135`), never from a header a visitor can write.

| First figures, to be measured in the piece | One guest | One address | One company | In all |
|---|---|---|---|---|
| Pages | 60 a minute | 120 a minute without a guest | none | 4 at once, 50 waiting 1 second |
| Pictures | 300 a minute | 600 a minute | none | 2 at once |
| Questions (section 7) | 30 in 10 minutes | 200 an hour | 2,000 an hour | 3 at once |
| New guests | | 20 an hour | 2,000 a day | |
| Sent requests | 5 a day | 20 a day | 200 a day; the company sets it | |
| Codes by email | 3 an hour for one mailbox | 10 an hour | 200 a day, apart from the company's papers | |
| Files | 5, together 25 MB | 50 MB a day | 500 MB kept, apart from staff's room | |

- **Over it:** status 429 with `Retry-After` and one sentence, "Too many at once. Try again in a minute." For sending it adds how to reach the company. Nobody is shut out for good, and no puzzle of an outside service is used.
- **Behind a shared address** (an office, a phone network): whoever has a guest key is counted by it and no longer by the address. A guest is made by a press on our own page, so reading robots have none. Twenty new guests an hour are the narrow place; over it
  looking goes on, and keeping waits.
- **A scraper** can copy what is public, page by page, and we say so in the owner's terms. It gets no IDs, no number of records and no unlisted record. **A flood** that fills the line itself belongs to the server in front; the installation guide says so.
- **Staff stay fast** because outside work has connections of its own (6 to read, 4 for guests, 4 for the desk), ends after 2 seconds, takes no lock staff wait for, and is ended by the server's own job when it stands open (0409:237). **Proof:** 10,000 calls in a
  minute while a staff page is timed; it may be at most a tenth slower.

## 6. Guests

- **Begins** with the first thing somebody **keeps**: a line, dates, an answer in a form. Looking and asking make none. (A talk with the assistant will be one more, slice 9.)
- **What it is:** a random key of 256 bits in a cookie (`__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, 30 days) and one row in `outside_guests` with only its digest, company, restore number and last visit. What was begun stands in `outside_begun`: which form, its
  answers, its lines, a revision; at most 50 lines and 64 KB. No price is taken from the browser, ever.
- **`north_star_guest`**, a new login without a table: `guest_begin`, `guest_keep`, `guest_kept`, `guest_empty`, later `guest_file` and `guest_hand_over`. Each takes host and key and finds company and guest itself. The visitor's login stays one that never writes.
- **Never a principal.** A guest is in no list of people, roles or memberships, and no function that takes a person takes a guest. A trail row never names one: a request is written by the site (section 8) and names its random word. *Control:* a guest's ID handed to
  every function that takes a principal gives nothing.
- **A guest sees what everyone sees,** also after typing an email the company knows.
- **Over to the sign-in, once.** `guest_hand_over` makes a code of 256 bits, good for five minutes, for this guest, this form and the one address it goes to; only its digest is kept. It travels behind the `#`, which no server log sees, as invitations do today. It is
  used up in the commit that moves what was begun to the signed-in person, and the guest ends in the same commit. Taken twice, late or elsewhere: nothing, and the basket stays where it was. The person reads what came along before anything is sent.
- **After 30 days without a visit** the worker empties answers, lines, files and digest; the bare row stays with its dates. This is no record of the company, so it needs no new decision on erasing.

## 7. The two questions with a live answer

**The open point, decided: `engine-sources.ts` is widened by a source that is *given* something.** `OUTSIDE-1.md` asked whether a query of the release would do. It would not: each page that asks `booking.availability` today finds it by the name of its binding and
knows its arguments, which is a private wire, and a price as a second query would need a new permission for each type. The catalogue has gone this way four times already: `asks`, `chooses`, `answersText`, `ofOneRecord` (`cm/engine-sources.ts:363-396`).

- **`given`** says what is asked once (for whom, from, until) and for each line (which record, how many), **in the shape a button's questions have**, `StepAsk` and `StepAskLines` (`cm/step-catalog.ts:313-342`), moved to a file both read. So one form draws both.
  Such a source is offered for no list, report or file. "Is it free" calls the query that exists; "What does it come to" is slices 4c to 4e of `OUTSIDE-1-PRICE.md`. Staff use both first, by the block "Try it".
- **Doors stand in two catalogues:** in `engine-sources` as a list (whose pages are open, since when, by whom, what is left out) and in `engine-facts` as something that happened (opened, closed, closed by itself), so a company's own rule can tell somebody. A fact names a
  record type that owns it (`cm/engine-facts.ts:36`): the company's own record. *Not verified:* a door that closes in a trigger is no act of a person; the piece checks whether the fact may then be told.
- **Who asks for strangers: the desk,** a process that is not on the internet, reached only over a local socket, built like the answering half of DOOR-1 (one pass for one call, 30 seconds, asked again at every step). It has a login of its own, `north_star_site_desk`,
  and **the site is a program of the company there, not a person**. This changes `OUTSIDE-1-PRICE.md`, section 6, "asked as the person who opened the site": our own process should never speak in an owner's name. Its role holds only the reads that the signed
  questions rest on, and the door still closes when its opener loses one of them.
- **What leaves:** yes, no or "Ask us"; an amount with its currency, the days counted, "before tax" and the moment. Never how many are free (unless the company says so), who has it, the name of a list or rule, or why not. Every refusal is "Ask us".
- **The size of a fleet.** "Are 1, 2, 4, 8 free?" tells it in a few steps, so slowing down alone hides nothing. What hides it is **a highest number that may be asked,** which the company sets for each view (1 at first); above it "Ask us", for a small and a large fleet
  alike. Beside it: three different numbers for one thing and overlapping days in a day for one guest, and the limits of section 5 for one thing over all guests. An honest limit: up to that number the size can be learned, and by asking day by day also how busy
  one shown thing is. The owner reads both sentences before signing.
- **The price shown and the price billed stay one calculation:** the amount comes from `billingPlannedPrice` and the ranking of `findStartingPrice`, the code that bills and saves. The desk writes amount and moment into what was begun; the browser only shows it. A page
  adds nothing up itself. Several currencies or one line without a price: no total, only which lines have none.
- **Tax:** each amount says "before tax", and the page "Tax is worked out on the order." A company adds its own sentence. No amount with tax is shown until the tax rules can answer the same question.
