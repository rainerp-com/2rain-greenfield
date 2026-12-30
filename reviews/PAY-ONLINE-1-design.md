Verdict: REVISE
21e42c27c15b94f19ed976d674faaa58580d6b3d

Read: `PAY-ONLINE-1.md` at this commit, against 0117, 0150, 0153, 0199, 0211, 0245 and 0413 there, and BANK-MATCH-1 at its newest text. Git only, nothing run.

**Build on now; no second read of the design.** Put the three cures and the rulings into the text and go on. The code read asks for them one by one.

RULE ZERO: held. Any type whose papers can be owed to the company, own types too; no page of ours; no service, card or paper by name. Right as they stand: booking by the ordinary acts, a payment that exists only when money came, no page shown to a stranger, no number of a card anywhere, the company taken from the address and never from the message, nothing booked without a person.

# Musts

**M1. Money that came and is not booked yet is not counted, so a customer can be asked twice.**
In slice 1 a person books. Until then the link is used, no longer "open", and the paper still says 500.00. Section 2 counts only open links against what is left. So: invoice 500.00, link 500.00, paid at night; in the morning a second person asks for 500.00 again and the customer pays again. 0117 stops this today (`card_unresolved_invoice`: no second link while one is unbooked or in review); that wall goes with the tables.
*Cure:* under the paper's lock, what may still be asked = what is left, minus every link that the service has not confirmed as closed and unpaid, minus every payment that came for this paper and is not booked or answered. The paper shows it: "500.00 came online on 3 May and waits to be booked", as a value a list or a reminder can use.
*Test and control:* paid and unbooked, a second request is refused with that sentence; a link we ended but the service has not confirmed still counts.

**M2. One signed message is taken as proof, and a message that never comes is never missed.**
The service is asked only after a lost answer to `open`. (a) With a stolen signing key, payments can be invented that a person then books; section 8 says so itself. (b) If our listener is down, or a service repeats an old message with its first time on it, "older than five minutes" refuses it for good: the customer paid, and we never know. (c) `end` has no answer for "too late, it was paid". (d) The function table hears a connection only while it is on; section 9 hears it also when paused or ended. `connection_inbound_target` (0150) knows only `active`, and a revoked connection gives no key. A page still open there could take money nobody hears of.
*Cure:*
1. A message only says "ask". Before a payment or a return can be booked, or a payout brought to the bank, the worker asks the service itself (`find`), and reference, amount, currency, state and account must agree. No answer yet: "The service has not confirmed this yet". They differ: it waits for a person.
2. The worker also asks without a message: each link not yet closed once a day, each link on its last day, and the payouts of the last days. What it finds goes the same way in, under the same once-only wall.
3. `end` answers one of: closed and unpaid, already paid, not known. "Already paid" is a payment that came.
4. Paused: no new link, but ending, asking and hearing go on. Ending the connection first closes its links; it is ended, and its keys go, only when each is confirmed closed or paid. If the service cannot be reached, the page says how many pages may still be open there and for how much, and the owner may go on knowingly.
*Test and control:* no message at all, still found; a well-signed message the service does not confirm is never offered; a payment during the end of a connection is kept.

**M3. A payout can be brought to the bank only when each of its parts has an entry, and several of the design's own answers leave one without.** One such part holds up the whole payout and its bank line. Checked in `bank_apply_deposit` (0211) and `bank_match_make` (0413).

| Case | What happens as written | Cure |
|---|---|---|
| "I give it back at the service" books nothing. 500.00 came on 3 May, the payout of 5 May holds it, the return comes on 9 May | The first payout says 500.00, the books have nothing | That answer also books the payment, as open money of this customer; the signed return voids it. **Every confirmed payment gets booked; the only questions are for whom and on what** |
| An unknown reference | No customer, so none of the four answers fits | One more answer: a person names the customer. Never guessed |
| Booked or taken back later than the payout's day | `bank.depositBeforeReceipt` | The deposit's day is the later of the payout's day and the newest of its entries. If the match then refuses for the days allowed (`bank.entryAfterPeriod`), say so before the deposit, not after |
| Its month is closed | "Waits", with no way out | Offer the first open day; the day it was paid stays shown. No reopening is asked for |
| Taken back before its payout was brought | The voided payment's own line is refused (`bank.notUndepositedReceipt`), so only the minus would fit | For a payout that names both, the line of the voided payment and its opposite both count: +500.00 and -500.00 |
| Part given back: 200.00 of 500.00 | "The acts there are" make no line of -200.00 | One act: void the 500.00 and book 300.00 on the same paper, both tied to this return. -500.00 +300.00 = -200.00, which is what the payout names |
| More given back than paid: +200.00, -500.00 | "No deposit: it waits", for ever; the bank line of -300.00 finds nothing (`total > 0`) | The same act, the entry the other way: bank -300.00, only from a confirmed payout. A sum of 0.00 makes no entry and closes the parts |
| A cost that belongs to no payment (a monthly charge, a dispute) | Parts and net never agree | The contract gets a third kind of part, "charge". Money held back is not a charge: the payout waits and says so |

*The figures the tests should show:* 500.00, 200.00 and 800.00 with fees of 14.80, 6.10 and 23.20: entry 1,500.00, line 1,455.90, difference 44.10, undeposited funds back at 0.00. Then each row above, with undeposited funds at 0.00 at the end.

# Rulings on what was open

