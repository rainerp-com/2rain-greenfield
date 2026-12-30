# OUTSIDE-1, slice 4 · Is it free, and what does it come to

Status: DESIGN, read once by somebody else on 28 December ("change first"); section 9 is corrected by that read. Nothing is built,
nothing was run. Read on `packet/OUTSIDE-1` (main 8cbfe2c74a). Where it says **283**, it was read on `origin/packet/BATCH-283`, now
ca55169412, which is not merged.
Tier: **Critical** (money). For staff only. Paths are under `packages/`; `pp` = `postgres-provider/src`, `cm` = `canonical-model/src`.

## 1. What a person sees at the end

- On any record that is priced by time, a list of one company or its page can show **"Price of the time (before tax)"**: what it comes to from its first to its
  last agreed day, before it is handed over. On a record with lines: each line, and the total. Goods are not in it, and the name says so.
- A block **"Try it"** on a page of the company's own: what, how many, from, until, for which customer. Back come, for each line, free or not, the price, and the total.
  Nothing is saved and nothing is held.
- What could not be priced stands there with its reason, never as 0.00, and then there is no total, only "without 2 lines".

## 2. What exists and what is missing

| Needed | Today | Missing |
|---|---|---|
| Free, for units, pools, kinds | `booking.availability`: one anchor and up to 15 more of the same type, a window, a quantity (`pp/booking-availability.ts:27`, `cm/booking.ts:50`). At most 400 days and 16 records (`0352:710`). One count for all three (`0352:760` never booked, `:804` unit and pool, `:797` kind) | Nothing for a free question. If a rule asks who may have it, the database refuses without saved work (`0352:856`) |
| Who asks it | The booking form (`apps/web/src/booking-task.ts:1087`), change of dates (`booking-dates-review.ts:300`), exchanges, the check before a yes (`surface-runtime.ts:25835`), the assistant (`operations-agent/src/catalog.ts:489`). Each finds the query by its binding | One door for every block |
| What time costs, whole service | `billingPlannedPrice` (`pp/billing-quote.ts:385`), over all rules of a record in `priceForDates` (`pp/charge-so-far.ts:1305` in 283). The forms that change dates ask it, and Generate (`pp/billing-generate.ts:1490`) | It needs a **saved record** (section 3), and leaves the lines out (section 9) |
| What invented time costs | `quoteInventedTime` (`pp/billing-quote.ts:188`): one unit, UTC, from 1 January 2025, price for everyone | **Not usable** for real dates |
| What a sold thing costs | `findStartingPrice` (`pp/starting-prices.ts:145`) needs no saved record: item, customer or none, currency, day, quantity, company (`:108`) | What it is asked for is read inside a save (`pp/module-runtime-interpreter.ts:10324` in 283). No read of its own, and no check of rights there |
| The amount of a sold line | `evaluateDerivedField` (`cm/line-totals.ts:1523`), with free of charge, percent and amount off (`priceLine`, called at `:1785`), rounded once | A caller that is not a save |
| The older ranked price | `readResolvedValue` (`pp/module-runtime-interpreter.ts:8298` in 283) locks the saved header | Refused by name; not in this slice |
| Shown to staff by a general block | On this branch nobody reads `engine-sources`. In 283 lists, reports and record parts do | "Try it": a block that also gives something |

## 3. What a rental price takes from the saved record

`reviewService` (`pp/billing-quote.ts:426`) reads, by the rule's own stored bindings (`cm/billing.ts:385`):

1. **Customer, currency, start, end, quantity**, from the record or the one its lines belong to (`:509` on, `:540`, `:579`). A basket can give all five. Without a
   binding the quantity is **1** whatever was booked (`:112`).
2. **The zone.** Start and end must be captured in the rule's zone, or it refuses (`:596`).
3. **The prices.** Of a rule without "priced by", `billing_quote_terms` takes only the customer (`0336:65`): **no record needed**. Of a rule priced by item or group,
   `billing_quote_terms_for` finds both from the saved record (`0336:140`, `0290` `billing_priced`): **a new database read is needed** that is told the item.
