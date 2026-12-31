# OUTSIDE-1-B2 — "Try it" also answers what the time comes to

Status: BUILT
CI tier: pull request
Branch `packet/OUTSIDE-1-B2` from `packet/OUTSIDE-1-B1` at `11e59466a6`. Design: `OUTSIDE-1-SITE.md`, section 16 (row B2); `OUTSIDE-1-PRICE.md`, sections 3 to 8 and row 4c.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? B1's part "Try it" on the company's own page, with one more row in the list of questions. Yes, by hand and by talking. No page of ours, and no shipped code names a type.

## FOR THE OWNER
- **No new function in the database, table, login, role, right, grant, setting or migration.** The schema picture is untouched.
- **What a person can do with it, once it is opened:** staff type from, until, how many and, if they like, a customer, and read for each line what the time comes to: "CAD 1,000.00 before tax", with a total. It is worked out by the very calculation that bills it. Nothing is saved, held or booked.
- **Where it cannot be told** the page says the company's own words ("Ask us") and one sentence why. It never says 0.00 for "no price", and then there is no total.
- **What stays closed:** all of it, by B1's word `asks` of "A page of your own", alone and in a set. **Whoever opens that word one day opens prices with it:** a word of its own for prices needs a migration, and this row has none. Nothing opens for people outside.

## What carries it, and what is new
- **`reviewService` is cut in two** (`billing-quote.ts`): `readService` reads the saved record, `workedOut` finds the prices, makes the evidence and calls the calculation. A bill, a planned price and this answer all go through `workedOut`; the question only brings its own first half (`billingUnsavedPrice`, `time-price-question-read.ts`). There is no second calculation and no second maker of evidence.
- **A question may answer an amount** (`engine-sources.ts`, `amount`). An engine gives a decimal and a currency; a reason or a note it names by a key alone, and the sentence is the catalogue's. The one door (`engine-questions.ts`) lets nothing else out, and adds the total itself: only where every line has an amount, in one currency.
- **One question for each type that a rule bills by time** (`time-price-question.ts`). It rests on every right of the rules (`ruleReads`) and on reading the type; who lacks one does not meet it. A customer who may not be read is answered like one who is not there, without a reason.
- **Reused, not made again:** the database read of prices by customer alone (`billing_quote_terms_page`), the page reader that asks it once for all lines, B1's part, form and page.

## Decisions, one line each
- Refused with a reason: priced by item or group; a rhythm the record or customer may set; any meter; two currencies; rules of one type that go by other customers or dates; a rule whose clock is not the company's; more than five years; a number no such record could hold.
- More than one is told only where every rule of the type counts how many. By use a bill counts what is handed over, so there it is told for one.
- Two alike lines are two amounts, each rounded, then added: B1's putting together of lines is for "is it free" alone.
- What the record above, or the lines below, are charged for is named as not in it. Fees and least amounts are in it and said, without their names or figures.
- The boxes "Said for yes" and "Said for no" are not used by a price; their labels say so.

## The answer beside the bill (`try-it-price-bills`)
Random times and random prices, always the same ones (`TRY_PRICE_SEED` takes others): six types (billed at the end, every 7 days, by the calendar month with a fee, as soon as the 28-day price is reached with percentages, 28 days ahead with a least time) and one that counts how many. Each is asked twice, then saved, handed over, returned, billed until nothing is due and issued: the same to the cent, also over both changes of the clock and at one customer's own price.
**Pauses:** the question has no box for one. A thing whose charge was stopped before its return is billed as what was answered for the shorter time, three random ones. Down time in the middle that comes later makes the bill lower than the answer.

## Controls (`test/evidence/OUTSIDE-1-B2.expected-red.json`, 8), each red for its own reason and back
`outside-b2-` `fixed-start`, `quantity-multiplied`, `no-price-as-nothing`, `other-evidence`, `words-as-amount`, `total-of-the-rest`, `hidden-customer`, `meter-unsaid`. B1's `which-answer` points at its line again and is red.

## Test it yourself (in the local demo; the real sign-in keeps it closed)
On a type with a price rule and published prices: Customize, "A page of your own", under "Question 1" choose "What the time comes to: …", place "Question 1", activate. Ask for two times. Then save the same thing, bill it, and compare.

## Times, in the sandbox, over HTTP (ten readings; half under, and the longest)
A page of four questions, not asked: 49, 51 ms; with two lines asked: 61, 64 ms. The answer alone for 25 lines, the most there can be: 50 to 66 ms. After 2 seconds the lines not begun say "It took too long".

## What ran on this tree
- **PostgreSQL, 44 files, all green, at most three at once:** the three new ones (32 tests); `try-it`, `-count`, `-clicks`; six `price-of-time*`; four `charge-so-far*`; `price-kind`, `lost-unit-bare`, `-dates`, `engine-role-binding`, `hire-corrections-bills`, `-owed`, `batch-268-corrected`, `billing-binding-possession`, `several-units`, `-bills`, `-joined`, `-kind`, `rent-stops-bills`, `price-of-new-dates`, `billing-rhythm`, `fee-with-time`, `-rhythms`, `credit-ahead-press`, `cancelled-charges`, `bill-at-cap`; four `own-pages*`, `first-page`, `outside-door`, `staff-open-kinds`, `staff-open-sets`.
- **Unit, integration, compiler:** the 47 files that name what changed, 753 tests, green. Both type projects, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`, preflight.
- **Architecture, whole:** green but for six cases this sandbox cannot run: four "matrix ..." in `dependency-boundaries` and `repository-hygiene` (a real Docker), and two "cannot record its (own) lease" in `test-lock-observability`, which B1 traced to this sandbox working as root.
- Not run: grants, migrations, trust-substrate and the files about logins, for there is no migration; the full run is GitHub's.

## Limits, and for whoever opens or joins it
- Before `asks` is opened: read B1 and this one together (see above).
- A type with a rule that counts how many and a fee that does not is told for one only, though its bill could be told.
- An unexpected failure of the calculation reads "Its price could not be worked out", as on a saved record; it is not written to a log.
- The days counted stand beside no amount: the calculation does not hand them out, and counting them here would be a second one.
- **B1's conditions for C7 hold here too.** Outside, every reason must read "Ask us", and the time of an answer still tells a refusal from a price. Customers must never be named by the site.
- **For the joiner:** `ci.yml` differs by the order of its shards alone; make it again with `regen-shared`. `billing-quote.ts`: what others add to `reviewService` goes into `readService` (what is read of the record) or `workedOut` (all that follows). For B3: `whyNever` holds the refusal of "priced by", `workedOut` a guard against it for what nobody saved.
