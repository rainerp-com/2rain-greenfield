# PAY-ONLINE-1: a customer pays a paper online

Status: DESIGN (nothing is built; waits for one read by a note)
CI tier: pull request
Branch `packet/PAY-ONLINE-1` from packet/BANK-MATCH-1 at 1f70cd21c3. Critical: money, and a door to the internet. Migration 0442 (provisional). Everything closed.

**A company adds this by** making a connection of the kind "takes payments" and placing "Pay online" on a paper or page of its choice, **sees then** who paid what, the fee and the payout, **and without it** no paper speaks of paying online.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The button block, lists over a source, the fields of a printed or emailed paper, the connection of 0150. Yes, on types it made itself. No page, no new kind of change, no name of a service, a card or a paper in program or page.

## For the owner's list: nothing below is taken as given
| Function or login | Login | Does | Asks inside | In plain words |
|---|---|---|---|---|
| login `north_star_card_verifier` becomes `north_star_pay_listener` | itself | | no table; the three functions below | The process that hears the service. It cannot read a paper, a customer or the books. |
| login `north_star_card_settlement` | | **goes away** | | Nothing books behind the program's back any more. |
| `pay_listen_key(address)` | listener | reads | connection is of this kind and on | The sealed key that checks the signature of this one connection. |
| `pay_message_put(address, …)` | listener | writes | the same; size; at most so many a minute | Keeps one checked message, once. It answers "kept", never what became of it. |
| `pay_message_refused(address, code)` | listener | writes a count | closed list of codes | The company sees that forged ones knock. |
| `pay_link_open`, `pay_link_end` | `north_star_runtime` | writes | right "ask for payment online", the paper's read, the company | A person asks for a payment, or ends the link. |
| `pay_link_next`, `pay_link_told` | `north_star_connector_worker` | reads, writes | live connection; the ticket of that one attempt | The worker has the service open or close its page. |
| `pay_book_hold`, `pay_book_done` | `north_star_runtime` | locks; writes what a message became | right to make, issue and use that payment, asked by their own acts; the used-up grants of this very transaction | Ties one message to one payment, once. |
| `pay_answer` | `north_star_runtime` | writes | the same right, a reason | A person says what becomes of one that waits. |
| `pay_source_payments`, `pay_source_payouts` | `north_star_module_runtime` | reads | the right above; each paper only to who may open it | The two lists. |

**Right new to people:** "ask for payment online" takes the place of 0117's `card_collect`; off for everybody. Making the connection stays the owner's signed decision (0150). **Tables no login reaches:** `pay_links`, `pay_link_attempts`, `pay_messages`, `pay_payments`, `pay_payouts`, `pay_payout_parts`. All `card_*` tables, functions and triggers of 0117 go in the same migration (ADR-0066: no tenant has a row).

## 1. First: the one place
`card_apply_capture` and `card_book` go. A payment that came is booked by the same three acts a person has: make the payment, issue it, use it on its paper (`#apply`), in one transaction, by the runner slice 2 of BANK-MATCH-1 uses for a line. What fits is found by its `payingShapes`: any released payment that can be used on that type of paper and that a press can fill in whole; there it posts on a bank account, here on **undeposited funds**, so the role becomes an argument. I merge that slice when it is accepted; until then nothing here depends on its text but this helper.
**Changed in `open_item_*`: nothing.** The settlement row of CURRENCY-1 is written inside `#apply` and so comes by itself. The draft that 0117 made before anybody paid is gone: a payment exists only when money came. `cardCollections` in the language stays readable and offers nothing (no change could ever add it).

