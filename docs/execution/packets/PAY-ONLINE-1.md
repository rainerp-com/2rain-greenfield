# PAY-ONLINE-1: a customer pays a paper online

Status: FINAL, waits for its read (design read at 21e42c27c1: REVISE, three musts and twenty rulings, all written in here; no second design read)
CI tier: pull request
Branch `packet/PAY-ONLINE-1` from packet/BANK-MATCH-1 at 1f70cd21c3. Critical: money, and a door to the internet. One migration, 0415 here (0442 was named; the stream refuses a gap). Everything closed.

**A company adds this by** making a connection of the kind "takes payments" and placing "Pay online" on a paper or page of its choice, **sees then** who paid what, the fee and the payout, **and without it** no paper speaks of paying online.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The button block, lists over a source, the fields of a printed or emailed paper, the connection of 0150. Yes, on types it made itself. No page, no new kind of change, no name of a service, a card or a paper in program or page.

## Where this stands (30 December): built whole, everything closed
Taken in: BANK-MATCH-1 slice 2 as accepted (3e98d7139e). Migration 0415.
**1a, asking and hearing.** The contract with two made-up services; links, payments, the wall of M1, the listener, the worker, ending a connection. 0117 is taken out whole, its page in the shell too; its two kinds of staff decision keep their rows, retired, for the decisions that name them. Buttons "Pay online" and "End the link", the list "Payments online", and beside any paper customers owe on: "Link to pay" and "Paid online, waits to be booked".
**1b, booking.** "Book it" on a row, and "Book what came online" for all that fit (up to 50, all or none). The payment is made, issued and used by the runner that pays any paper: it stood in the bank's engine and stands once now, in `paper-payment.ts`, for both. Nothing is asked where it fits its paper; money nobody here asked for asks whose it is. Behind the locks `pay_book_done` holds the payment of the books against the confirmed one: amount, currency, day, customer, the two lines of its entry, its paper, and that it was made in this press. Made void by hand, it waits again in the same transaction.
**3, what comes back.** The service names each return; "Take back what came back" takes them back one press each, the oldest first: off its papers, void, and what stayed booked anew on the same papers, in one transaction. The paper is open for just that amount. Money that went back before it was booked is booked first: its payout holds both.
**2, the payout.** The worker asks once a day, and sooner on a message, which payouts there were in the last week, and reads each with all its parts. The list "Payouts" says what arrives, what it is made of, and the first thing in the way. "Bring to the bank" is the deposit of 0199 with exactly these parts, read by the database; the match then ticks it by itself, says what the service kept, and books that on the company's account for differences, above its limit only for this deposit whole and only to the cent. Every row of the table in section 5 ends with 0.00 in undeposited funds, in a test.
**Ran on this tree:** `online-payments` 24 cases, `online-payment-pages` 12, `online-payment-book` 11, `online-payout` 10, `payment-door`, unit `payment-service` 17, and what the bank and the books had before: `bank-match`, `-papers`, `-pages`, `bank-reconciliation`, `money-to-bank`, `books-gaps-money`, `payment-run`, `ledger-entry-plans`, `step-posting-locks`, `posting-rule-mirror-guards`, `batch-271-joined`, `standing-authority`, `connection-core`, `staff-decision-registry`, `open-item-issue-apply`, `module-storage-transition`, `migrations`, the grants; both type checks. **Every unit and architecture file was run** on the text before its last change, the ending of a connection, and after it the seventeen files that change touches, but `test-lock-observability`: as root it starts the full matrix here.
**Red here and not from here:** three on containers in `dependency-boundaries` and one in `repository-hygiene` (this sandbox has no docker); and names of other lanes at the base: `role-shared-tables` (`bulk_job_records`), `record-names` (`record-with-lines.ts`), `g16-linked-reads-s2` (`file-row-records.ts`), `staff-review-kinds` (`declareBudget`), `unit-parts` (files of others without a time), and the time budget and packing of eight shards, none with a file of this packet.
**Controls:** nineteen, in `PAY-ONLINE-1.expected-red.json`; twenty-one of other lanes point at 0415 now, because their text is live there. All forty were seen red for their own reason, and green again.

