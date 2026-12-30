# OUTSIDE-1 · One design for the webstore and the customer portal

Status: DESIGN, access decided by the owner 28 December 2026 (section 8). Written on `origin/main` 8cbfe2c74a. Slices 1 to 3 are built; nothing
here is open to anybody outside. An independent read the same day found fourteen gaps; they are worked in
below and listed in section 10. Owner, 28 December: "design both as one"; Stripe takes cards, later;
email goes through Outlook, Gmail or Titan. Tier: **Critical** from slice 5 on (outside access, money).

It takes over the portal half of [PORTAL-KIOSK](PORTAL-KIOSK.md). The kiosk half stays there.

## 1. What it is for

Three made-up companies, one set of blocks. None of them is named in code.

- **A hire company.** A stranger looks at pumps, picks 3 to 8 June, sees "free" and a price, adds a hose
  that is sold, and sends the request. The office finds it in a list and presses "Make the order".
- **A piano tuner.** A stranger picks a visit, leaves an address and a wished day.
- **A parts seller.** A customer who signs in sees their own prices, their orders and what is unpaid.

A signed-in customer meets "Waiting for you" (a quote to approve, a paper to sign, an invoice to pay) and
their own records. A stranger meets what the company put in the window. **It is one site with one set of
parts. Only who is looking differs.**

## 2. What exists and what is missing (read on this commit, not run)

| Needed | Today |
|---|---|
| An outsider signs in | A contact with a passkey, for ONE sent record, at most 90 days (`0366`). No standing sign-in |
| The right to share | The owner's seat has it since `0233`, but only for fields that already stand on a customer link. A role has it only for sent papers (`0379`). Slice 5 needs a grant of its own |
| A stranger reads something | No way in. Every outside read runs under the person who sent the link, and a stranger has none |
| Is it free on these days? | Yes, for units and for kinds, without a saved order (`0352`), for a signed-in reader. Not where a rule asks who may have it: that needs the saved work, so the site says "ask us" |
| Is a sold thing in stock? | No answer for a stranger yet. Until there is one the site says "ask us" |
| What does this basket cost? | No. A price-list answer has no read of its own; a rental price needs a saved record |
| An order with its lines at once | From a saved record, yes: `documentGenerations` with `create` copies header and lines. From a basket somebody sends, no |
| Pictures | Kept, checked and shown to staff only. No small size, no public address. In a view since slice 3 (staff) |
| Card payment | One saved invoice, prepared by staff, against a stand-in |
| Email | An outbox and a yes; the sender is a stand-in, and every email must carry a file, so a confirmation or an invitation cannot be sent yet |
| An assistant for outsiders | None. The assistant works for signed-in staff who may change the application |

## 3. The five rules

1. **Nothing is outside until a person opens it.** Approving a design shows nobody anything. A named
   person, who may share those fields, opens the site with their passkey. It closes when they or the owner
   close it, or when they lose the right. That is asked at every read, not only when a copy is written.