1. **The fee above the bank's limit: yes,** only so: the function reads what was kept back from the confirmed payout's own row, never from the request; the match holds that deposit whole, and nothing else; the difference is that amount to the cent. Everything else keeps the limit. If the company has named no account for differences, say it before the deposit.
2. **Voiding after the payout: yes,** only for the very payment a confirmed return names, for its amount, once. No other void passes.
3. **Who books: a person, and that is enough.** "By itself" may only ever be the AI run of a signed-in person, with that person's rights and the company's limits, as BANK-MATCH-1 has it now. Never a robot. Closed; build it last, or leave it out.
4. **The declared shape.** The listener, the worker and the functions know only the contract. A real service comes later as a declaration: its hosts and calls as `connector-transport.ts` has them, how a message is signed, which field means what. No branch in our code asks which service it is. The tests prove it with two made-up services that name and sign differently.
5. **The inbox is there.** 0150 has `connection_inbox` (once by connection and message number) and `connection_inbox_conflicts` (same number, other content). Write there, only the fixed fields; `pay_messages` is not needed as a second store. The listener keeps its own login and function: it must never get `connection_secret_read`, which opens every key.
6. **What the contract says more:** the account at the service (it must be the connection's), and whether the payment is real or a trial. A trial payment is never offered for booking on a real connection. The time in the signature is the time of sending, five minutes either way.
7. **No "looks like a card number" test on references.** A long reference can look like one, and a real payment would be refused. A reference has its declared shape; free words of the service are never stored; the reason of a return is from a closed list.
8. **Too many in a minute:** answer "come again", never "kept". Forged ones are counted by minute, only for addresses that exist, and the outside cannot tell.
9. **A second payment on one link** (200.00 paid twice while 300.00 is left) fits the paper and still waits: "This link was paid twice". Ticking all does not take it.
10. **When a link is ended by itself:** less is left than it asks, or the customer, the currency or the stage changed. Not for a changed note.
11. **Another currency:** ask for money online only in a currency the connection says it pays out in unchanged. If a payout comes in another one, it waits; `bank_apply_deposit` takes one currency only. Changing money belongs to CURRENCY-1.
12. **Booked for the wrong customer:** a confirmed payment not yet brought to the bank may be voided by whoever may void; its message waits again in the same transaction. So it can be put right and cannot vanish. `pay_void_guard` allows this and the return, nothing else.
13. **The one-time tie:** `pay_book_done` compares customer, paper, amount, currency, day and account of the payment with the confirmed message; it trusts nothing the caller says. A payment put in two (on the paper, the rest open) is still one payment of the whole amount.
14. **Locks:** the message's row first, then as BANK-MATCH-1 has it now: customer, papers, company. `pay_link_open` reads links and messages behind the paper's lock and locks none of them.
15. **The keys.** Two, each opened by one login: the signing key by the listener, the calling key by the worker, by kind of connection as BANK-LINK-1 does it (share its guard). The calling key may open, read and close pages; one that can also give back or pay out is refused where the service offers a smaller one, and otherwise the owner is told before connecting. No key in a log, refusal, list, review or message.
16. **A new key ends the old one at once.** `connection_secret_put` (0150) does that today. The extra day can wait: asking the service (M2) finds what was missed.
17. **The page's address** must be on a host the connection declares, over https; anything else is refused and never printed. If the service sends the customer back, it is to a fixed address without any paper's name, and nothing follows from it. "Until when" is never later than the service can keep its page; the yes shows the real day.
18. **`pay_answer` is smaller:** which customer, on the paper as far as it goes or left open, on which day. "Another paper of the same customer" is the ordinary act of using an open payment.
19. **Slice 1 and BANK-MATCH-1:** use its helper only when slice 2 is accepted; copy nothing before. The one-press undo is needed in slice 3 only.
20. **Taking 0117 out in the same migration is right.** Say in the record that the right `card_collect` and both logins go, and what a design that still says `cardCollections` does.

# Shoulds

- The deposit form and "money to bank" still offer online payments one by one. Leave them out there, with "comes with a payout", or the payout is refused later as already deposited.
- "Bring to the bank" asks the right to deposit that exists. A payment whose paper this person may not open is shown as an amount only.
- Payments with no payout after the company's days, and payouts with no bank line, are one list, not two.
- **Can wait:** "return withdrawn" as a kind of its own (take it as "other, waits"), the event "a payment waits", booking by itself, the extra day of a key. The payout tables come with slice 2.

# The owner's list, to stand in the record before CODE FINAL

The table in the design is right as far as it goes. It lacks the address, the calls outward, the keys and what changes for everybody.

1. **One address open to the internet, new:** where a payment service tells us that something was paid. It takes signed messages only, always answers alike, and shows nothing. It is a program of its own. *Closed: no program is started and there is no address.*
2. **Calls outward, new:** to open a payment page, to ask what became of it, to close it, and to read payouts. *Closed: live calls are refused, as today.*
3. **One database login in place of two.** The one that hears the service keeps messages and reads nothing of yours. The one that could book by itself goes away.
4. **The background program for connections** gets the work of item 2 and may open the calling key of such connections.
5. **One new right, "ask for payment online",** off for everybody. It takes the place of the older right to collect by card, which goes.
6. **Three sets of functions for signed-in people:** ask for or end a payment link; book what came; answer what waits. Two new lists: payments and payouts.
7. **Five tables or fewer,** which no login reaches directly.
8. **Changed for everybody who banks money:** a deposit can carry what the service kept back, and that amount passes the limit for differences; a deposit can hold money given back, and can come out negative, only for a payout the service confirmed; a payment already banked can be voided only when the service confirmed that it went back.
9. **What stays impossible:** we move no money and give none back; no card or bank number reaches us; nothing is booked without a person.

**Each needs a yes of its own later:** choosing a service, its contract, account and keys; the address and the program; opening it to signed-in people; booking by itself.
**For the accountant:** whether tax hides in a service's fee, and how it is claimed. Until then the fee is booked whole as a cost and the page says so.
