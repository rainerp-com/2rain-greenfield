Verdict: ACCEPT
a24676ef2e0f20dc3015d1f5bc30f3e522228ad7

Second read of the door and the rights: the difference 8386f4a56a..a24676ef2e. Git only, nothing run. Both musts of the first read are cured in the code, not only in the record. RULE ZERO holds: no service, type or page is named.

## Musts

None.

## Shoulds

The first three belong into the next commit of this packet: two sentences and two small lines. The rest can wait, but not past the first real service.

1. **Say what the second company does see.** The record says of a payout with money from before: "says only that ... its sums are not shown". Its reference, its day and what arrives are shown (`pay_source_payouts`, and the sentence in "What to do"). That is needed to find the line of the bank, and is what the ruling allows with "the way out". But if every payment in such a payout is from before, what arrives is the other company's money less its fee. Write: "what arrives, the day and the reference are shown, for the line of the bank; nothing of the single payments, fees and returns". The same for the comment above `pay_source_payouts`.
2. **Two spots where the sums of such a payout are told too early or in a rare order.**
   - `pay_payout_stand` holds the sums back while a part is not confirmed, but looks for that with `min(w.why)`. "notBooked" comes before "unsaid" in the alphabet. So with one own payment that is not booked and one part that is not asked about yet, the function returns net, total and kept until the next round of the worker. The form shows none of it, only the refusal. Cure: ask `bool_or(w.why = 'unsaid')`.
   - `pay_source_payouts` asks `pay_payout_before` only where the connection of the row came after another company (`c.elsewhere AND ...`). A payout first heard of under a company's first connection, and sent after the account was elsewhere and came back, is listed with its sums and without its way out. Cure: leave `c.elsewhere AND` out there; "before" is only ever written where it is true.
   - Test for both: one own payment and one of before in a payout, looked at before the part is asked about; and an account that goes to a second company and comes back while a payout is on its way.
3. **"Told to neither" needs the page.** The record says that a payment on a page of the first company, made after a second one connected the account, is told to neither. That holds where the service names the page with the payment. `paymentServices` asks for `payment.page` only of services whose messages are about payments. For one whose messages are about pages and whose payments name none, such a payment would reach the second company by its payout, as money nobody asked for. No service is declared, so nothing is open. Cure: ask `payment.page` of every declaration; turn the last line of the unit test around.
4. **Only inside one tenant.** 0150 frees an ended account for the whole installation, also for another customer of it. The new walls ask inside one tenant and environment, as ruled and as the record says. So a company of another tenant that connects the same account later asks for the week before its connection. It needs a key of that account, and with the key the service itself shows it the same; but the books of two customers could then hold one payment. Cure: `pay_stood_elsewhere` without tenant and environment (it gives back yes or no and nothing else), so that nothing from before is asked for. Or one sentence among the limits.
5. **An account that comes back to its first company.** If the second company's round met a payment that the first one never heard of, its row takes the once-only place. When the first company has the account again, that payment is "from before" for it too, and goes by a journal entry. No money is lost and nobody is told anything. One sentence among the limits.
6. **Item 10, asking for a link and ending one:** an assistant's yes for these stands in the program (`step-catalog.ts`: only by a person's yes, never a step of a workflow). The database asks only the right. For booking and taking back the database refuses a robot, and for bringing it refuses without the yes. Say that difference in item 10.
7. **The robot test, third line.** For bringing, the test accepts almost any refusal of the books, the bank or the module (`/ledger\.|MODULE_|bank\.|grant/`), so a wrong argument would pass as well. Name the one refusal that stands for the missing yes. A control of its own is not needed, the wall is 0199's.
8. **Item 13:** seven tables go, not six (`card_guard_registry` with them), and three kinds of triggers that watched for card money on approvals, installs and the companies' own tables. One half sentence.
9. **Flooding:** false messages now write at most sixty times a minute, but each still puts one question into the listener's pool after its answer, and a signed message waits in the same line. Stop asking in the program too after so many a minute and address.
10. **Second company, still without a test:** the link and the money beside a paper (`pay_source_papers`, the two figures) and the review of an ending. The code names the company in all three.

