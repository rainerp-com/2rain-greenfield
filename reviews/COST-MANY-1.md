Verdict: REVISE
9b3e9487d59e1ad5985010c837113a94691cfce8

Independent review, round 2, by reading only; nothing was run. Range: the seven commits b57007b49..9b3e9487d (no merge among them). Most of B1 is closed at the cause. One case the ruling names is still open: a type reached only through a linked record is named only when it collects cost, so a plain "Together" can still leave out invoiced money. The fix is small and needs no migration.

## Blocking
**B1, what remains. A billed type reached through a linked record is not named, and the line still reads a plain "Together".**
`packages/postgres-provider/src/record-linked-figures-read.ts`, `linkingCostTypes`, last loop: `if (collecting.has(from) && !leftOut.has(from)) leftOut.set(from, 'chain')`. A type that does not collect cost is passed over in silence. That is how every new type starts.
- **Example.** Units, Jobs and Rental orders collect cost. The owner adds "Damage claims" with lines, a link to the rental order and a Bill button, and does not tick cost. Rental 1 on Loader 1 is billed 70.00 with supplies of 2.50. Its damage claim is billed 200.00. Loader 1 then reads `Together | 70.00 | 2.50 | 67.50`, with no "Left out" line. The true figures are 270.00, 2.50 and 267.50.
- The same type linked straight to the unit is named and turns the line into "Together, of the records counted here". So one step away is said and two steps away is not.
- The page does carry the standing sentence "... or links to one of these records is not counted", so it is no longer wholly silent. But the ruling asks for each such type by name, and never a plain "Together" while one is left out. The record says "It names every type left out", which is not true here. The narrower rule stands only in a code comment of `record-linked-figures.ts`.
- **Second form.** A type whose LINES name a linked record (claim lines naming the rental). Its own parent link is skipped, so the header type is never reached, even when that type collects cost or is billed.
- **Fix.** Name a type reached through a linked record when it collects cost OR something of the release bills it. The release says so: `billedTo` in `record-invoiced-read.ts` works it out already (Bill, Collect, price rules). For a line type, ask that of its header and name the header. Do not name the rest: "Deposits held" links to the rental in the test company, carries no invoice, and would make every total read as partial. Give it a true reason, for example "reached only through a linked record".
- **Tests.** In `cost-many-left-out`: a type without cost, with a Bill button, linked to Lets: named, and no plain "Together". The same type without a button: not named. A type whose lines name a let. One control that puts back `collecting.has(from)` alone.

## B1, the other cases: closed
- **Linked type without cost, the own type, a type that only books:** named from the release with the reason, whether or not a record exists.
- **Booking with an empty link, or another unit's link:** counted in words while it is live, and never a plain "Together".
- **Ended booking:** the read no longer says which unit it was; the answer is "not certain", never "none".
- **Cancelled booking:** left out rightly. Only a held or confirmed booking can be cancelled, so the unit never went out on it.
- **More than 50** linked records: no figure at all. More than 50 of the type that do not link here: not certain. The list stops at the 51st.
- **No right to read bookings:** asked first; no number, no denied row, and the same answer whether or not bookings exist.
- **Another company:** every read carries the page's company, and the booking engine refuses a unit of another company than the order's. **Another currency:** own rows, never mixed.
- **No table at all** where no cost-collecting type links here, so no "Together" either.
- **Skipped links** (`posts`): stock slips and their returns, manual journal lines, and invoice or bill lines that name a cost record. Their cost is already on this record. None of these can itself be billed, so the skip hides nothing. A posting rule's link is not skipped: that type is named.

## What a person may learn
Nothing found about records they may not read. The kind of last line depends on the release, or on orders and bookings this person may read; a missing right gives the same words every time. Names of record TYPES are shown to people who may not open them; that is set-up, not records. Labels and notes are escaped.

## Page time and failure
- For each linked type that can book: one or two list pages, then at most 50 records with two booking reads each, four at a time, on top of the 50 linked records. It is bounded, but only the linked half was measured (1.1 s for 50, nothing posted).
- A refused or timed-out read is caught per record and per type and becomes "not known" or "Not shown". What stands outside the catch only walks the release in memory. By reading, the page cannot fail from this packet.

