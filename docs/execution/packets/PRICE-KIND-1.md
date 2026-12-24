# PRICE-KIND-1 — a price for a kind, for one thing, for one customer or for one record; a price left out is not charged

Status: BUILT (joined in BATCH-268; its full CI is recorded there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51566997513
Branch `packet/PRICE-KIND-1` from `packet/BATCH-263` 088454c48, with `packet/BATCH-266` 21e1eead9 merged. Code final 7259cc66d, ACCEPTED in review round 4; after it only tests, controls and this record. Money: Critical. Migration `0279_priced_by`, surface reader 206, four PostgreSQL files. No table, permission, ledger account, tax rule or dependency.

## What it is
1. A price rule may say what its prices go by: `bindings.pricedBy` with `item` (what a tracked booking hands over, or a link of the billed record) and `group` (a link on that item or on the record). A rule without it keeps its bytes, digest and reader.
2. The same price store (`billing_rate_tables`) with new selectors `record`, `customerItem`, `customerGroup`, `listGroup`, `item`, `group` beside `priceList` and `base`.
3. **Which wins:** agreed on this record; the customer's price for this one, then for its kind; the price list given to the customer; the one's own; its kind's; the price for everyone.
4. **A price left out is not charged.** Never all of them, never a percentage, minimum or cap. It is taken from another set only when the rule says "fill gaps from the list": then exactly the missing ones come from the price for everyone, and both sets are pinned.
5. **Frozen at the hand-over:** the unit, its kind (from the record's change history at that moment) and the prices published by then. An exchange keeps the price. No table was needed.
6. **A price agreed on one record**, typed or a percentage off (each price half up to the cent). It names its days: the whole record, or from the first time not billed. It is **one stretch**: what is still charged is all of the time at the new prices less what the billed time costs at them, never below 0.00, and for a price nowhere higher never more than without it. True under every rule; a percentage follows its rate from that day. The newest agreement counts; each is listed with its days and taken back by itself. If another kind is booked before the hand-over it is refused until agreed again.
7. **Drafts.** A price that only a draft was made at never outlives a later agreement. A draft from before it cannot be issued (a cursor on the line; agreeing and issuing share one last lock) and is made anew by Generate. Charges drafted between the review and the yes bring the review back.
8. **The database** finds item, kind and customer itself, per record of a list page. The older functions refuse such a rule. It takes a price only for this company and for what the rule goes by, a record's only from that record and never for issued time, an item's or a kind's only through the publish action.
9. **Said:** whose price it is, what it lacks, from when it counts, and before the yes what the record comes to, what is billed, the next bill and the total without it. The page asks the bill's own question: the price of the moment the bill opens at; what was published since stands apart, for records that start later. The invoice line never holds a list's name, a percentage or the price before it.

## Exact figures on PostgreSQL
| Case | Amount |
|---|---|
| large (600 a week, 1,500 for 28 days): 3 days / 7 days and an hour / 30 days | 600.00 / 1,200.00 / 2,100.00 |
| small (90, 330, 840): 3 / 15 / 16 days | 270.00 / 750.00 / 840.00 |
| small, billed weekly, 10 % off from day 8, 28 days | 330 + 297 + 162 = 789.00 |
| 250 a week from day 8 (draft), then 200; first price again from day 15; then higher | 330 + 200 + 180 + 0 = 710.00 |
| 10 % from day 8, bill 1 voided, 20 % for all of it, 21 days | 264 + 264 + 144 |
| 90.00 a day priced by month, 50.00 from day 8 | 630.00 + 350.00 |
| 28 days billed early on day 16, a swap for a dearer kind, 10 % off, 35 days | 840.00 + 297.00 |
| 12 % fee, 10 % off after 28 days, the second 28 billed early | 756.00 + 90.72 |
| week 1 billed, then 5 days of it down, 10 % off / down across day 7 | 330 + 147 / 330 + 162 + 297 = 789.00 |
| 100/400/1,000 billed ahead with 12 %, 10 % off, back on day 30 | 806.40 not used |
| 330 rising to 350 on 1 January, collected 31 December, start 1 January | 350.00; 10 % off 315.00 |

Random check: 120 made-up hires with two changes each, compared with each set charged alone (`price-kind.test.ts`).
Two trades: units of a booked role by size, and visits by kind of work without a booking (`price-kind-work`). Clocked hours go another road and are not covered.
Bytes: authored design, compiled release and quote digests of an app without the choice are the same on the base and here (`73febde833a1…` is pinned in the unit test).

## Controls (`test/evidence/PRICE-KIND-1.expected-red.json`, 26)
All 26 run red for their named reason and restored on the merged code. `pk1-`: closest-price-loses, gap-filled-unasked, gap-pinned-alone, agreed-for-another-thing, agreed-late-unused, taken-back-still-charged, later-price-reaches-back, percentage-unchecked, older-reader-admits, list-named-on-invoice, kind-of-today, page-mixes-records, price-for-billed-time, foreign-kind-priced, percentage-of-old-prices; B1 draft-keeps-old-price, old-draft-issued, charged-between; B2 day-not-true, percentage-of-first-rate; B3 counts-anew, lower-costs-more; B4 older-agreement-wins; P1 page-says-another-price; P2 page-asks-the-hand-over; pause-remembered-by-its-end.
Older ones that follow a moved line, also red again: `pf2-older-review-confirmed`, `-after-last-day-hidden`, `-list-holders-untold`, `billing-discount-after-cap`. Only their file or text follows, not run again on the merge: `pf2-price-of-another-customer`, `rc1-price-of-set-replaced` (both red before it), nine on `require_record_archivable`, `evidence-download-unbounded`.

## Gates (sandbox PostgreSQL 16 in en_US.UTF-8, Node 22.22.2, the machine's Chromium)
- On the merged code: `price-kind` 16/0, `-work` 8/0, `-agreed` 9/0, `-paused` 7/0, by clicking `owner-clicks-price-kind` 1/0. Neighbours (13 files, `price-kind` and `-work` among them) 125/0: customer-price-form, rate-price-form, rate-card, rate-start, credit-ahead-amounts, pause-rent-credit, pause-rent-percentages, reached-percentages, early-out-moves, charge-so-far, bill-at-cap.
- All unit files 3,440/0. Architecture: all but the six that need a real Docker or a lease. Typecheck, eslint, prettier, `regen-shared --check`, `expected-red validate` (6,472), `check:schema`, `check:app-release`: clean.
- On the first code only: the other `billing-*`, `charge-so-far-*`, `early-out*`, `merge-*` files, 92 passed, none failed.

## Not verified / gaps
- Full CI has not run; the rest of the language coverage check needs a full run's identity.
- S1 of the review: a rule priced by period, handed over more than one period late with a rise in between: "10 % off" is worked out from the first period's prices. The person reads that amount before the yes and is billed it. Repair: in `pricedRecord`, `from` is at least the hand-over.
- A customer's price without a kind or an item is refused on such a rule; a price list is the way.
- Prices are typed from a record that has the kind; there is no page with all kinds.
- A link made in Customize cannot be filled on records that exist (LINK-SET-LATER): give the kind when the unit is made. A kind is a linked record, not a choice field.
- A running rule cannot gain the choice: a new rule is made and its prices are entered again. The approver reads this.
- A fee or meter period that began before the day of an agreement keeps its price, and so does a least amount for the whole time; the page says so.

## Decisions
- A percentage off is off the prices; the rate of a fee stays what it was.
- "Never more for a lower price" is a rule of the engine, not only a check: with another day price alone the ruled sum could come out higher.
- A price taken back never brings an older one back; the kind's price counts from that day.
- Kinds that differ in one record (a set, several roles) are refused by name. A bare customer price is refused: the ruling gives it no place.
- Prices published after a hand-over do not price that hire, unless none existed then.

## For the owner
A customer's price list comes before the general price of a kind (ruling of 21:25Z). Say so if you want the kind first.

## Test it yourself
1. Customize: make "Sizes", "Machines" with a link to Sizes, and a booked record type for Machines. Make a price rule per day, week and 28 days, billed every 7 days; at "Its prices are" choose "Can differ for each Machines, and each Size of Machines". Approve each.
2. Make size Small and a machine of it. On an order that has it: "Show prices", type 90, 330 and 840 for its kind, Review, Confirm. For size Large leave the day empty and type 600 and 1500.
3. A large one out for 3 days: Generate charges says 600.00 and why.
4. A small one: hand over, bill and issue week 1 (330.00). Agree 10 percent off. Before you confirm you read what it comes to with and without it. After 28 days the bills are 789.00 together.

## Join (into BATCH-268; how is in the review of round 4)
Run `price-kind`, `-agreed` and `-paused` on the joined tree. Every new way to draft or issue carries the agreed-price cursor (`useFences`): REPEAT-BILL-1 and HIRE-CORRECT-1 rewrite that line and git will not stop there. `unitThrough` must rate by `pricedInside`. 0279 restates `billing_publish`, `billing_quote_terms`, `billing_quote_terms_page` and `require_record_archivable` whole.
