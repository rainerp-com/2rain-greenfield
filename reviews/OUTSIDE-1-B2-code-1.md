Verdict: ACCEPT
3e4796b1f8704c415a0ceab4708548ec891062d1

Read with git only: the difference from 11e59466a6 (B1, accepted) and the text around it. Nothing was run. RULE ZERO is kept: one question for each type that a stored price rule bills by time; no type, page or trade is named, and the part "Try it" knows neither prices nor bookings.

## Musts

None.

## Shoulds

1. **A long question holds up everybody else for seconds, and it was not measured.**
   `time-price-question-read.ts:303-322`; the calculation at `billing-quote.ts:1971`.
   - How it goes wrong: all lines wait for one read of prices. When it comes, all are worked out one straight after the other. For a saved record two more reads stand between the prices and the calculation; here there are none, so the program serves nobody else meanwhile. 25 lines of nearly five years at prices per hour, day, week and month: up to 2 seconds, and then the line that was begun. A page can hold four such questions, and each reading of the page asks again.
   - The record's "25 lines, the most there can be: 50 to 66 ms" is for 17 hours to 18 days, not for five years.
   - Cure: give way before each line (`await nextTurn()`, as `admit` does in `charge-so-far.ts:380`), then look at the clock. Measure 25 lines of five years with hours, and write that down. If one line alone takes long, lower the five years.
   - The 2 seconds and "It took too long" have no test. `answer` takes a clock already; one test with a clock that jumps. Do this before `asks` is opened.

2. **A customer's number in capitals gives the price for everyone, under that customer's name.**
   `time-price-question-read.ts:315`; the value leaves `engine-questions.ts:215` as it was typed.
   - How it goes wrong: names are looked up in small letters, so the customer is found and shown. The prices are looked up by the exact text, so their own price is not found. Case: own price 140.00, for everyone 200.00: the page says "Customer: Vellum Ltd" and 200.00, and the bill says 140.00. The form never sends capitals; only an address typed or pasted by hand does.
   - Cure: in `given`, small letters for every ask of a record. One test.

3. **Above the highest number no reason is given, and the starting value is 1.**
   `engine-questions.ts:247`; `declare-first-page.ts:344`.
   - Case: a rule that counts how many, the box left at 1, somebody asks for 3: "Ask us", nothing beside it. That looks like a price that cannot be told. For a price nothing has to be hidden there. The label at that box ("finds how many there are") is also not true of a price.
   - Cure: a question of amounts says "More than may be asked here" there. The label says which half is for "Is it free".

4. **A fault of the program reads like an ordinary reason.**
   `time-price-question-read.ts:196-213`.
   - A lost connection or a mistake in the code becomes "Its price could not be worked out" and stands in no log. A saved record does the same, so nothing is worse than today, but a fault would never be noticed.
   - Cure: write the kind of the error to the log, without its message.

## What holds

**1. The cut of `reviewService`.** Compared line by line, old and new.
- The same reads in the same order: the record and its parent, losses, the refusals about start, zone and customer, the number, the rhythm, the prices, the time it was cancelled, then what is billed. No lock is added, moved or dropped. This function takes none itself.
- `row`, `base`, `read`, `roles` and the request reach the second half unchanged. The revision that a bill is held against is made of the same two numbers. `sourceQueryId` is the same query.
- Only one thing moved: "this program is too old for the rule" is asked after four other checks that give the very same error.
- Bills, planned prices, credits, corrections, stops and lines let go take the old path to the letter. For something not saved, four reads are left out (cancelled, billed, lost, used); each would have found nothing.
- Something not saved can never become a bill: it is refused at the start of the second half and once more before the bill (`billing-quote.ts:1112`).

**2. The answer is the bill.**
- One calculation, one maker of evidence, cents added as whole numbers. The start, the end and the rule's own clock go in, so days of 23 and 25 hours come out as on the bill.
- Least amounts, fees and percentages are in it and said. Two currencies, a meter, "priced by", a rhythm of the record or customer, and a rule by another customer or other dates are refused.
- 0.00 is never told for "no price". A real nothing says 0.00. One line without an amount, and there is no total.
- Honest limits stand in the record: the rule may change, a price may be published later, down time that comes later.