4. **How often it is billed**, where record or customer may say it (`:624`, `0329:46`): asks the saved record.
5. **What was billed, lost, handed over** (`:774`, `:550`, `:1524`). A basket has none. For a rule that bills by use `plannedPrice` already makes one invented use from
   the booked time (`:1592`), but only after it read the record's own.

**Found for any made-up type, by stored design alone.** A price hangs on the record type that is *billed*, not on the thing:
- Time: each `billingPlans` entry; the billed type is the source of its evidence query (`cm/billing-family.ts:30`); the lines of a record by `drafts.within`
  (`cm/billing.ts:506`). `priceForDates` finds its rules so (`charge-so-far.ts:1319` in 283), but only those of the asked type itself.
- Goods: each starting value with `prices` says the item link, quantity, party, day and currency (`cm/starting-value-schema.ts:108`).

So a question about a thing always says **as a line of what**. The page that asks keeps that choice in its design. If two types fit, the company chooses; the code never
does.

## 4. The catalogue question

**Recommendation: widen `engine-sources` with a source that is given something.** Not a fifth catalogue, and not a second query of the release for the price.

These answers are rows: one for each asked line, with an amount beside its currency, or a yes. Only what is *given* is missing. 283 went two steps that way: `asks` (a
yes-or-no question) and `ofOneRecord` (kept out of lists and reports). New is `given`, with that same exclusion.

| | Widen `engine-sources` | A second query like `booking.availability` |
|---|---|---|
| Does the block know the engine? | No: it draws fields from `given` and columns from `columns` | Yes: every page that asks today looks for the binding by name and knows its arguments: a private wire |
| Rights | `rests` names rights that exist | A query needs a permission of its own, for each type: **new access** |
| Things of several types in one basket | One source for each line type, asked together | A query reads one record of one type |
| Design and release | Declared from the design; no release changes | New queries in every release; an upgrade for all |

**Against it:** "what can be listed" becomes "listed or asked", a contract with many readers changes (its holder in 283 must read it), and `booking.availability` has
two doors for a while. Slice 3's remark stays true for the **calculation**: the reading half of "Is it free" calls that query through the gateway, with its rights and
its count. Only the door is new.

## 5. The shape

**Declaration**, one for each billed or priced line type, as the charge figure does (283, `charge-figure-source.ts`):
```
sourceId   northstar.price:source.comes_to_<line type>      given: once: customer?, currency?   each: thing, howMany, from, until
columns    price (money, currency beside), currency, howMany, days, why (text)    rests: the reads of section 6
limits     rows: 25     never offered to a list, report, card or file
```
What stands on the record above (`parent` of a role, `cm/billing-role-sources.ts`) is given **once**: if the dates stand there, the whole basket has one from and until.
**Question:** company, what is given once, and up to 25 lines. Moments, not days: 9:00 to 9:30 five days later is six started days. A page that asks only for days
carries the company's hours in its design and shows them.
**Answer**, for each line: `priced` with amount and currency, or `refused` with a reason of a closed list. A total for each currency; the word "total" only when every
line was priced in one currency. Always beside it: "before tax", the moment it was asked, and what cannot be known yet.

**Refusals:** no price for these days · no price in this currency · two prices equally close (`starting-prices.ts:225`, `:299`) · sold at list prices only (`:310`) · a
price with more places than the field keeps (`:344`) · this rule does not count how many · priced by something that was not given · depends on a value of the line that
was not given · billed as the record or customer says, and there is none · hours by a meter come on top · may not be read. Whoever may not read gets "not shown to you",
never which rule or list.

## 6. Whose rights decide

- **Staff now:** the person who asks. The price needs the reads that `ruleReads` names (`charge-so-far.ts:244` in 283); the database asks again for the rule's two queries in
  that company (`0336`, `billing_has_grant`). A sold price needs the lists, their prices and customers, and the item: a save does not ask that, so here it is new code
  and **has to be written down as `rests`**. "Is it free" keeps its own two permissions, asked for each record (`0352:738`). **No new right, role or grant to a
  person.**
