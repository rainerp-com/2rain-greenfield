Verdict: REVISE
3bfdd540a466f335250210fb1f43693eee50829d

Read: the door and the rights (own work 3e98d7139e..3bfdd540a4), first read of the code. Git only, nothing run. The door, the keys, the rights and "everything closed" hold. Two musts: one gap in "once only" that also crosses companies, and the owner's list, which is text.

## Musts

**1. An account that is connected a second time brings its old money again.**
Where: `pay_payments_once`, `pay_payouts_once`, `pay_work_next` ('payouts', since `created_at - 7 days`), `pay_payout_put`, `pay_payment_put`, `pay_book_stand` in 0415.
- How it happens: "once" is kept by connection. 0150 frees an account when its connection has ended ("Revoked frees it"), so ending one and connecting the same account again is an ordinary step, for a new key for instance. The new connection asks for the payouts of the week before it was made. A payout the old one had already comes again as a new row, "again" is asked only inside one connection, and its payments come again as "Nobody here asked for it: say whose it is".
- Wrong books: 500.00 booked and brought to the bank under the old connection can be booked a second time by a person who names the customer, and brought a second time. `pay_booked_right` sees nothing wrong, for there is no link.
- Wrong company: if another company of the installation connects that account next, it is shown references, amounts, days and fees of payments that belong to the first.
- Smallest cure: in `pay_payment_put` and `pay_payout_put`, look for the same reference under another connection of the same tenant, connector and account (`lower(account_ref)`, as the index does). If it is known there, keep the new row as "known under an earlier connection"; `pay_book_stand` and the payout refuse it, and another company gets no row at all. If the account belonged to another company before, do not ask for the week before the connection was made. What stays open after an ending "knowingly" needs one said way: the later payout of the same company finds the payment of the old connection.
- Test: pay, book, pay out, bring, end, connect the same account in the same company, then in a second one: nothing can be booked or brought again, and the second company's lists are empty. Today no test can see it: the helper `connect` gives every connection a new account.
- For the reader of the money too: he may prefer another cure.

**2. The owner's list is not whole, and three sentences are not so.** Text only, or the code where that is preferred.
- "Two triggers on what an open item posted": there is a third outside the new tables, `pay_connection_stands` on `platform.connections` (0415:285). It is on every connection, and it stops the older way of switching one off while pages or payouts are open. The effect is told under "Ending a connection", the trigger is not in the list. Eight guards on four of the new tables are not named either; one sentence is enough.
- Item 3, the listener "reads nothing of yours": `pay_listen_key` gives it, for one address, the company's ID, the connector and the sealed signing key. Say: "reads the sealed key of the address that was knocked at, and nothing else".
- Section 4, forged messages "counted by minute", and section 8, "a limit a minute": `pay_knock(c, true)` keeps one running total and the last time, and no limit holds for false messages; the 240 are counted only after a good signature. Write what is built, or build it (should 1).
- An installation that has rows of 0117 does not upgrade: 0415 stops at `pay.cardRowsStand` (line 44). That is right, nothing is lost, but the record only says that 0117 "is taken out whole". One sentence for the owner and for the joiner.

## Shoulds

