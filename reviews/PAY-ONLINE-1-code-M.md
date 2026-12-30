Verdict: REVISE
3bfdd540a466f335250210fb1f43693eee50829d

The money half, read with git only, nothing run. Its own work: the difference from 3e98d7139e. "0415" is `db/migrations/0415_online_payments.sql`.

The chain asking, booking, payout, return holds for one connection. Two musts: one is wrong money, one is a sentence in the record. RULE ZERO holds.

# Musts

**M1. After a connection is ended and the same account is connected again, money that is booked and banked already comes in a second time, as money "nobody here asked for".**

*Where.* Everything is known once by connection, not by account: `pay_payments_once` (connection, about, reference), `pay_payouts_once` (connection, reference), the check "again" in `pay_payout_put`, the search for the link in `pay_payment_put`, the join in `pay_payout_lines`. In 0150 an ended connection frees its account ("Revoked frees it"), so the same account can get a new connection. `pay_work_next` then asks the new one for payouts from seven days BEFORE it was made (`coalesce(payouts_from, created_at) - interval '7 days'`).

*This is an ordinary path.* `pay_connection_stands` never lets the currencies change after the yes, so a company that wants one currency more must end the connection and make it anew. And a connection ends by itself just after its last payout, so that payout is nearly always younger than seven days.

*How it happens.*
1. Monday: 500.00, 200.00 and 800.00 are booked under the first connection. Their payout is brought (entry 1,500.00), matched with the line of 1,455.90, fee 44.10. All right so far.
2. Tuesday: the owner ends it. Nothing is out any more, so it is over at once.
3. Wednesday: the same account is connected again. The first round reads Monday's payout as a new one, with three new payments. The service confirms them. No link is found, because links are looked up by connection.
4. The list says three times "Paid, waits to be booked. Nobody here asked for it: say whose it is", and the payout says "A payment in it is not booked yet". Nothing says that this reference stands in the books.
5. A person does what the page asks: names the customers, books, presses "Bring to the bank". `pay_booked_right`, `pay_payout_stand` and `bank_deposits_payout_once` all let it pass, because the rows are new.

*Result:* customers are credited 1,500.00 too much, and the bank account in the books stands 1,500.00 too high.

*The other way round it is as bad.* The owner goes on knowingly while 500.00 is booked and not paid out. The payout comes later under the new connection. It does not find the booked payment, so it can only be brought if the 500.00 is booked a second time.

*If the account is connected in another company of the same tenant,* the same money can stand in the books of both.

*Smallest cure:* know links, payments, payouts and parts by the account at the service (tenant, environment, connector, account in small letters) and not by the connection: in the two once-only walls, in the check "again", in the search for the link, in the join of `pay_payout_lines`, and in `pay_still_out`. In the same company the new connection then finds the old rows, and a payment left behind leaves undeposited funds with its payout. In another company: the payout waits as "paid out before", and nothing of it is offered.
*Test and control:* end, connect the same account again, one round: no new payment, no new payout. And: end knowingly with 500.00 booked, connect again, its payout comes: 0.00 in undeposited funds, booked once. The world of the tests gives every connection a new random account (`connect` in `online-payment-world.ts`), so no test could see this.

**M2. The record says "Every row of the table in section 5 ends with 0.00 in undeposited funds, in a test." For two rows that is not so.**

1. *"Booked or taken back later than the payout's day".* The code is right (day = the later of the two, `pay_payout_stand`). No test has it: every payout and every entry in `online-payout.test.ts` is of the day of the run, and the sentence that warns of the days allowed for a match (`online-payout-step.ts`) is in no test.
2. *"Gross, fees and net do not agree; another currency"*, and with it money held back, an unknown kind of part, a payment in two payouts, and "says something else now". These never end with 0.00. `differs` is never taken away again (`pay_rows_stand`), "Bring to the bank" refuses for good, and `bank_apply_deposit` refuses each payment alone (`bank.comesWithPayout`). Example: payments of 1,500.00, fees 44.10, 50.00 held back: 1,405.90 is on the bank, and 1,500.00 stays in undeposited funds. The only way out I see is a journal entry by hand (bank 1,405.90, fees 44.10, held back 50.00, against undeposited funds 1,500.00), then matched with the line. Neither the page nor the record says so.