- **The site's small process later:** the same source, asked as a program of the company, never as the person who opened the site. Its rights are made by the owner's passkey, are never more than the signed questions need and never more than the opener holds; nobody gives them by hand, and closing the door ends them (`OUTSIDE-1-SITE.md`, section 7). Outward goes less: yes or
  no (`fits`), never `available`, `segments`, `taken` or `blocked`; an amount and currency, never the list's name or the reason. Every refusal is "ask us". The number
  is shown only if the company says so. For whom it asks is decided by the sign-in; a stranger is nobody's customer and gets the price for everyone, or the item's own.

## 7. The quote is the bill

**One path for time.** The bill goes Generate → `billingServiceReview` → `reviewArrearsCharges` → `quoteBillingCycle` (`domain/src/billing/arrears.ts:914`) →
`calculate`. `billingPlannedPrice` goes through the same `reviewArrearsCharges`, asked for the `whole` (`arrears.ts:605`), so the calendar, started days, minimums,
fees, cheapest combination and the rounding of cents are the same code. The new question enters at `plannedPrice`. For that `reviewService` is cut in two, without a
change of behaviour: *read the record* and *work it out from what was read*. The basket brings its own first half and **builds no evidence by hand**: the function that
makes it (`evidenceAt`, inside `reviewService`) is taken out and has two callers. The 28-day rule needs nothing: it decides when a bill is made (`days28Reached`,
`customization/src/booked-record-draft.ts:262`), and each bill is the running total less what was billed, so together they are the whole.

**One path for goods.** `findStartingPrice` → `startingPriceOf` → `evaluateDerivedField`, on the field the line type stores. No quantity times price of our own: a plain
line rounds half away from zero, one with discounts half to even.

**What the promise is.** The same prices, dates and quantity give the same amount. It is no promise about a price published later: a rule by item keeps its prices from
the recorded hand-over on (`frozen_at`, `0290`), others from the day the time begins. So a request keeps the amount and the moment, and "Make the order" asks again and
shows the difference. A price agreed on the record is how a company holds one.

**Golden tests** (PostgreSQL, made-up types). Each asks first, then saves, hands over, returns, generates until nothing is due, issues, and compares to the cent: (a)
three weeks at 25/100/400/1000, billed at the end and every 7 days: 1,000.00; (b) 38 days from 4 May: 1,400.00; (c) 8 days and 12 hours; (d) 930.00 a month: June
620.00, July 930.00; (e) billed at the 28-day price; (f) over both clock changes; (g) 12 pieces with a customer's list, 30 June and 2 July: 108.00 and 102.00. The
figures stand in `RATE-CARD-1`, `price-days.test.ts` and `PRICE-LIST-ANY-1`. Beside them a random one: any dates, rule and quantity, asked and billed, no difference.

## 8. What can go silently wrong

| Danger | What stops it |
|---|---|
| Clock change, started days, calendar months | Moments are asked, and the days counted stand beside the price. The real start and the rule's zone go in, never a fixed month; a day of 23 or 25 hours is one day (`price-days.test.ts:117`). The block works out no "per month" |
| Two currencies | No total; each currency by itself. A rule in another currency than asked refuses (`pp/billing-quote.ts:606`) |
| A price that starts later, or is for one customer | Chosen for the day the time begins, or the line's own day; the answer says since when. The customer is given or it is "for everyone", and the answer says which. A customer the asker may not read is refused |
| **No price told as free** | Null is a refusal, never 0. A real 0.00 says "priced at 0.00". A test for each refusal that no amount is there |
| **A meter told as nothing** | A meter without readings rates as no use (`domain/src/billing/quote.ts:2296`). The answer must name the meter |
| **40 chairs at the price of one** | A rule that binds no quantity bills 1 for the record. More than one is refused there, never multiplied. Two units are two lines, each rounded, then added |
| Rule of the record above left out (a delivery fee) | Rules of the type the lines belong to are asked too, or named as not in it |
| A discount that starts from the customer | Every field the amount reads must be given or found by its own rule; else refused by name |
| Booked out, or too many | `fits` is the answer, never the bare number (it is 0 for a pool never counted). It is a moment's truth: nothing is held, and the order's own booking decides under its lock |
| Two companies | One company for a question. Thing, customer and rule are checked in it by the database; the item of another company is refused, not priced |