1. **False messages:** `pay_message_refused` writes a row for each one, without end, for an address that exists. Count them by minute and stop writing after a number, without ever holding up signed ones. A key that cannot be opened makes the door say "later" where an unknown address gets "refused"; and a false signature at a real address costs one question to the database more. Ruling 8 wanted no difference from outside. Addresses are random, so this is small: check the signature first, answer "refused" to all that is unsigned, count afterwards. Test: a known address with an unreadable key, and an unknown one, get the same answer.
2. **The signed yes does not say what it is for.** `connection_staff_terms` (0150) still says "Connect ... account ...". That this connection takes payments, and in which currencies, is not on the page the person signs. Add both to label and terms when `takes_payments_in` is set. At the latest with the form that connects an account.
3. **"A robot is refused where one books":** true in `pay_book_done` and `pay_return_done` (`pay_presser`). Bringing a payout is the deposit of 0199, which an assistant may press with a person's yes; asking and ending a link too. Say so in item 10, or ask `pay_presser` in the payout branch of `bank_apply_deposit`. No test tries a robot in any of them.
4. `pay_connection_end_review` tells numbers of papers and references to whoever may configure connections, without the right to read those papers. Give the number only where `pay_may_ask(company, k.entity_id)` holds, else amount and day.
5. `pay_payout_review` tells codes and names of the bank accounts and the account for differences for `payment_ask` alone; the button asks the right to deposit before it shows them, the function does not. Ask it in the function too, or say it in section 10.
6. `connection_secret_put` still lets the worker replace the signing key it can no longer read (0150's rule 'work'). One line as in `connection_secret_read` closes it. A false key only makes us ask the service, so nothing can be booked by it.
7. PAY_SOURCE, PAYOUTS_SOURCE and the two figures declare `fieldIds: []`. The open documents name number, currency, balance, state and party. Nothing leaks today (below), but the catalogue should say what a row is made of.
8. **Tests that prove less than they say:**
   - "somebody kept from the paper is told of the money alone, or of nothing" tries a person without the right at all. Missing: the right, but no reading of that type: no row, no number, no figure, no button, no "Book what came online".
   - "another company sees and gets nothing" uses a made-up company ID, and only for reviewing, opening and ending. Missing: a real second company with a connection and payments, tried on both lists, both figures and the review, booking, return and payout functions.
   - `pay.cardRowsStand` has no test; one row in `card_merchants` before 0415 is enough.
9. Left over: `card_guard_registry` in `packages/dev-tooling/src/tenant-completeness.ts:46`. Stored grants of the two old rights stay as rows that nothing asks any more.

## What I checked

**1. Listener.** Size first (door and listener, 65,536 bytes), then the signature over the raw bytes with `timingSafeEqual`, then the time (five minutes either way), and only then `readMessage`. An unknown address does the same signature work. The company is the connection's row; the seal is bound to tenant, company, connection and slot, so another key does not open. A repeated message is one row; the same number with other content is marked and waits. Logs: no text of a message, `broke()` is told nothing, and the login writes no parameters (0415:61-62).

**2. Worker.** A message only sets "ask". Only `pay_work_told` under a live ticket confirms, and the ticket is emptied with the answer. Reference, account, amount and currency as said, and state are held against each other; an account of somebody else and a trial are refused for booking; another amount in the message is shown to the person who books, and the confirmed one counts. Hosts, https and "no redirect" are 0150's transport, unchanged. The page's address is checked against the declared hosts before it is stored. That check stands in the program alone; the table asks only https.

**3. Keys.** `connection_secret_read` differs from 0150 by one line, which is about the signing key of connections that take payments: all others are as before. The listener reads the signing key only, the worker the calling key only. Neither is in an answer, a page or an error.

**4. Functions of 0415.** Every new or rewritten one has the fixed search path. All `pay_` functions are taken from PUBLIC; what is granted (18 to the pages, 3 to the reading login, 3 to the listener, 2 to the worker) is exactly the table in section 10. Company and right are asked in each that gives something; the exceptions are said (`pay_source_papers`) or harmless (`pay_link_did`, one's own key). Without the right, or with another company's ID: null or `pay.unavailable`. The two login functions ask `session_user` besides.

**The list keeps what `pay_source_papers` gives.** Figures are joined onto rows already narrowed for the person: in lists, for one opened record, in a company's own query. Download and assistant read through the same gate. The buttons ask by type, not by record, and that is enough: `role-reads.ts` refuses "only its own records" for every type with an open item, and refuses to hide its number, currency, balance or state. If that rule is ever loosened, the buttons have to read the paper as the person first.

**5. Logins, rights, closed.** The two logins of 0117 go with all their functions; nobody has more than before except as listed. `staff_decision_registration` differs from 0092 by `AND NOT k.retired`; retired kinds are left out where decisions are offered and refused where one is asked for, and old decisions keep their row.
- No program: `paymentDoor`, `paymentListener` and `payOnce` are called by tests only; `payment-door.ts` says it, and no script, seed or start file names them.
- No service: `PAYMENT_SERVICES = paymentServices([])`, payment-worker.ts:31.
- No live call: `connector.realProviderOutsideDemo`, connector-transport.ts:435.
- No live connection outside a demo store: `connection_staff_terms`, 0150.
- No right: `payment_ask` stands in 0415 in the two places that ask it, and nowhere in a role, seed or demo.

**7. Separation.** All five tables carry tenant, environment and company in key and foreign key, with row security forced and no login's right. Lists and functions name all three. The one gap is must 1.

**8. RULE ZERO.** Held. No service, type or page is named in engine, page or migration; a type is known by its open item and its use. The list of old exceptions only got shorter.

**9. Controls.** Nineteen; those on this half (signature, company, right, signing key, trial, ending twice, confirmed stands, only confirmed) each remove one protection, and the test they name fails on that very thing. The unit tests cover changed bytes, another key, too old, too early, too long and empty.

## What I could not check
- Nothing was run: the counts, times and "seen red" are the builder's word.
- The money half was not read for itself.
- How a real service signs and what it answers: there is none yet.
- Whether other databases on the same server still use the two old logins; `DROP ROLE` would refuse there.

## For the joiner
- Seven whole texts stand again in 0415; compare each with the latest one at joining. The seven at this base differ only by what their comments say.
- 0415 needs an installation without rows of 0117.
- No role offers `payment_ask` yet. Whoever opens this has to add that tick, and it needs a yes of its own.
- The sealing keys of signing keys and of calling keys must be two different ones when the programs are set up. Only the test does it today.
