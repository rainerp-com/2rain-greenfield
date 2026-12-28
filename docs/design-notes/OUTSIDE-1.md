# OUTSIDE-1 · One design for the webstore and the customer portal

Status: DESIGN, 28 December 2026. Written on `origin/main` 8cbfe2c74a. Slice 1 is being built; nothing
here is open to anybody outside. Owner, 28 December: "design both as one"; Stripe takes cards, later;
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
| The right to share | The owner's seat has it since `0233`. A role has it only for sent papers (`0379`) |
| A stranger reads something | No way in. Every outside read runs under the person who sent the link, and a stranger has none |
| Is it free on these days? | Yes, for units and for kinds, without a saved order (`0352`), for a signed-in reader |
| What does this basket cost? | No. A price-list answer has no read of its own; a rental price needs a saved record |
| An order with its lines at once | No. One create for each line; no block takes a basket |
| Pictures | Kept, checked and shown to staff only. No small size, no public address |
| Card payment | One saved invoice, prepared by staff, against a stand-in |
| Email | An outbox and a yes; the sender is a stand-in |
| An assistant for outsiders | None. The assistant works for signed-in staff who may change the application |

## 3. The five rules

1. **Nothing is outside until a person opens it.** Approving a design shows nobody anything. A named
   person, who may share those fields, opens the site with their passkey. It closes when they or the owner
   close it, or when they lose the right.
2. **A stranger never reads the company's records.** They read a **window**: a copy holding only the chosen
   fields of the chosen records. The login of the public site can read that copy and nothing else. A
   mistake in a page then cannot show a cost, a note or another customer.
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
| **Show outside** `declareOutsideView` | This record type, to everyone or to the customer it belongs to: these fields, these stages | new, **slice 1** |
| **Outside page** `declareOutsidePage` | A page: its address, title and parts, in order | new |
| **Ask outside** `declareOutsideForm` | What an outsider fills in, and which record a person makes from it | new |
| **Look** `declareCompanyLook` | Colours, corners, light or dark, also for the site | widened, after PR 379 |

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
order" is an entry of the step catalogue, so it is an ordinary button.

## 5. The engines

**Outside access.** Two database logins without a table right: `north_star_visitor` and
`north_star_customer`. Each may run its own few functions. The staff login is never used outside. The
store has an address of its own, apart from the one where passkeys live, so a fault in a shop page cannot
touch a sign-in. A basket goes over to the sign-in by a code that works once.

**The window.** Tables that hold copies only. When a shown record changes, a worker writes the copy anew
with the opener's rights of that moment. A field they may no longer share leaves the window. Each copy has
an identity of its own; the record's never goes out. If the worker stops, the window keeps its age, and
past a limit the page says "ask us" in place of a price.

**Three questions with a live answer**, asked by the site of a small process on the company's side, which
answers these three and nothing else:

1. *Is it free?* The answer is yes or no, or how many if the company chose to say so. Never who has it.
2. *What does this basket come to?* New: lines of item, how many, from, until; back come the price of each,
   the total and the currency. It is the calculation that bills real time, so a quote and an invoice cannot
   differ. Tax is said as "worked out on the order" until the accountant's rates answer it. **Staff use the
   same read on a quote.** It is a general engine read, not a store feature.
3. *Take this request.* It writes one row with a key, so pressing twice sends once.

**Requests.** A row keeps what was asked, the price shown and when, and how to reach the person. "Make the
order" makes the record and all its lines in one go or not at all, checks price and dates anew, and shows
the difference first. This also closes the "order with its lines" gap for staff.

**Payment.** The hosted card part keeps its shape; Stripe becomes a second provider behind it. Card
numbers never reach us. New is that a customer starts it, with their own passkey over company, record and
amount. A stranger pays only for a request the company accepted.

**Email.** Three senders behind `MailSender`: Outlook, Gmail, Titan. The first two by signing in at
Microsoft or Google, Titan as a mail server with a password kept in the vault. A piece of its own
(MAIL-CONNECT-1), because invoices and reminders need it too.

**The assistant.** It has the tools a page has: look in the window, ask the three questions, fill the
basket, take a message. It has no staff tool, reads no record, and knows a customer's orders only once they
signed in. It says it is an AI. It fills in; **the person presses**. Each company has a spending limit and a
switch. The same tools serve chat, then a call in the browser, then a phone number. A caller's number is
never proof of who they are: on the phone it sends a link.

## 6. What could go silently wrong

| Danger | What stops it |
|---|---|
| A cost or a note is shown | Refused in the design; only chosen fields are copied; the login has no other table |
| A hidden field comes out by another way | A field kept from a role cannot be put in a view: `role-reads.ts` refuses a place it does not know |
| Customer A sees B's order | The link to the customer is asked in the database at each read, never sent by the page |
| A new stage shows by itself | Stages are chosen one by one; a new one is not shown |
| A merged, archived or moved record stays | The copy leaves in the same commit that queues the change; a read asks it again |
| The price shown is not the price billed | One calculation; the difference is shown before the order is made |
| Two people take the last one | A request holds nothing. The order's own booking decides, under its lock |
| Somebody floods it | Limits for each address, company and day; the staff process has a small queue of its own |
| Words of an outsider act as a command | Shown as plain text; the staff assistant treats them as told by an outsider |
| Personal data piles up | A request nobody answered is emptied after a time the company sets |

Each line about money, bookings, permissions or company separation gets a control in its slice.

## 7. Slices

| # | What a person sees at the end | Needs a yes? |
|---|---|---|
| **1** | In Customize: "Show outside", on any record type, checked and undone like every change. Nothing opens | no |
| 2 | "See it as an outsider": staff see their own records as the site would show them | no |
| 3 | Pages made of parts, by hand or by the assistant, seen inside the application | no |
| 4 | The price of a basket on given days, first for staff | no |
| 5 | The window, the two logins, opening and closing | **yes: new access** |
| 6 | The public site: pages, pictures, requests, "Make the order" | **yes: strangers** |
| 7 | The portal: standing sign-in, own records, waiting for you | **yes: standing sign-in** |
| 8 | Paying with Stripe | **yes: provider, customer's own press** |
| 9 | Chat, then calls | **yes: provider, cost** |

2 to 4 are built side by side and change nothing for outsiders. 7 needs only 5, so the portal does not wait
for the store. Migrations start at 4 or 5; a number is taken at the join.

## 8. Questions for the owner, with what I advise

1. **May a stranger see chosen things and send a request without signing in?** Yes, with limits.
2. **May a request become a booking without a person of the company?** Later, for each record type, off until
   the company turns it on. First version: a person presses.
3. **May a customer stay signed in and see all their own records?** Yes, with a passkey, until closed.
4. **May a customer start a payment?** Yes, for their own invoice.
5. **Does the site say how many are free?** Only yes or no, unless the company chooses the number.
6. **Which service answers calls?** Not needed before slice 9.

Slices 1 to 4 need none of these answers.

## 9. Not decided here

Web addresses of a company's own (a hosting step), several languages, search engines, delivery costs,
discount codes, returns by the customer, selling several companies on one site.