**Ending a connection** closes its pages first, and then waits until the money it took is paid out: it opens nothing more, and asks only for its payouts and for what they name. It ends by itself after the last one. The owner may go on knowingly; `pay_connection_end_review` says before and after it which pages may still take money there, and which payments stay in undeposited funds, with how much. The older way to switch a connection off waits for the same.

**Not in this packet, by the note of 30 December**
- **The form that connects an account** (two keys) is a small piece of its own, once this and BANK-LINK-1 are joined. Until then `pay_connection_add`, `pay_connection_end` and its review stand with their tests and no button.
- **A general block is missing:** a printed paper or an email can show a value that an engine knows, whichever engine. "Link to pay" would be one use of it. Until then it is a column of any list.

**Limits, said plainly:** a payment whose amount needs somebody's yes first, or whose type needs a field the service does not tell, cannot be booked by these buttons, and "Pay online" says so for the second before anything is asked. A payout of exactly nothing cannot be voided. Payments with no payout after some days, and payouts with no line of the bank, are seen in their two lists ("Paid out on" is empty; "It is not matched yet") and not in one. `cardCollections` in the design language stays readable and offers nothing.
**For the joiner:** whole texts stand again in 0415 of `ledger_entry_planned` (0414; CURRENCY-1 has one too), `bank_match_make`, `bank_receipt_void_guard` (0413), `bank_apply_deposit`, `bank_deposit_candidates` (0211), `connection_secret_read` (0150), `staff_decision_registration` (0092). Each differs by the lines its comment names.

## For the owner's list: nothing below is taken as given
1. **One address open to the internet, new:** where a payment service tells us that something was paid. Signed messages only, always the same answer, shows nothing; a program of its own. *Closed: no program is started, there is no address.*
2. **Calls outward, new:** to open a payment page, ask what became of it, close it, read payouts. *Closed: live calls are refused, as today.*
3. **One database login in place of two.** `north_star_pay_listener` keeps messages and reads nothing of yours. `north_star_card_settlement`, which could book by itself, goes, and so does `north_star_card_verifier`.
4. **The background program for connections** (`north_star_connector_worker`) gets the work of item 2 and may open the calling key of such connections.
5. **The sign-in program** (`north_star_identity`) may read one more yes-or-no: whether a kind of decision is retired.
6. **One new right, "ask for payment online",** off for everybody; the older rights to collect by card (`card_collect`, `card_merchant_enable`) go.
7. **Functions for signed-in people** (`north_star_runtime`): ask for or end a payment link; book what came; take back what went back; bring a payout to the bank (by the right to deposit that exists). Two new lists: payments and payouts.
8. **Five tables or fewer** that no login reaches.
9. **Changed for everybody who banks money** (slices 2 and 3): a deposit can carry what the service kept back, and that amount passes the limit for differences; a deposit can hold money given back and come out negative, only for a confirmed payout; a banked payment can be voided only when the service confirmed that it went back.
10. **Stays impossible:** we move no money and give none back; no card or bank number reaches us; nothing is booked without a person, and a robot is refused where one books.

**Each needs a yes of its own later:** choosing a service, its contract, account and keys; the address and the program; opening it to signed-in people; booking by itself. **For the accountant:** whether tax hides in a service's fee. Until then the fee is booked whole as a cost, and the page says so. The exact list of functions stands in section 10, as they are built.

## 1. First: the one place
`card_apply_capture` and `card_book` go. A payment that came is booked by the same three acts a person has: make the payment, issue it, use it on its paper (`#apply`), in one transaction, by the runner slice 2 of BANK-MATCH-1 uses for a line. What fits is found by its `payingShapes`: any released payment that can be used on that type of paper and that a press can fill in whole; there it posts on a bank account, here on **undeposited funds**, so the role becomes an argument. I merge that slice when it is accepted; until then nothing here depends on its text but this helper.
**Changed in `open_item_*`: nothing.** The settlement row of CURRENCY-1 is written inside `#apply` and so comes by itself. The draft that 0117 made before anybody paid is gone: a payment exists only when money came. `cardCollections` in the language stays readable and offers nothing (no change could ever add it).