## The seven points

**1. Another company.** Held within a tenant.
- *Walls:* `at_service` is written by a trigger from the connection, never by the caller. Payments are once in all companies of a tenant, payouts once in a company, and one that was sent is of one company alone.
- *Order:* 0150 allows one connection of an account in a tenant that is not ended, drafts included. So "made before" is a sound question: no draft can lie ready while the other company still has the account.
- *Lists:* only rows of own connections; what is heard and not confirmed is hidden where the account stood elsewhere; a payment from before is kept as "none" without amount and is in no list and no count.
- *Refusals:* `pay_message_put` says "kept" whatever another company knows. Review, booking, return and payout by another company's ID give null or `pay.unavailable`, now tried with a real second company.
- *Unique keys:* every insert has its ON CONFLICT and looks again at whose row it is; two payouts at the same moment go one after the other by a lock on the account and reference. No error of a key reaches a person. "This account is taken" of 0150 is as before.
- *Answers under way:* `pay_taken_over` drops them for links, payments, payouts and the day's round.
- The messages themselves lie in `connection_inbox` with what they said, also of before; no login and no function gives them to a person.

**2. The owner's list.** Held against the migration line by line: 18 functions for people, 3 for the reading login, 3 for the listener, 2 for the worker; five tables; twelve triggers on them (four that write the account, eight guards); three on tables that were there; one login in place of two; the rewritten functions of 0150, 0092, 0199, 0211, 0413 and 0414 by what they change; the stop at rows of 0117. Item 3 now says what the listener reads. Whole; the words to sharpen are shoulds 6 and 8.

**3. My nine shoulds.**
1. Done: refused first, counted after, sixty a minute; an unreadable key answers like no address.
2. Done, label and terms; other connections keep 0150's text.
3. Done as ruled: `pay_presser` refuses a robot in booking and taking back, bringing needs the yes. See shoulds 6 and 7.
4. Done: number and reference only where `pay_may_ask` holds for that type.
5. Done: `pay_payout_review` asks the right to deposit, with a test.
6. Done: the signing key is put in by a person who may manage connections, not by the worker.
7. Done: number, currency, balance, stage and customer are named.
8. Done but for should 10.
9. Done; the old rights are explained in item 6.

**4. What changed in functions, grants, triggers and keys.** Every new helper has the fixed search path, runs as its caller and is taken from PUBLIC by the block at the end. The list of grants is the same as before. `connection_secret_put` and `connection_staff_terms` are 0150's text with only the lines their comments name. Owner as before. Right and company are asked in each function that gives something.

**5. Everything closed.** Nobody starts the door, the listener or the worker outside tests; `PAYMENT_SERVICES = paymentServices([])` (payment-worker.ts:37); live calls refused by `connector.realProviderOutsideDemo` (connector-transport.ts:436); the yes to a connection only in a demo store (`connection_staff_terms`); `payment_ask` in no role, seed or demo.

**6. Tests and controls.** They prove it: end and connect again in both made-up services, typed in capitals, two rounds at once; 500.00 left behind, its payout three weeks later, 0.00 left; a real second company; an answer under way. Eight new controls, each takes one protection away, and the test it names fails on that point. The weak spots are shoulds 7 and 10.

**7. For the joiner.**
- Nine whole texts stand again in 0416 now: with the seven of before also `connection_secret_put` and `connection_staff_terms`. Compare each with the latest one at joining.
- 0416 follows 0415 of BANK-MATCH-1. Controls of other lanes that point at 0416 have to move with its number.
- `ci.yml` differs only by the generated lists of shards: write them anew at the join, do not merge them by hand.
- An installation with rows of 0117 stops at `pay.cardRowsStand`, tested.
- Whoever starts the listener one day gives it `after` and waits for it before closing the pool, and gives listener and worker two different sealing keys.
- The tick for `payment_ask` in a role is not there yet and needs a yes of its own.

## What I could not check
Nothing was run: counts, times and "seen red" are the builder's word. The money was not read for itself; the ways out by a journal entry and their figures are the other reader's.