**3. Who may learn what.**
- It rests on the same reads as "Charge so far" (`ruleReads`) and on the type itself, asked before anything is read. The database asks again.
- A hidden customer and one that is not there give the same words, and the engine is not asked. So those answers come sooner; for staff that does not matter, for outside it does (B1's conditions).
- Reasons are keys. The sentences hold no name and no figure. Nothing else of an engine gets past the door, in the reason, the note, the amount or the currency.

**4. It saves, holds, locks and books nothing.** It reads in one snapshot that cannot write; a test compares the tables before and after.

**5. Closed.** B1's word `asks` closes it in the program and in the database, alone and in a set. No second door: the page's own part says what is asked, never the address, and the assistant has no tool for it.

**6. Tests and controls.** The bills are made the ordinary way and compared to the cent, with random times and prices, on made-up types. All 8 controls and B1's changed one find their text exactly once, and each reason is its own. No test is weaker, no limit is higher. `ci.yml` has the same shards in another order.

## For the join

**B1 is not in BATCH-296, and not in 302 (6b181620b8).** It is in 297 (33c4ec226d) and in 298 (f9ed5ec22f), each time from 11e59466a6 exactly.
- So B2 must not go into 302 as 302 stands now. It would bring B1 raw, with migration 0420, reader 309 and 21 old evidence files, beside the B1 of 297. Either take 298 as a whole into 302 first and then B2, or put B2 in a batch that stands on 298.
- Numbers clash there: B1's migration is 0438 in 297 and 0442 in 298, and 296 and 302 use 0438 to 0448 for other things. The one that lands last numbers anew, and the closing row `('declareFirstPage','$.**.asks')` must stand in the last text of `staff_member_closed_part`.

**`billing-quote.ts`: the same file, bde690c9ed, in all of 296 to 302.** Against B1 it has three changes, all "read together for a page" (CHARGE-SPEED-1):
- `letGoOnPage` in place of `letGoLines`: goes into `workedOut`, in the `planned` half. With nothing billed it reads nothing, so something not saved asks no more than before.
- `billedCoverageOf` and `issuedStartOf` read by sets: they stand outside both halves. Take 296's.
- Nothing goes into `readService`.
- I put the two texts together outside the repository: no conflict, and `letGoOnPage` lands in the right place. All 17 controls of 302 and B2 on this file still find their text once. The import of `LetGoLines` goes. The type check has to say the rest.
- `charge-page.ts` of 296 also changed how rows wait for each other. After should 1 look that a line that gives way does not hold up the others.

**Conflicts with 297 and 298**
- `first-page-words.ts`: 297 has its own `tried(part)` inside `inOrder`. Put B2's two sentences there (`tryWords`), or the approver reads "Yes, No, never how many" of a price.
- `declare-first-page.ts`: keep 297's words about the panel at the side and B2's "or what a time would cost". Measure the assistant's first call again (limit 16,384 bytes).
- `ci.yml`, `package.json`, `reachability-producers.ts`, `repository-hygiene.test.ts`: make again with `regen-shared`.
- `OUTSIDE-1-B1.expected-red.json`: keep the batch's migration names; take only B2's new text of `which-answer`.
- `try-it.ts` joins by itself; keep 298's `undefined` in `control`.
- Shards 827 and 878 are filled by others too. Take new ones, after the last of the joined tree.

**For whoever opens "A page of your own".** B1's open point grows: its form sends an empty `asks` as soon as a design has a question, and now a price rule is enough for that. Both locks look for the word alone, so there also a page that asks nothing stays closed. Look for a question inside instead.

**Run after the join:** the three `try-it-price*`, `try-it`, `-count`, `-clicks`, `price-of-time*`, `charge-so-far*`, `charge-speed`, `price-of-new-dates`, `hire-corrections-bills`, `rent-stops-bills`, `credit-ahead-press`, `cancelled-charges`, `lost-unit-*`, `several-units-bills`, `bill-at-cap`, `staff-open-kinds`, `staff-open-sets`, and B2's 8 controls with B1's `which-answer`.

## For the owner: what is new

- On a page your company made, staff can type from, until, how many and, if they like, a customer, and read what that time would cost: "CAD 1,000.00 before tax". Several lines give a total. Nothing is saved, held or booked.
- It is worked out by the same calculation that makes the bill, so both agree to the cent as long as dates and prices stay the same.
- Where it cannot be told, the page says your own words, such as "Ask us", mostly with a reason. It never shows 0.00 when there is no price, and never a total with a line missing.
- It cannot be told yet where the price depends on the item, on a meter, or on how often a customer is billed.
- Whoever may read these records and the customer can ask for that customer's own price, also before there is an order for them.
- No new right, login, role, table, function or setting. All of it is closed. Opening it one day needs your yes, and that yes opens "Is it free" and prices together.

## What I could not check

- No test was run. That the lane's tests and controls are green is its own word; the full run is GitHub's.
- The seconds in should 1 are my estimate from reading, not a measurement.
- The two designs are not on `claude/lane-briefs`, as I was told; I read them on `origin/packet/OUTSIDE-1-SITE` (docs/design-notes).
- For the join I once asked git for a trial merge (`git merge-tree`). It changed no branch and no file, but it left some loose objects that nothing points to in the git folder of `2rain-fix242`. Git clears them away by itself. I should have done it outside from the start.