*Smallest cure:* put the sentence right; name under "Limits" which payouts wait for good and the way out by a journal entry, and say it on the payout's row or in its refusal; one test of a return taken back days after the payout's day.

# Shoulds

1. **"Says something else now" is too quick.** `pay_payout_put` compares a digest of the whole answer, with the order of the parts and the moment. A payout is read again every day for a week. A service that lists the same parts in another order, or puts the arrival day right, blocks a good payout for ever (see M2). Compare state, net, currency and the parts sorted; not the moment.
2. **As much back as came, but the fee stays.** +500.00, -500.00, fee 14.80, so -14.80 on the bank. The deposit has no entry, so nothing can be matched. Yet the form says "The 14.80 that the service kept is booked on ... when you match the line of the bank", and the row then says nothing is in the way. Undeposited funds are 0.00, but the cost is in no book until somebody posts that line. Say what the row "only costs" says: post its line of the bank as a cost. The test has this case only with a fee of 0.
3. **The bank's form can take the same money for another payment.** An invoice of 100.00 is paid online and not booked; the payout arrives without a fee, or with one below the company's limit. "Match with the books" still offers the open invoice, and may tick it beforehand. After that yes the invoice is paid from the bank, and the 100.00 that came online can only be booked as open money of the customer: credited twice. Undoing the match heals it. Do not tick a paper on which money came and waits (`pay_taken_up`, `came`), and say it there.
4. **"This link was paid twice" goes by the time of payment, not by what is booked.** `pay_why` counts the payments with the same or an earlier time. Paper 500.00, link 200.00: one payment of 10:00 is booked; a slower one with the time 09:00 is confirmed afterwards. It counts as the first, "fits" the 300.00 left, and "Book what came online" takes it. Ruling 9 wanted a person to look. Count every other payment on the link that is booked or came.
5. **A pending payment on a page that is closed or paid does not hold the ending.** `pay_still_out` counts only confirmed payments and what a payout names. Paid twice on one link, the first confirmed and paid out, the second still on its way: the connection ends, and the second is never asked for again. Add payments "heard" with a link.
6. **After the ending nobody hears of money that goes back later** (a dispute after weeks). `pay_connection_end_review` should say so in one sentence.
7. **A page the service has forgotten counts for ever.** An answer "not known" to `end` or `page` leaves the link open, also long after its last day. That paper can never be asked for online again. Past its last day and not known there: closed.
8. **A payment that does not name its page.** `payment.page` may be left out in the contract. If messages are about the payment too, our own payment stands up to a day as "nobody here asked for it", and booked then it does not go on its paper. Demand one of the two in the contract.
9. **A page that stays open after it was paid** is not closed by us: with money on it the link is "paid" and is asked no more. Ask the service to end it when it says "open" and names a payment.
10. **More tests worth having:** the closed month with a payout; two companies in the booking and in the payout (company is tested for links only); a fee given back (a line higher than the entry).

# Checked by hand, with figures

**Asking.** `pay_link_open` holds customer, then paper; what is free is worked out behind both. 500.00 with a link of 200.00: 300.00 free. Paid and not booked: 500.00 less 200.00 that came, still 300.00. Booked: 300.00 left, nothing asked, 300.00 free. A void by hand: 500.00 left, 200.00 came again, 300.00 free. A link that was ended counts until the service says closed. Two people: the second waits for the paper and is refused. A paper lowered to 300.00 with a link of 500.00: the worker ends the link; if it was paid first, 300.00 is used and 200.00 stays open.

**Booking.** The payment's row is locked first, then customers, papers, company, and every figure of the review is compared again. `pay_booked_right` compares amount, currency, day, customer, the two lines of the entry, that it was made in this transaction, and that it is used on no other paper; the type, table and company come from the design and the connection. One record can stand for one payment only (unique). Two presses: the second finds "booked already". Lost answer: the receipt of the same key. Several at once: one transaction, no savepoints; two on one paper that fit only alone: the second is left out. Closed month: the first open day; a return is always of today.