## 2. A person asks, the customer pays
**The act "Pay online"** in `step-catalog.ts`, for a button on any type whose papers can be owed to the company. It asks how much: all that is left (filled in), or a part; and until when (the button's days, 30). Before the yes: "Ada Moss can pay 200.00 CAD of INV-000012 online until 29 January. 500.00 is open. Whoever has the link can pay it." **What may still be asked (M1)** is worked out under the paper's lock: what is left, minus every link the service has not confirmed as closed and unpaid, minus every payment that came for this paper and is not booked or answered. The paper says it: "500.00 came online on 3 May and waits to be booked".
**The link is the address of the service's own page.** We show no page to a stranger. It is a value of the paper ("Link to pay"), for its page, a list, a printed paper, an email or the customer's own page, where the company puts it. No value: the line is not there.
**Currency** is the paper's own, if the connection says it pays that one out unchanged. Whether the books take it is asked of the ledger before the link is made. What `#apply` would refuse is refused before money is asked for.
**The worker ends a link by itself** when less is left than it asks, or the customer, the currency or the stage changed; not for a changed note. If somebody was quicker, section 4.

## 3. The contract of a service
**The calls, as built:** open a page, find it by our key, ask one page, ask one payment (with each return of it), end a page, list the payouts since a day, ask one payout with all its parts. As first designed: `open(amount, currency, words, key, until) → page, reference`; `find(reference or key) → state, amount, currency, account, trial or real`; `end(reference) → closed and unpaid, already paid, not known`; `payouts(since)`. **Messages** say paid, came back, payout or other. Listener, worker and functions know only this. A service is a **declaration**: its hosts and calls as `connector-transport.ts` has them, how it signs, which field means what. No code asks which service it is; two made-up ones that name and sign differently prove it.
**A message only says "ask" (M2).** Nothing can be booked, and no payout brought to the bank, before the worker asked the service itself and reference, amount, currency, state and account agree. No answer yet: "The service has not confirmed this yet". They differ: it waits for a person. **The worker asks without a message too:** each open link once a day and on its last day, and the payouts of the last days; what it finds goes the same way in, behind the same once-only wall. "Already paid" as the answer to an end is a payment that came.
**Paused:** no new link; ending, asking and hearing go on. **Ended:** its links are closed first; it is over, and its keys go, only when each is confirmed closed or paid. If the service cannot be reached the page says how many pages may be open there and for how much, and the owner may go on knowingly.
**Kept:** the fixed fields in `connection_inbox` of 0150 (once by connection and message number; `connection_inbox_conflicts` for the same number with other content). No name, address or number of a card; free words of the service are never kept; the reason of a return is from a closed list. A trial payment is never offered on a real connection.
**Keys:** two, each opened by one login: the signing key by the listener, the calling key by the worker. A new key ends the old one at once. The page's address must be on a declared host, over https; else it is refused and never shown.

## 4. Each message has one answer
| What comes | Answer |
|---|---|
| wrong or no signature, sent more than five minutes ago or ahead, too long | refused before a field is read; counted by minute, only for an address that exists; the same words for every address |
| too many in a minute | "come again", never "kept" |
| the same twice | "kept"; nothing a second time (unique: connection and message; and connection and payment) |
| the same number, other content | the first stands; the second waits: "The service sent two different messages with one number" |
| return or payout before its payment | kept; the worker asks the service for the payment |
| late, after the link ended | the money is real: booked if it still fits, on the day it was paid |
| its month is closed | the first open day is offered; the day it was paid stays shown |
| paper paid, voided, or less is left than was paid | waits: "500.00 came for INV-000012, 300.00 is open" |
| another amount or currency than the link | waits |
| an unknown reference | waits; a person names the customer, it is never guessed |
| a second payment on one link | waits, also if it would fit: "This link was paid twice"; ticking all does not take it |
| anything else the service says of a payment | waits |

**Waits for a person by name:** who made the link; if they may no longer do it, who made the connection. **Every confirmed payment gets booked (M3); the only questions are** which customer, on the paper as far as it goes or left open, and on which day. "I give it back at the service" books it too, as open money of the customer; the signed return voids it. Another paper of the same customer is the ordinary use of an open payment.
**Booked for the wrong customer:** a payment not yet brought to the bank may be voided by whoever may void; its message waits again in the same transaction. After that only a confirmed return voids it (`pay_void_guard`).

## 5. The fee and the payout (slice 2)
**The payment is booked whole:** 500.00 to undeposited funds, the invoice is paid. The fee is shown, not booked. **"Bring to the bank"** on a row of "Payouts" is the deposit of 0199 with exactly its parts, on the account a person chose; it asks the right to deposit that exists. Then "Match with the books": line 485.20, entry 500.00, difference 14.80, on the account the company named; no account named is said before the deposit. The match passes the bank's limit only for that deposit whole, and only when the difference is what the confirmed payout's own row says, to the cent.
**Every part of a payout has an entry (M3).** Undeposited funds end at 0.00 in each row:

| Case | Answer |
|---|---|
| 500.00, 200.00, 800.00 with fees 14.80, 6.10, 23.20 | entry 1,500.00, line 1,455.90, difference 44.10 |
| booked or taken back later than the payout's day | the deposit's day is the later of the payout's and the newest of its entries; if the match would refuse that day, it is said before the deposit |
| taken back before its payout was brought | the line of the voided payment and its opposite both count: +500.00, -500.00 |
| 200.00 of 500.00 given back | one act: void 500.00, book 300.00 on the same paper, both tied to this return |
| more given back than paid: +200.00, -500.00 | the entry the other way, bank -300.00, only from a confirmed payout; a sum of 0.00 makes no entry and closes the parts |
| a cost of no payment (a monthly charge, a dispute) | a third kind of part, "charge"; money held back is no charge: the payout waits and says so |
| gross, fees and net do not agree; another currency | waits: "The service says 1,455.90, its parts come to 1,460.00." |

The deposit form leaves online payments out: "comes with a payout". Payments with no payout after the company's days, and payouts with no bank line, are one list.

## 6. A payment that comes back (slice 3)
**"Take back what came back"**: off its papers and voided in one transaction, on the day of the press, by BANK-MATCH-1's undo of a payment. The paper is open again. After its payout the deposit stands; `bank_receipt_void_guard` lets pass only the payment a confirmed return names, for its amount, once. The next payout carries the return as a minus.

## 7. Who books, and the tie
**A person**, one or all ticked that fit; never a robot. Booking by itself is left out. `pay_book_done` compares customer, paper, amount, currency, day and account of the payment with the confirmed message and trusts nothing the caller says; put in two (on the paper, the rest open) it is still one payment. **Locks:** the message's row, then customer, papers, company as BANK-MATCH-1. `pay_link_open` reads links and messages behind the paper's lock and locks none.

## 8. What a stranger with the link, and a forged message, could do
**With the link** (a mail passed on, a paper in the bin): see on the service's page what that page shows, which is the company's name, the paper's number and the amount asked, and pay it. Not the customer's name, lines, other papers or what is left; not change the amount; not learn from us whether it was paid, because our door says nothing about papers. The link is the service's random address, no number to count up; it ends by day, by a person, and when the paper is settled. A stolen card used there comes back as a dispute: section 6.
**A forged message** does nothing without the key: the bytes are measured, then the signature is compared in constant time, and only then are they read. An old one played again is too old, or was kept already. One company's key signs nothing for another: the key belongs to the address, and the company is taken from the connection, never from the message. **With a stolen signing key** somebody can only make us ask the service, which then says no: nothing is offered. The owner puts in a new key and the old one ends at once. **Flooding:** size, a limit a minute, one short transaction; the listener is a process of its own.
**A person inside** can ask for payment only on papers they may open, and cannot say that money came: only a signed message can.

## 9. Changes, companies, cost, tests, slices
**Design changes** between asking and paying: the paper is looked up by its type and ID in the release of the day; if no payment fits it any more, it waits. **Button taken off:** open links end, lists and history stay. **Companies:** every row and key carries the company; one company's connection, link or list does not exist for another.
**Cost:** a message is one insert; lists read by company and day with an index, 10,000 payments in under a second, measured.
**Tests, on a made-up type** ("Berth fee") beside an invoice: 500.00 and 485.20; 200.00 and the rest later; a payout of three with one fee on one line; a return before and after its payout; every row of section 4; two people booking one message; a second company; a company that added nothing has the same screens to the byte; added, changed and taken off in Customize, by hand and by the assistant. **Controls:** paid and unbooked refuses a second request; a well-signed message the service does not confirm is never offered; signature, once only by message and by payment, amount above what is left, company, void without a return, told fee off by a cent, the key of another connection.
**Slices:** (1a) contract, declarations, stand-ins, listener, worker, asking and ending a link, 0117 taken out; (1b) booking by a person; (2) payout and fee; (3) what comes back. 1b, 2 and 3 were built on BANK-MATCH-1's slice 2, as accepted.
**Left out:** booking by itself, a return withdrawn as a kind of its own, the event "a payment waits", an extra day for an old key, paying several papers at once, a customer's page of ours, saved cards, paying again by itself, the real service, giving money back from here.

## 10. Functions, as built
| Login | Functions | In plain words |
|---|---|---|
| `north_star_runtime` | `pay_connection_add`, `pay_connection_end`, `pay_connection_end_review` (right to configure connections, as 0150) | fill in a connection, a draft until the owner's signed yes; end it |
| | `pay_book_review`, `pay_book_fitting`, `pay_book_hold`, `pay_book_done`; `pay_return_review`, `pay_return_hold`, `pay_return_plan`, `pay_return_done` (right `payment_ask`; the payment itself by the rights that make, issue, use and void one) | what came and what it is compared with; the locks of a press; what went back |
| | `pay_payout_review` (right `payment_ask`), `pay_told_kept` (right of the bank's lines) | a payout as it can be brought; which open entries are payouts, and what was kept of each |
| | `pay_link_review`, `pay_link_open`, `pay_link_end`, `pay_link_told`, `pay_link_did` (right `payment_ask`, the paper's own read, the company) | what can be asked, asking, ending, how one stands, what a form did already |
| `north_star_module_runtime` | `pay_source_payments`, `pay_source_payouts` (right `payment_ask`), `pay_source_papers` | the two lists; and beside each paper its link and what came. The last asks no right itself: it gives the reading login every paper's link of that company, and the list keeps what this person may open |
| `north_star_pay_listener` | `pay_listen_key`, `pay_message_put`, `pay_message_refused` | the key of one address; keep a message; count a false one |
| `north_star_connector_worker` | `pay_work_next`, `pay_work_told` | one question to the service, one answer, under a ticket used once |

**Narrower:** `connection_secret_read` no longer gives the worker the signing key. **Five tables no login reaches:** `pay_links`, `pay_payments`, `pay_payouts`, `pay_payout_parts`, `pay_knocks`; the messages lie in `connection_inbox`. **Two columns more** on `connections`, one on `staff_decision_kinds`, one on `bank_deposits` (which payout), whose total and items may be below zero, and whose entry may be missing, only for a payout. **Two triggers** on what an open item posted: a void lets the payment wait again, and a banked one is void only by its own act.
**Decided here:** a connection ended knowingly while the service was away: its open link counts until its last day, for nobody can be asked any more. More than 240 messages a minute: "come again". A trial or another account on the page: it is closed at once and its address is never shown.