## Figures, by my own arithmetic
- Bought 10 x 2.50 + 5,000.00 = 5,025.00. Job half: 45.00 - 3 x 2.50 = 37.50; stock 5,017.50. Rental half: 70.00 - 2.50 = 67.50; job 0.00 - 7.50 = -7.50; together 70.00 - 10.00 = 60.00; stock 5,015.00; debits and credits 5,095.00 each. All as asserted.
- Service test: 15.00 + 2.50 = 17.50; 70.00 - 17.50 = 52.50. Right.

## The red control `tio-rental-billed-agreed-time`
- **Cause: the clock, not this packet.** The test types "two days from now" twice: when it quotes the rental, and again when it books the unit. With the control's change (bill to the agreed end), the engine refuses when the two ends differ (`service-use.ts`, "This record ends on ..., but its booking ended on ..."). Then there is no Confirm button and the declared message never appears. It goes red for the declared reason only when both are typed in the same clock minute. The GitHub log fits: Review is pressed, then it stops at "Confirm Generate charges"; the restored run is green. I inferred the refusal from the code, because the log does not print it.
- **The present tip does not cure it.** Test, control and both lines are unchanged (`three-in-one.ts` 313 and 366). THREE-IN-ONE-1 2c352ce08 does not either (357 and 435), and its longer wait at the approval makes the red likelier. BOOKING-EDGES-1 still types the second end too.
- **Cure, in THREE-IN-ONE-1 or at the join:** book with the very end the quote was given. It does not block this packet.

## Round 1's smaller points
F1 split, 165 s and 200 s (the ruling said under 200; the wait for a booked minute can add 15 s). F2, F3, F4, F5, N2, N3 and T1 done. N1 measured in part. T2: the own type is now tested; a second company and a cycle are not, and the record says the first.

## Tests and controls
- All eleven controls are genuine: text once, the change removes what the claim names, test name and message exist. The 124 controls of any packet that point at a file changed in this round still find their text once.
- Two older controls of this packet were re-pointed with the same change. No older test is weakened. The five older three-in-one journeys keep their configuration; `buy` presses the same fields as before.
- No migration, grant, permission, limit, reader rung or dependency changed. `ci.yml` and the lists only gain shard 209. No industry word in what runs.

## Notes, not blocking
- N1. **The plain "Together" will be rare.** With two units, once one rental of Loader 2 has come back, Loader 1 reads "of the records counted here" for good, although nothing is missing. No sentence says why. Add one for "not certain", such as "Some bookings could not be checked." The record admits this only for "a large fleet".
- N2. An archived order that does not link here also makes the answer uncertain: the booking read is not asked for archived records.
- N3. "they link to this record" and "they book this record" are said of a type also when no such record exists. "can link to" is always true.
- N4. A posting rule's type is called left out, though the cost its rule posts to this record is in the first line.

## Join notes
- **THREE-IN-ONE-1 2c352ce08.** Text conflicts: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` and its own record. Its unit test "gap R5: once jobs collect cost, no second record type can" must become this packet's; git takes this side by itself, check it. Rows R4 ("partly") and R5 ("blocked") must turn to this packet's words.
- **The same join breaks figures without a text conflict.** Its rental price is now 25.00 for a started hour, not 45.00 for a day. `three-in-one-profit-rental` must then read 50.00 billed, 47.50 for the rental, together 50.00 less 10.00 = 40.00, receivable and revenue 50.00. Its new "Rental clerk" role stays in the costs configuration.
- **BOOKING-EDGES-1.** Conflicts in generated lists only. Hold then starts from the order's dates; re-run `three-in-one-profit-rental`. Its 0231 and shards 208 to 211 clash with other branches' numbers.
- **HOURS-TO-BILL-1.** Its billed hours are found by the same reader, so the linked table shows them as invoiced while their labour cost is not in it: keep "time recorded are not in these figures". Conflicts: lists and the three-in-one table (R3 beside R4 and R5).
- **CREDIT-PART-1.** Real conflict in `three-in-one-setup.ts`: it adds `composeSteps(steps)`, here `composeThreeInOne(steps)`; keep one, and let the costs configuration carry its two new steps. "Credits given later are not in these figures" stays true and must stay.
- **UNIT-EXCHANGE, later:** after an exchange the live booking names the new unit, so the first unit would read a plain "Together" for a rental without a link. No such button exists today.

## Not verified
- Nothing was run: no test, control, typecheck, page or CI. Times and gate counts are the lane's.
- The reading time with 50 records that do not link here, or with posted costs; the hosted time of the two profit files.