2. **A stranger reads only what the opened list names, as it is now** (the owner's yes, 28 December 2026).
   They read through a **window**: one database function that gives the chosen fields of the chosen records.
   It is no copy, so what staff take off is gone at once, and what they type into a shown field is public at
   once. The login of the public site may run that function and reaches no table. A mistake in a page then
   cannot show a cost, a note or another customer. Only small pictures are copies.
3. **A customer reads their own records live**, through one database function for each question. It asks
   every time: is this person still this customer's contact, is the site open, may the opener still share it?
4. **What an outsider sends is a request, not an act.** It waits in a list until a person of the company
   makes the record from it. Later a company may let some requests go through by themselves (question 2).
5. **An outsider is never told that something exists** which they may not see. A wrong address, a closed
   record and another customer's record get the same answer.

## 4. The blocks

Each is a change in Customize, by hand or by the assistant, on any record type.

| Block | What a company says | New? |
|---|---|---|
| **Show outside** `declareOutsideView` | This record type, to everyone or to the customer it belongs to: these parts, these stages, only records that say yes in this field | new, **slice 1** |
| **Outside page** `declareOutsidePage` | A page: its address, title and parts, in order. Now: words, records as cards or a table, a button to another page | new, **slice 3** |
| **Ask outside** `declareOutsideForm` | What an outsider fills in, and which record a person makes from it | new |
| **Look** `declareCompanyLook` | Colours, corners, light or dark, also for the site | widened, after PR 379 |

**Which records.** What everyone sees is always narrowed to chosen records: by stages, by a yes-or-no field
of the record ("Show on the site"), or both. A catalogue has no stages, so without this every internal and
discontinued part would go out. A type may be shown in several ways, each a view with an identity of its own.

**What of them.** A view holds a list of tagged parts. Built: `field`, `picture`, `linked` and `lines`. `figure` (what is
unpaid, from an engine) comes beside them without changing what is saved.
**Lines** are up to eight fields of one kind of lines, for one view: another kind is another view. They are
read only where one record is opened alone (`/?outside=<view>&record=<record>`), by the ordinary list of the
lines, at most 100, by their line number. That record is asked for first, with every condition of the view, so
an address never shows more than the list. A list of lines that leaves some out by itself is not used.
**Linked** is a field of the record that a link names (the machine of a job, the item of a line), one link
away, beside the fields or among those of the lines. It uses what papers already use: the same choices
(`linkedChoices`: no amount, no number of another record) and the same reader (`linkedRecordReads`: the
person's own rights, a hundred records at once). The approver reads the link and the field. A record that is
not this person's to see is "Not shown to you", an empty link is empty, and a failed read is told as one.
On a page for the customer a link may lead to a record of another one. So where the linked type itself has links to
that customer type, all that are filled must name the customer of the page, and one must be; a link to the customer
type shows that customer alone. A type without such a link (an item, a place) is shown. Asked in the same read.
**Costs.** An item's standard cost is followed through formulas, starting values and copies: a fill of lines, a
button that makes a record, a step that opens one, an exchange that is written down, a bill to an own company, as
often as it is passed on. Staff who read an invoice may see a copied cost there; that exception is not made for
people outside. A price with a mark-up (a table, or one percentage for all) and what a bill button charges is
what the customer pays, so it stays offered; the table and the words "comes from" do not. No
order, receipt or bill is shipped any more: the lines of a company's own are read by the same rule.
**What once held a cost** stays so: a rule, button, step, fill, exchange or bill that was taken off leaves its costs
stored. Every release that was live is walked in the order it went live (`formerCostsOf`, beside the walk for agreed
prices): what held a cost goes along, and each release adds what it makes of that. Such a field is not offered, and
a change that shows it is refused with what put the cost there. A view that stands already is named in its form and
in the preview. The compiler cannot refuse it: it sees one design, and an upgrade or a replay must compile as before.
**No list of copies is ever complete**: somebody types a cost, or a company's own code writes it: a calculation or
rule beside a form, a workflow that makes a record or proposes a change. The design says what such code reads and
may do, never which value goes where; its queries and drawings only show. So the approver and the form name every
amount that goes out, by the type of the field (money, a number with decimals, a value worked out of such), and ask
to check that none is a cost.
A picture is offered only from a files field that keeps **one** file: files have no order a person gave them,
so out of several the site could show a photo of damage that nobody chose. More pictures are more fields.

**Who is the customer.** The person who signs in is a contact; the record usually names a customer company.
In slice 1 every view "for the customer" must point at one and the same kind of record. Slice 7 declares
once how a contact belongs to it, asks that at each read, and says what happens to somebody who moves to
another firm. A record two links away is not shown.

**The parts of a page.** One closed list, each drawn by the platform:
`words` · `picture` · `records` (cards or a table of a Show-outside view) · `record` (one of them) ·
`dates` (from, until, how many) · `basket` · `form` · `mine` (the customer's own records) ·
`waiting` · `pay` · `assistant` · `drawing` (the company's own, from CODE-SCREEN-1) · `links`.

- **"Made by AI" means** the assistant writes the pages, the words and the look as these blocks. The person
  sees the page before saying yes and can change every part by hand.
- **Something wilder is a `drawing`**: the company's sandbox code gives back shapes and text. It holds no
  script, form or button and changes nothing. Movement is limited to what CODE-SCREEN-1 allows.
- We ship ready-made sites as saved design, and a company can open, change and take off every part.

**No fifth catalogue.** `record-fact`, `step-catalog`, `engine-facts` and `engine-sources` stay the only
ones. Requests are an engine source, so a company lists them with the ordinary list block. "Make the
order" is an entry of the step catalogue, so it is an ordinary button; it widens `documentGenerations`,
which already makes header and lines. **Open, and to be answered before slice 4:** "is it free" and "what
does this come to" are about nothing that is saved, and none of the four catalogues holds such a question.
Wired straight from a page to booking they would be a private wire. One of the four is widened by a question
with declared inputs, answer and rights, and staff pages use the same entry.

**Answered in `OUTSIDE-1-PRICE.md` and decided in `OUTSIDE-1-SITE.md`, section 7:** `engine-sources`
is widened by a source that is given something; staff pages and the site use that one entry. *Found while building slice 3, judged there and not taken:* such a question may need no new
kind of entry. "Is it free" is already a query of the release on any type that can be booked, with declared
inputs, answer and right (`booking.availability`, `booking-availability.ts`), and staff pages ask it. Its
answer says how much is left; outside only yes or no may leave. "What does this come to" can be a second
query of that form on the thing that is asked for. Two calculations stand and must be the ones used: the
engine that bills real time, already run on invented time (`quoteInventedTime`), and the one ranking of price
lists (`rankedPriceSql`). `quoteInventedTime` counts from a fixed month without clock changes, so for real
dates the engine must be given the real start, end and zone. 

**Why the outside page is a block of its own.** It was measured against today's pages. A role's first page
(`declareFirstPage`) holds staff lists, reports and Late, read with the rights of a member of staff, and has
no words, address or audience. Widening it would let a staff list stand on a page for strangers. An outside
page takes only words, Show-outside views and other outside pages, so that mistake cannot be made. Its parts
are tagged and drawn by one component (`apps/web/src/outside-page.ts`), which the public site will use too.

## 5. The engines

**Outside access.** Two database logins without a table right: `north_star_visitor` and
`north_star_customer`. Each may run its own few functions. The staff login is never used outside. The
store has an address of its own, apart from the one where passkeys live, so a fault in a shop page cannot
touch a sign-in. A basket goes over to the sign-in by a code that works once.

**The window** (`OUTSIDE-1-WINDOW.md`). A read of the records as they are now, through a function that asks
each time whether the site is open, whether the opener may still share it, and what of the signed list
today's design still shows. When the opener leaves, the site needs a new person; the page that ends their
account says so first. A page names a record by its own identity, which opens nothing, for every read asks
again whether the record is shown; the site writes it enciphered. If the worker stops, records go on, and a
new design keeps the site dark until it is checked.

**Three questions with a live answer**, asked by the site of a small process on the company's side, which
answers these three and nothing else:

1. *Is it free?* The answer is yes or no, or how many if the company chose to say so. Never who has it.
   Asking for 1, 2, 3 would still tell the size of a fleet, so how many may be asked is capped and repeats
   are limited.
2. *What does this basket come to?* New: lines of item, how many, from, until; back come the price of each,
   the total and the currency. It is the calculation that bills real time, so a quote and an invoice cannot
   differ. Tax is said as "worked out on the order" until the accountant's rates answer it. **Staff use the
   same read on a quote.** It is a general engine read, not a store feature.
3. *Take this request.* It writes one row with a key, so pressing twice sends once.

**Requests.** A row keeps what was asked, the price shown and when, and how to reach the person. "Make the
order" makes the record and all its lines in one go or not at all, checks price and dates anew, and shows
the difference first. One request makes one record, under a lock, also when two people press. The office is
told of a new request, and the customer gets a confirmation. This also closes the "order with its lines" gap for staff.

**Payment.** The hosted card part keeps its shape; Stripe becomes a second provider behind it. Card
numbers never reach us. New is that a customer starts it, with their own passkey over company, record and
amount. A stranger pays only for a request the company accepted.

**Email.** Three senders behind `MailSender`: Outlook, Gmail, Titan. The first two by signing in at
Microsoft or Google, Titan as a mail server with a password kept in the vault. A piece of its own
(MAIL-CONNECT-1), because invoices and reminders need it too. An email without a file belongs to it.

**The assistant.** It has the tools a page has: look in the window, ask the three questions, fill the
basket, take a message. It has no staff tool, reads no record, and knows a customer's orders only once they
signed in. It says it is an AI. It fills in; **the person presses**. Each company has a spending limit and a
switch. The same tools serve chat, then a call in the browser, then a phone number. A caller's number is
never proof of who they are: on the phone it sends a link.

## 6. What could go silently wrong

| Danger | What stops it |
|---|---|
| A cost or a note is shown | An item's standard cost, what tells it and what once held it are never offered. **A field the company made is not known to be a cost or a note**: the approver reads the name of every field. Only chosen fields are copied; the login has no other table |
| Somebody opens what they may not see themselves | Asked of the opener at opening and at each read. What another role does not see is not the question: a mechanic without prices does not stop a customer seeing their own |
| Every record goes out by a wide choice | What everyone sees needs stages or a yes-or-no field; the design is refused without |
| Customer A sees B's order | The link to the customer is asked in the database at each read, never sent by the page; a linked record of B is not shown |
| A new stage shows by itself | Stages are chosen one by one; a new one is not shown |
| A merged, archived or moved record stays | The copy leaves in the same commit that queues the change; a read asks it again |
| The price shown is not the price billed | One calculation; the difference is shown before the order is made |
| Two people make two orders of one request | One record for each request, kept by a key and a lock |
| Two people take the last one | A request holds nothing. The order's own booking decides, under its lock |
| Somebody floods it | Limits for each address, company and day; the staff process has a small queue of its own |
| Words of an outsider act as a command | Shown as plain text; the staff assistant treats them as told by an outsider |
| Personal data piles up | A request nobody answered is emptied after a time the company sets |

Each line about money, bookings, permissions or company separation gets a control in its slice.

**Before slice 5 opens anything:** what once held a cost is refused when a view is saved, but a rollback can bring
back a view that shows it, and going live does not ask again. Slice 5 must ask at each plan and leave it out.

## 7. Slices

| # | What a person sees at the end | Needs a yes? |
|---|---|---|
| **1** | In Customize: "Show outside", on any record type, checked and undone like every change. Nothing opens | no |
| **2** | "See it as an outsider": staff see their own records as the site would show them (built) | no |
| **3** | Pages made of parts, by hand or by the assistant, seen inside the application (built) | no |
| 4 | The price of a basket on given days, first for staff. Critical (money); the catalogue question first | no, unless it needs a new grant |
| 5 | The window, the two logins, opening and closing | **yes: new access** |
| 6 | The public site: pages, pictures, requests, "Make the order" (design: `OUTSIDE-1-SITE.md`) | **yes: strangers** |
| 7 | The portal: standing sign-in, own records, waiting for you | **yes: standing sign-in** |
| 8 | Paying with Stripe | **yes: provider, customer's own press** |
| 9 | Chat, then calls | **yes: provider, cost** |

For a company that signs in, a new kind of change stays shut until its own review opens it, so 1 to 3 show
in the demo only until then. 2 and 3 are built side by side and change nothing for outsiders. 7 needs only 5, so the portal does not wait
for the store. Migrations start at 4 or 5; a number is taken at the join.

## 8. What the owner decided (28 December 2026: "yes to all", to the advice given)

1. A stranger may see chosen things without signing in, **with limits**. Sending the basket asks for sign-up (6).
2. A request does not become a booking without a person of the company in the first version.
3. A customer may stay signed in and see all their own records, with a passkey, until closed.
4. A customer may start a payment for their own invoice, once Stripe is connected.
5. The site says only yes or no to "is it free", unless a company chooses to show the number.
6. **No sign-up before checkout** (added the same day: "dont require signup till checkout, till then let them
   explore and try using guest accounts"). Slice 6:
   - Looking needs no account and stores nothing. The first thing a stranger **keeps** (a line in the basket, dates,
     an answer in a form, a talk with the assistant) makes a **guest account** by itself: a random key in the
     browser, no name, no email, no question asked. So a robot that only reads pages makes none.
   - A guest can do everything up to sending: pick dates, ask if it is free and what it comes to, fill the basket,
     fill in forms, talk with the assistant, and come back to it in the same browser.
   - **Checkout is the only wall.** There they give a name and how to reach them, and make a sign-in. The basket and
     what they typed go along, once. Prices and dates are asked anew, and a difference is shown first.
   - A guest sees what everyone sees, never a customer's records, also when they type a known email. Whether an
     email is known is not told. A person of the company decides that somebody new is a customer it has already.
   - Limits for each guest, address and company; a guest account nobody used for 30 days is emptied. A guest holds no
     stock and makes no booking (2).
   - **Proving an email** needs the mail connection; a code by email then stands beside the passkey, for people whose device has
     none. What works until then: `OUTSIDE-1-SITE.md`, section 10.

7. **What checkout asks differs from company to company, and from one customer to the next** (added the same day: "id
   verification (maybe through stripe) credit card or picture or insurance etc, key is flexibility"). Slice 6:
   - **There is no checkout page with fixed steps.** What a guest sends becomes a request, a record type of the
     company's own, received as soon as it is sent; the site does no step of it, a person does (`OUTSIDE-1-SITE.md`, section 8). What a step needs is said today by one block for every
     record type (`guardMove`: a text or number given, a file or photo given, signed, a line, a credit limit), also
     as "when this, then that" (`when-then.ts`). **Checkout asks what the step that its form names needs and the sender can bring, and
     draws itself from it.** A company adds, changes or takes off a requirement in Customize, by hand or by the assistant.
   - **By the case:** "photo of the insurance only for machines over 50,000", "card only for a first order", "nothing
     for a customer on account". Conditions read the request, its lines and the customer.
   - **Not everything at once.** The same block stands on any later step: some things to send the request, others
     before the hand-over. The customer sees what is still open, in "Waiting for you".
   - **Once is enough.** What a customer gave before counts again while it is valid, so it belongs to the customer's
     record and is not asked for each order.
   - **Missing, each a new fact in `record-fact.ts`, so every step of every type can ask it, staff's too:** the need
     met on a *linked* record (the customer's insurance); still valid until a day (the last day of the hire);
     identity checked; a card kept; an amount or part paid; looked at and accepted by a person. *Read since:* one new fact answers
     all but the payment, for which `billsPaid` knows a share already and is widened (`OUTSIDE-1-SITE.md`, section 9).
   - **Outside services sit behind the fact, not in the page.** "Identity checked" is met by Stripe, by another
     service, or by a person who looked at the paper. "Card kept" comes with Stripe (slice 8). Until a service is
     connected, the company chooses the way by hand.
   - **We keep the answer, not the document,** where a service checks it: checked, by whom, when, until when. Where a
     photo of an ID or licence is kept, only named roles open it, and it goes after a time the company sets.
   - A need that cannot be met never fails silently: it says what is missing and offers "ask us". The server asks
     all of it again when the request is sent, whatever the page showed.
   - **For the owner, when we get there:** connecting an identity service, and what it costs for each check.

Still to be asked: which service answers calls (slice 9), the Stripe and mail accounts themselves, and the
moment a real site of a real company opens. Building behind a closed door needs none of these.

## 9. Not decided here

Several contacts of one customer with different rights, deposits, the terms a buyer accepts and the privacy
notice: a recommended standard for each now stands in `OUTSIDE-1-SITE.md`, section 13.

Web addresses of a company's own (a hosting step), several languages, search engines, delivery costs,
discount codes, returns by the customer, selling several companies on one site.

## 10. What the independent read changed

Before slice 1: which records are shown; tagged parts and an identity for each view; one kind of customer;
the claim that a cost or a note is refused, which was not true, is gone; hiding a field from a role no
longer blocks a customer's view. Before slice 4: the catalogue question. Before slice 5: the opener is asked
at every read, a grant of its own, "ask us" where a rule needs saved work, the cap on how many. Before slice
6: one record for each request, `documentGenerations` widened, email without a file.

**The read of slices 2 and 3** found two ways the preview told staff more than the application does (own
records in a type of all companies; a type seen only by a tick of a role), both closed with a test on a
database. Left for before outsiders use the pages: a choice this release does not know prints its ID, which
is right for staff and wrong for strangers; and one can look as one of the first 50 customers only.

**The read of pictures** found that who may make papers but not open files was told "no picture"; that a
broken connection could keep the one place for pictures; and that of two files one was chosen by chance. All
three are closed. Before outsiders see pictures: small copies, several places and a limit for each visitor,
for today one slow reader holds the place for up to 30 seconds and the others then see gaps.

## 11. Taking the shared page parts (read at `packet/PAGES-1` b5ff9de8b9; done at the join, once it is accepted)
The kinds `words`, `records` and `page` there have the same fields, limits, trimming and spelling as ours, so no stored page and no digest changes.
1. `outside-page-schema.ts` takes `outsidePartSchema(id)` and `partsStandOnce`; its own union, `OutsidePagePart`, `OUTSIDE_LAYOUTS` and
   `MAX_OUTSIDE_WORDS` go. The limits stay ours: 32 pages, 16 parts, 8 texts, 4,000 characters.
2. `outsidePartKey` becomes `pagePartKey` in `outside-page.ts` and in `outside-door.ts` (two places: what is signed).
3. `applyOutsidePage` uses `partsOfPageForm` and `pageFormWords`; its four sentences are the same there. The form uses `pageFormFields` and `pageTextChoices`.
4. `outsidePageProblem` and `outsidePartChoices` stay ours: only they know which view is for whom.
5. The control `texts` was added on both sides: it stands once, theirs, for it also knows `shown`.
**Proof:** a test writes the three kinds by hand and compares stored bytes and digests with those from before the move, so it does not use the shared file
as its own measure; a page for outside refuses `card`, `list`, `report`, `create` and `late`; a page of staff refuses `records`; a button of either leads
only to a page of its own side. Then the tests of the page, the door and the preview.
A trial merge (written nowhere) has 21 conflicts, most of them in lists of kinds, readers, exports and tests: keep both sides, then derive the generated files again.