**The payout,** what waits for the bank after it:

| Case | Entry | Line | Kept | Undeposited |
|---|---|---|---|---|
| 500.00 | 500.00 | 485.20 | 14.80 | 0.00 |
| 500.00, 200.00, 800.00 | 1,500.00 | 1,455.90 | 44.10 | 0.00 |
| two of 500.00; 500.00 and 200.00 back; charge 9.00; two fees of 14.80 | +500 -500 +500 -500 +300 = 300.00 | 261.40 | 38.60 | 0.00 |
| +200.00, -500.00 | bank -300.00 | -300.00 | 0.00 | 0.00 |
| the same with a fee of 5.00 | bank -300.00 | -305.00 | 5.00 | 0.00 |
| +70.00, -70.00 | none | none | 0.00 | 0.00 |
| only a charge | none, refused | -9.00 | 9.00 | 0.00 |

**The pass over the limit** (`pay_told_gap`): one part only, the entry of a standing deposit that names a payout, its whole total, and a difference equal to net less total. So only a line of exactly the payout's net passes. A deposit made by hand has no payout and cannot use it. The right to book a difference is still asked.

**What comes back.** 200.00 of 500.00: void 500.00, new 300.00, 200.00 open. Then 100.00: void 300.00, new 200.00, 300.00 open. Then the rest: 500.00 open, nothing waits. More than was paid is refused by the reader and by a check on the table. Before booking: book 500.00 first, then take back. After a void by hand: booked again, then taken back; the lines of the payout then name the newest payment, and the one voided by hand nets to nothing. After the payout: the deposit stands, the next payout carries -200.00. A payment in a deposit cannot be made void by hand, also not after a return: the check at the end of the transaction refuses it.

**The functions written whole again,** compared line by line with the last text before:

| Function | Difference | For who never pays online |
|---|---|---|
| `ledger_entry_planned` (0414) | one "or" more, for what stayed | false without a payment online |
| `bank_match_make` (0413) | one condition at the limit | the same |
| `bank_receipt_void_guard` (0413) | one exception, for a void with a return | the same |
| `bank_apply_deposit` (0211) | the payout, signs, an entry of nothing | the same entry; still 1 to 200 receipts |
| `bank_deposit_candidates` (0211) | leaves out online payments | the same |
| `staff_decision_registration` (0092) | leaves out retired kinds | the same but for the two card kinds |
| `connection_secret_read` (0150) | the signing key | the same |

Nothing is lost, and nothing is eased.

**`paper-payment.ts` and the bank:** the same steps, keys, locks and channel as before. The only change is the key of a use, which now has the part in front: no effect on money.

**0117:** the migration stops if one card merchant, collection or message stands; the other tables hang on these. Functions are dropped by the prefix `card_`, and only 0117 made such ones.

**Ending while money is on its way:** right for open pages, money on its way on an open page, payouts to come and returns to come. Gaps: M1, shoulds 5 and 6.

**RULE ZERO:** the type is found by what it is made of (owed by customers, a payment into undeposited funds). No type, service or page by name in the program. The two services in the tests differ in names, signs, amounts and time. The bank's functions do ask the functions of payouts directly; ruling 1 of the design read allowed that.

**Controls:** nineteen are there. By reading, each takes away what it names, and the expected failure belongs to it. The twenty-one of other lanes changed only their file, and one its text. None proves M1. Two could be added cheaply: the part that stayed is of the right amount (`pay_rest_planned`), and a payment made void by hand waits again (`pay_void_follows`).

# Not checked

- Nothing was run. That all forty controls were seen red and that the named files are green is the builder's word.
- Whether the login that runs migrations sees the rows of 0117 for certain (row security is forced on them).
- The door, keys, logins and rights: the other reader.

# For the joiner

- CURRENCY-1: `ledger_entry_planned` needs both additions. `pay_booked_right` demands exactly two lines, and it and `pay_payout_lines` read the amount in the currency of the paper. If CURRENCY-1 adds lines or a second amount to an entry, both must be looked at, and so must the part that stayed after a return at another rate.
- Take the newest text of the seven functions again at the join.
- The older controls that now point at 0415 must follow if its number changes.
