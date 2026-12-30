Verdict: ACCEPT
6d001f89667c063b9f448f28c06035d06d6c9b73

Read by git only, 3ba134d537..6d001f8966, under the same rules. Nothing was run; whether the tests are green, and the measured speed, is the lane's word. Line numbers without a file are of `db/migrations/0408_tax_boxes.sql`; "step" is `packages/postgres-provider/src/tax-return-step.ts`.

## Musts
None. The must of the last read is cured.

## Shoulds
**1. The form can say one currency and the return take another** (1652 to 1670 against 1738 to 1741; step 595 to 604, 630 to 642). What the form offers comes from what stands on the tax accounts, after invoices and credits are set off against each other. What the return takes, when nothing was asked, comes from counting papers. The two can differ.

*Example:* no return yet. One sale in CAD of 100.00 with 14.00 of tax; one invoice in USD of 50.00 with 7.00 of tax and its full credit. USD comes to nothing, so only CAD is offered: the form says CAD and asks nothing. The return counts two papers in USD against one in CAD and takes USD. It refuses, names the right CAD sale as the paper to void, and says "choose that one on the form", where there is nothing to choose. Nothing wrong is booked, but somebody who follows the words voids a good invoice. The way out that is not said: void the credit and the invoice in USD.

*Cure:* `coalesce(money.fixed, chosen, money.offered[1], ...)` at 1738, so that the return takes what the form says. *Test:* this example. The form says CAD, and the refusal names the USD invoice with its credit.

## The six questions
**1. The must: cured, in both places** (1539 and 1824). What a payment is now comes from the kind of paper in the company's design, not from the account (1441 to 1461): a supplier's paper of one amount without lines that takes off what is owed, or that is issued with a payment used on it.
- This is better than the cure I named. It also covers a card, a passing account, money not yet banked, money paid ahead and money that comes back.
- Is it too wide, so that a real purchase or credit drops out? No, not with what a company can build: a supplier's credit without lines may only book cash (`packages/customization/src/open-item-posting.ts:55`), and a credit that goes to a cost must have lines. A bill of one amount stays a purchase. Money back or ahead is always issued with a payment used on it (`apply/open-item-posting.ts`, `creditRefund`).
- A void is the same kind of paper, so it drops out with its payment. Late payments and payments from before the first return drop out too.
- A type that today's design no longer knows is read from the design its last paper was issued under. The loop always ends, because each asked type is added to the known ones.
- *Test:* the figures are there (2,020.00 before and after each payment; 1,820.00 after a credit of 100.00). *Controls:* `tb-payment-is-a-purchase` expects 20.00 against 2,020.00, which is the fault itself, not a side effect. `tb-older-payment-is-asked` covers the second place.

**2. My shoulds: both taken.** The currency is asked where tax stands in two, and the refusal says the way out (step 216 to 219). An invoice and its credit are named as one, with the order to void them in. The sentence for the owner about a second currency is in the record, in bold.

**3. The two changes, by hand.** Tax A is 10 %, tax B is 4 %. "Without" stands once for each tax a paper does not bear.

*A quarter that pays suppliers:*
| Paper | Purchases without this tax |
|---|---|
| rent 1,000.00, no tax settings | 2 x 1,000.00 |
| bill of one amount 10.00 | 2 x 10.00 |
| payment 1,000.00; four by other accounts, 101.00 to 104.00 | 0 |
| 500.00 paid, then held ahead of a bill | 0 |
| 70.00 paid, then paid back | 0 |
| payment of 33.00 in USD | 0, and not named |
| supplier's credit of 100.00 | 2 x -100.00 |
| **Box** | **1,820.00** |

Owed 0.00; the return holds three entries. Next quarter, with the void of the payment and a late one of 12.00: box 0.00, nothing late. Right.

*A quarter with a paper in another currency:*
| Box | CAD chosen | In no box |
|---|---|---|
| Sales with this tax | 100.00 for A and 100.00 for B | 50.00 USD for each |
| Tax on sales | 10.00 + 4.00 = 14.00 | 7.00 USD |
| Owed | 14.00 | |

With the USD paper standing it refuses by entry, day and currency. After the void it files 14.00 in CAD and names both halves. When the void falls in the next quarter, that one names -7.00 USD and owes 0.00. Right.

- *A payment with tax in it* cannot be made: tax needs lines, and a payment has none. No amount can be counted in both roads.
- *A bill in another currency* without tax is held and named; with tax it is refused, also when none of its tax is claimed.
- *The answer about the currency* is checked again in the database (1730) and stands in what the yes is bound to. A currency that is not offered is refused. Once a return has booked something, the form can choose no other one.

**4. Boxes and rates.** I found no amount that is missed or counted twice without a word. A purchase paid at once by an entry by hand is in no box, and the record says so. No rate, treatment or conversion stands in the new code.

**5. Rights, speed, RULE ZERO.** Two new functions, `tax_money_types` and `tax_return_currencies`. In the snapshot both run with the caller's own rights and are granted to nobody. `tax_return_review` has one argument more and the same grant. The doors are still seven, five for the app and two for the reports, as the record says. Speed for 10,000 papers: the largest change is filing, 3,636 to 3,903 ms, and the form got faster. That is in proportion. No page, form, province or type name is known here; a payment is known by its design alone.

**6. The record** says what is true, also what was not run: 63 files that issue bills, and a browser on the new question.

## Notes for the joiner
- Main is still 412a72fd20 and has 0408 to 0415: renumber this migration to 0416 or later. None of the 19 functions written again has changed there.
- The files of this round that main changed too: `refusal-words.ts`, `step-catalog.ts`, `expected-red-live-target.test.ts`, and the schema snapshot, which is made again and never merged by hand. The eight conflicts named in the second read still hold.
- Run at the join: the 63 bill files, `tax-catalog`, and one press in a browser on the currency question.
- The kind of paper in SQL (1447) leans on the table of accounts at `open-item-posting.ts:55`. Whoever later lets a supplier's credit without lines book a cost must change both, or that credit leaves the box unsaid. One line of comment beside the table is enough.
- Filing and taking back go into the closing list as "not offered".