## 9. The smallest first piece: 4a, "Price of the time (before tax)" on saved records

A staff quote with its lines **is** a basket, and I found no page that says what its time comes to before it is billed (only the form that changes dates does).

- **Seen through blocks that exist in 283**: a figure `known: 'shown'`, chosen as a column in a list of one company, and a source of one record (each line, the
  total, every reason) in any part of its page. No page, form, button or address. **No wider catalogue is needed for it.**
- **All of the family, or no total.** `priceForDates` as it stands is not enough: it keeps only the rules of the asked type (`:1319`), so an order whose lines are
  hired would answer "none", or its delivery fee alone as if it were the price. 4a finds the rules of the record **and of its lines** as `readTogether` does
  (`:1068`), and asks each. One refusal, or one line the person may not read, and there is no total; the lines are read raw (`pp/billing-members.ts:76`), so that is
  asked. A line without a price rule is named as not in it.
- **The dates.** For a rule by use, those of the booking, else the record's own. Today such a rule refuses with "no agreed end" when nobody hands it the booking
  (`pp/billing-quote.ts:1515`), also when the record has one.
- **Refused, each in words of its own:**

| Case | Why no figure |
|---|---|
| The rule reads a meter | `wholePrice` drops readings that are still missing and use rates as none (`domain/src/billing/arrears.ts:612`, `quote.ts:2295`): it would look complete |
| More than one is booked and the rule goes by use | The planned use is always 1 (`billing-quote.ts:1603`); the bill takes the quantity of the hand-over (`service-use.ts:246`) |
| It was handed over | From then on real use counts, early, late or overdue. The page points to "Charge so far" |
| Its stage stops billing | Generate refuses it (`billing-generate.ts:1001`), so a cancelled order must not show a price: the same check |
| Priced by what is booked, and nothing is | The price is found by the thing (`billing-quote.ts:680`). So a quote that books nothing yet has no price in 4a; 4d brings it |
| No end, or two currencies | As today |

- Beside the figure stand "before tax" and the moment it was asked: a price published later may change it.
- **In a list** a figure has a note for its reason. A figure on a page drops the note and shows "—" (`apps/web/src/page-part-answers.ts:209`), so a page uses the
  source of one record.
- **To be cured with it, found in 283:** the entry "Figures of this record" also offers figures that are known for shown rows only (`cm/page-entries.ts:112`), and
  `figuresOfRecord` calls the half of the reader they do not have (`pp/engine-figure-read.ts:121`). By reading: with "Charge so far" chosen there, **every** figure of
  that part says "Could not be read just now". It should ask `shownFigure` for those. First a test that shows it; nothing wrong is told, so 283 need not wait.
- **Size (an estimate):** 350 to 450 lines and tests. No migration, right, release byte or new kind of change. It **waits for 283**.
- **Tests before it lands**, on made-up types: golden (a) to (g) of section 7, asked and then billed; a header with lines and a fee; one refused line; one that may
  not be read; a meter; 12 pieces; nothing booked; handed over; a stopped stage; two currencies; goods beside hire; a second company; a role kept to its own
  records; a role without prices.

## 10. The slices after it

| # | What it adds | Migration |
|---|---|---|
| 4b | `given` in the catalogue, and the block "Try it"; its first source is **Is it free** (no money, the count that exists) | none for the read; one closed row, as every new block |
| 4c | The price of time that is not saved: `reviewService` cut in two; rules without "priced by" and without a customer's own rhythm | none expected |
| 4d | Rules priced by item or group: a database read that is told the item, checks its company and finds its group as today | **yes, Critical** |
| 4e | Goods from price lists, and time and goods in one basket with one total | none expected |

The parts `dates` and `basket` of an outside page use the component of "Try it" later. An answer becomes a record in slice 6, not here.

## 11. Tests and controls

Made-up types the code never names: a thing let by the hour, a kind let by the day, a pool with a quantity, a visit with one price and no thing, a sold thing; each with
a second company, a second customer and a role without prices. Controls, each red for its own reason:
1. The basket is priced with a fixed start instead of the asked one. 2. A quantity the rule does not count is multiplied. 3. A line without a price counts as 0.00 in
   the total. 4. Two currencies are added. 5. The price of another customer is told. 6. The item of another company is priced.