## 2. A person asks, the customer pays
**The act "Pay online"** in `step-catalog.ts`, for a button on any type whose papers can be owed to the company. It asks how much: all that is left (filled in), or a part; and until when (the button's days, 30). Before the yes: "Ada Moss can pay 200.00 CAD of INV-000012 online until 29 January. 500.00 is open. Whoever has the link can pay it." The links of a paper that are open never come to more than is left; the paper's lock decides between two people.
**The link is the address of the service's own page.** We show no page to a stranger. It is a value of the paper ("Link to pay"), for its page, a list, a printed paper, an email or the customer's own page, where the company puts it. No value: the line is not there.
**Currency** is the paper's own. Whether the books take it is asked of the ledger before the link is made (the same preview Issue shows), never known here. A paper that carries a rate, due parts or a share of tax: as `#apply` answers on that day; refused before money is asked for.
**The paper changes, is paid or voided:** the worker ends the link at the service. If somebody was quicker, section 4.

## 3. The contract of a service (`packages/domain/src/online-payment/contract.ts`)
Four calls and one reader: `open(amount, currency, words, key, until) → page, reference`; `find(key)`, after an answer that was lost; `end(reference)`; `check(headers, bytes, key, now) → message or refusal`. A message is one of: **paid** (reference, amount, currency, moment, fee if known), **came back** (reference of the payment, its own reference, amount, why: given back or disputed), **return withdrawn**, **payout** (reference, day, currency, net, and for each payment or return: gross and fee), **other** (kept as a digest, does nothing). Only these fields are stored, and the digest of the bytes: no name, no address, no card or bank number. The adapter has a fixed list of fields; a value that looks like a card number refuses the whole message.
**The stand-in** implements all of it in the tests, with a page on 127.0.0.1. A real adapter goes through `connector-transport.ts`, which refuses a live call as today; none is written. Keys are sealed as in 0150; the listener gets a sealing key of its own, so it can open no other connection.

## 4. Each message has one answer
| What comes | Answer |
|---|---|
| wrong or no signature, older than five minutes, too long | refused before a field is read; counted; same words for every address, also one that does not exist |
| the same twice | "kept"; nothing a second time (unique: connection and message; and connection and payment) |
| the same number, other content | the first stands; the second waits: "The service sent two different messages with one number" |
| return or payout before its payment | kept, tried again when the payment comes; after two days it waits for a person |
| late, after the link ended | the money is real: booked if it still fits, on the day it was paid |
| its month is closed | waits: "Paid on 30 April; the books are closed through that day" |
| paper paid, voided, or less is left than was paid | waits: "500.00 came for INV-000012, 300.00 is open" |
| another amount or currency than the link; an unknown reference | waits |
| return withdrawn; part of a payment came back | waits; a person books it with the acts there are |

**Waits for a person by name:** who made the link; if they may no longer do it, who made the connection. The row says why and offers: use it on the paper as far as it goes and leave the rest open for this customer; keep all of it open for this customer; another paper of the same customer; "I give it back at the service" (stays in the list until the return is heard). An engine fact "a payment waits" lets a company's own workflow tell somebody.

## 5. The fee and the payout: parts of the bank
**The payment is booked whole:** 500.00 to undeposited funds, the invoice is paid. The fee the service names is shown, not booked. **A payout** is a row in "Payouts" with its payments. Its act "Bring to the bank" is the deposit of 0199 with exactly these payments, on the account a person chose and the payout's day: one entry of 500.00. Then "Match with the books": line 485.20, entry 500.00, difference 14.80, booked by BANK-MATCH-1 on the account the company named. Nothing here writes a fee.
**One thing asked of the bank, for the read:** its limit on differences is meant for cents. A deposit may carry **what the bank will keep** (`bank_deposits.told_less`, written only by this act from the signed payout). A match of that deposit whose difference is that amount to the cent passes the limit; any other is held to it. Changed: `bank_apply_deposit`, `bank_match_make`, and the words before the yes.
**The gross and fees do not come to the net:** no deposit; "The service says 1,455.90, its parts come to 1,460.00."

## 6. A payment that comes back
**Act "Take back what came back"**: the payment comes off its papers and is voided, in one transaction, on the day of the press, by the plan BANK-MATCH-1 has for undoing a payment (its class c). The paper is open again with what was owed. By hand such a payment is taken off a paper as any other, but voided only with a signed return: money that is at the service cannot be made to vanish (`pay_void_guard`, in place of `card_funding_guard`).
**After its payout** the deposit stands, for the bank did get it. `bank_receipt_void_guard` refuses a void there today (`bank.receiptDeposited`); it will let one pass that names a signed return and is dated on or after the deposit. The opposite entry leaves undeposited funds 500.00 short until the next payout, which carries the return as a minus; `bank_apply_deposit` and `bank_deposit_items` (today `amount > 0`) learn to take such a line, and only one a signed payout names. A payout whose returns are more than its payments is no deposit: it waits. **Second thing asked of the bank.** The fee of a dispute is part of that payout's fees.

## 7. Who books
**Slice 1: a person**, from the list, one or all ticked that fit; the grants, rights and proofs are those of any payment. **By itself, last and closed:** the same act in a run of the AI as a signed-in person, with that person's live rights, as BANK-MATCH-1's slice 2 books by itself; the act asks all of section 4 again behind its locks. No kind of work is registered and nothing starts it. **Not by a robot of 0245:** a payment's grant needs a person's name, and 0245 refuses a robot's row that carries one (`standing.needsAPerson`). So while nobody presses and nothing is opened, messages wait in the list and nothing is lost. **For the read:** is that enough, or does the owner want payments booked with nobody there? That would be a ruling of its own.

## 8. What a stranger with the link, and a forged message, could do
**With the link** (a mail passed on, a paper in the bin): see on the service's page what that page shows, which is the company's name, the paper's number and the amount asked, and pay it. Not the customer's name, lines, other papers or what is left; not change the amount; not learn from us whether it was paid, because our door says nothing about papers. The link is the service's random address, no number to count up; it ends by day, by a person, and when the paper is settled. A stolen card used there comes back as a dispute: section 6.
**A forged message** does nothing without the key: the bytes are measured, then the signature is compared in constant time, and only then are they read. An old one played again is too old, or was kept already. One company's key signs nothing for another: the key belongs to the address, and the company is taken from the connection, never from the message. **With a stolen key** somebody can claim payments of links that are open, up to their amounts, and claim returns; they can move no money, and see nothing. The payout and the bank line then do not come, and the list shows payments with no payout after the days the company allows. The owner puts in a new key; the old one ends at once or after a day. **Flooding:** size, a limit a minute, one short transaction; the listener is a process of its own.
**A person inside** can ask for payment only on papers they may open, and cannot say that money came: only a signed message can.

## 9. Changes, companies, cost, tests, slices
**Design changes** between asking and paying: the paper is looked up by its type and ID in the release of the day; if no payment fits it any more, it waits. **Button taken off:** open links end, lists and history stay. **Connection paused or ended:** no new link; messages of old links are still heard until its key is taken away. **Companies:** every row and key carries the company; one company's connection, link or list does not exist for another.
**Cost:** a message is one insert; lists read by company and day with an index, 10,000 payments in under a second, measured.
**Tests, on a made-up type** ("Berth fee") beside an invoice: 500.00 and 485.20; 200.00 and the rest later; a payout of three with one fee on one line; a return before and after its payout; every row of section 4; two people booking one message; a second company; a company that added nothing has the same screens to the byte; added, changed and taken off in Customize, by hand and by the assistant. **Controls:** signature, once only by message and by payment, amount above what is left, company, void without a return, told fee off by a cent, the key of another connection.
**Slices, each lands whole:** (1) contract, stand-in, connection, link, listener, booking by a person, 0117 taken out; (2) payout and fee; (3) what comes back; by itself, closed.
**Left out:** paying several papers at once, a customer's page of ours, saved cards, paying again by itself, the real service, giving money back from here.