7. A role without the price reads gets an amount, or the name of a list. 8. A meter is left unsaid. 9. The basket makes its evidence by another function than the bill.
   Until 4c, controls 3, 4, 7 and 8 hold for 4a.

## 12. For the owner, and what was not verified

**Nothing in 4a to 4e needs a yes:** no new access, no tax rule. A yes stays needed for the logins and the opening (slice 5) and for tax in the answer. For slice 6: may
a company promise a stranger the shown price for some days? Advice: no, the order asks again and shows the difference.

**Not verified:** nothing was run, so all amounts here come from tests and records, not from this path. Whether `reviewService` can be cut in two without moving a byte
of a review. Whether a rule with a meter gives a planned price at all or refuses. Whether minimum terms and time paid ahead come out right for an invented use. How long
25 lines take. Whether one snapshot can hold both questions. 283 may change before it merges; its other readers of `engine-sources` were not all read. The older ranked
price was only read as far as its lock.

## 13. Written down on 29 December, not built

**For the visitor piece (slice 5), a requirement.** Outside, every reason that names a price list, an agreed customer price, a stage of the record or how many
are booked reads **"Ask us"**, and nothing of the reason goes out: not in the text, not in the source of the page, an address, a log a visitor can read or another answer
of the same question. The same holds for what stands beside a total: no name of a rule, a least amount, a deposit or a rule that no button bills, unless the company
chose to show that. It is built **with the door**, in the one place where an answer leaves the company, never in each block and never as a second calculation.
- *Its test, on a made-up type:* one record for each case (two lists that fit equally well, a price agreed with one customer, a stage that stops billing, three booked, a
  meter, nothing booked, handed over). Asked as staff, each gives its own reason. Asked through the door, all give "Ask us" and nothing else; the whole answer is searched
  for the names of the list, customer, stage, rule and meter and for the number, and none is there. The time it takes does not say which case it was.
- *Its control:* the door hands the reason on; the test is then red for the first name it finds.
- *Before it opens:* the two seconds are asked for each record inside a group too (done on 29 December); a visitor's first record still has no limit, so the door needs one.

**For the join with main** (from the review of 28 December; main 5d5a975ddf meets the money files more than the four branches do):
1. `billing-quote.ts` is a real conflict. Main has `askingTheRecordOnly`, the same as `recordsOfQuotes` here: keep **one, main's**, and let `price-of-time.ts` and the
   test `price-of-time-again` use it. Keep both `calledOff` in the evidence and `asOf` in the answer. Main's `start: planned?.start ?? booked.start` stays, beside
   `booked` as it is worked out here. New since the review: `asCharged`, `beforeWork`, `least` and `pricesAsCharged` stand in the planned branch alone; keep them there.
   Since DATES-PRICE-1 `asCharged` also tells the `cursor` the next charge is made at, `asksLeast` asks for `least`, and the answer's `issued` goes by the
   caller's own `since`. In `charge-so-far.ts` `priceForDates` asks its amounts by `nextOf` and its balances by `priceOf`: keep both. `takenBack` is in `billing-corrected.ts`.
2. Main leaves out the time after a record was cancelled (`called-off.ts`). A cancelled line that never went out then comes to 0.00 without a word, inside a total. The
   amount is right: add "It was cancelled", with a test of one cancelled line of two.
3. `storageOf` moved to `release-payload.ts` and is passed on by `charge-so-far.ts`: the import here still holds. In `engine-source-list.ts` keep `shownFigureValues` in
   place of the old loop; in `page-part-answers.ts` keep `revision: record.revision`, or this figure reads "could not be read". In `engine-answers/` keep both sides.
4. Shards 850 to 854 are taken elsewhere (850 to 852 by TAX-IN-COST-1 and BATCH-286): give the five files here new numbers. In `ci.yml`, `package.json`, both composition
   roots and `surface-runtime.ts` keep every gateway line.
5. After it run: the five `price-of-time*` files, `charge-so-far*`, the tests of cancelled charges, `billing-binding-possession`, `several-units-bills`.
