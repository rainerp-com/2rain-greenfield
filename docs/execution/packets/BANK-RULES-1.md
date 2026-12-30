# BANK-RULES-1: a row of a source fits this condition, so make this

Status: DESIGN
CI tier: pull request
Branch `packet/BANK-RULES-1` from packet/BANK-LINES-1 at 7319b5eefe. Critical: money, one migration (0439 was named; the loader refuses a gap, so 0414 behind BANK-MATCH-1's 0413). Nothing of it is built yet.
**A company adds this by** placing "Rules for bank lines" where it wants them, or by saying a rule in one sentence, **sees then** its rules and, on a line, "Book", **and without it** a line can only be matched, and nothing asks about rules.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? Conditions (`condition.ts`), lists over a source, the button block, and one new part of a design, "Row rules". The nearest block, the company rule (`company-rule.ts`), stands on a move of a record and never posts, so it cannot be widened to rows that are no records. The proof is a second source without money: rows of "Harbour logs", a type the test makes, make a "Berth check", another one.

## 1. A rule (kept in the design, `rowRules`)
| Part | What it says |
|---|---|
| `source`, `when` | rows of which source of `engine-sources.ts`, and a condition in the shared form over its columns |
| `make` | a record type of the design; each field from a column of the row, or a fixed value |
| `parts` | for a type with lines: one line each, with its fixed values (account, side, marks) and **how much**: an amount, a share in percent, a percent of a figure of another source (a balance), or **what is left**. The last part is always what is left |
| `then` | the type's own acts on it, in order: ready, post, or a move. Each is an entry of the step catalogue with its own right |
| `alone` | "always ask" (the start), or by itself when the proof is exact |
| `once` | at most one row in a week or a month; the next one asks and names the first |

- "Any entry" is then the journal, a record type with lines like any other: `make` = journal, `then` = ready and post. No code names it. The line of the row's own account is one of the parts; its account is a column of the row.
- **Two things are added to the shared conditions, for every block:** a text **has these words** (whole words in order, without case or accents: "RENT" is not in "CURRENT"), and a day **is from the 1st to the 7th of its month**. Both have the evaluator, the statement in SQL and the words; one test asks both halves the same rows.
- **Splitting is fixed code** in whole cents: shares are rounded half to even, the last part takes the rest, so the parts are the row's amount to the cent. A part that comes to 0.00 or turns its sign is refused. Fuel 100.01 at 80 to 20: 80.01 and 20.00.
- **Loan:** interest = 6 % a year / 12 of the balance of the loan's account at the end of the day before; principal is what is left. 1,000.00 with 24,000.00 owed: 120.00 and 880.00; the next month 23,120.00 is owed: 115.60 and 884.40. A lender that counts by days differs by cents: then the company types the amount, or lets it ask.

## 2. One press
In one transaction (`commitConfirmedSteps`), all or nothing, for one row:
1. Hold: the row's own key, then what its source holds (for a bank line its account, alone, as BANK-MATCH-1 does). So the lock order of BANK-LINES-1 stands: company, account, reconciliation, the writer's, the totals.
2. Read again: the row, the rules, the proof. Not what was shown: "Something changed since you looked."
3. Make the record, its lines and the acts, each by the operation a person would press, dated the day of the row.
4. **Tie:** the source is asked to take what was made. The bank half matches the line with the entry of that record on its own account, whole, by BANK-MATCH-1's act `match`. So a line is booked only as a part of ITS match. The difference rule is not used: the match writes no second entry, and "one entry per transaction" holds.
5. Keep: one row in `platform.row_makes`.
If the record posted nothing on the line's account (a company's own record, a draft), it is made and kept, the line stays open and says "Made: Berth check 12, not in the books yet". The finder of BANK-MATCH-1 finds its entry later.
**`platform.row_makes`** (append only; only the undo is filled in): company, source, row, the record made, by which rule and the rule as it was then (its text and digest), the release, the proof, by whom, by hand or by itself, undone when and by whom. **The wall: one live row for each source and row** (a unique index). Its writer believes nobody: the record has a change document of this very transaction, as `record_file_import` asks it.

## 3. Which rule, and is it exact
Of the rules of the source, those whose condition is true:
- **One:** it is proposed. **Two or more:** nothing is chosen: "Two of your rules fit: Rent, Office. Choose one."
- **None:** the best guess is a rule of which exactly one part fails, with it: "Rent fits but for the amount: the rule says 850.00, this is 851.00." Never booked by itself.
**Exact** = all four of BOOKS-PLAN: **(1)** one rule fits, and nothing open could be the line instead: no entry on the account, no paper, no move between own accounts (the finder of BANK-MATCH-1, both sides); until its slice 2 is merged nothing is exact here. An open rent bill of 850.00 therefore asks: booking the rent again would count it twice. **(2)** the parts add up to the cent. **(3)** the company's rule says so. **(4)** the day is in the rule, and `once` is not used up.
**A rule goes by itself only if it names an amount**: exactly, or "at most". Without one Customize refuses `alone`.
Then the company's limits (`agent_limits`): the act is asked of `planMay` with its kinds, the record type and the amount, with nobody there. A limit that asks or forbids makes the row wait, and says which.
**The proof kept:** the row as read, the rule, the four answers, how many rules and open things were seen, the limits read. BOOKS-PROOF-1 shows it.

## 4. By itself, closed
"Book what the rules know" is one act on the whole list. A person reads every row, entry and reason, and says one yes for those ticked. The same act without a person takes only exact ones, each row in a transaction of its own, so one refusal stops no other. It runs as an AI run of a signed-in person (AI-BASE-1), with that person's rights read at each row, never wider. Nothing starts it: no clock, no kind of work is registered, and it stands on the owner's list. A robot of 0245 cannot give a posting its yes (`confirmation_grants`), and that stays so.

## 5. Undo
**One press, "Undo the booking"**, in one transaction: the make is marked undone, the match is undone, then what was made is taken back by the undo of the act that ran (a journal is turned back on the day of the press; a draft is archived). If something happened with it since, all is refused and says which. The row is then open, and the same rule asks: it is not booked by itself a second time.
- "Undo a match" and discarding a statement refuse while the booking stands: "This line was booked. Undo the booking." Turning the journal back on its own page is refused already while it is matched ("bank.entryMatched"). So neither half goes alone.
- A finished reconciliation, or a match in a closed month, answers as BANK-MATCH-1 does.

## 6. Making and changing a rule
- **One kind of change, `declareRowRule`** (add, change, take off), for the form and the assistant alike. It stands on the list that waits for a review of its own. The assistant's first call pays for it with shorter words elsewhere.
- **Before the yes** the review shows what the rule would have done with the rows of the last 31 days: how many fit, each with its parts, which almost fit and why, and where another rule fits too. It is read with the rights of who looks, writes nothing, and says so if some rows are kept from them. At most 500 rows are shown; more is said.
- A rule that was changed or taken off touches nothing that was made: the make holds the rule it had. A rule whose account is archived, or whose field is gone, waits and says so; it never picks another.
- **After the second time.** When a person books by hand what they booked the same way before (same source, same parts and shares, words in common), fixed code works out the rule: the common words, the amount if it was the same, the days if both lie in one week of the month, once a month. The assistant or the page asks "Make this a rule?". It is a draft of `declareRowRule` like any other, and a person says yes. It proposes a condition that fits both rows and no other row of those 31 days, or says nothing.
- **Earlier choices** come from CHOICE-MEMORY-1: the words of the line stand in the memo of the journal, so a company that says "Account starts from what was chosen before when Memo is the same" gets the account filled in on "Book". The memory compares whole values only, so the rule after the second time reads the makes themselves.

## 7. What a person reads and presses
Source "What was made from rows": row, rule, record, by whom or by itself, undone. Source "Rows and their rules": the row, the rule that fits or almost fits, the reason. Buttons: Book (by hand: record type, parts, marks; a rule fills it in), Book what the rules know, Undo the booking.
**Refusals:** "Somebody booked this line just now." · "The books are closed through 30 April." · "Account 6050 is not in use." · "Two of your rules fit: Rent, Office." · "The parts come to more than the line." · "Your role does not post journals." · "This rule was changed since you looked." · another company: the row does not exist.
**Rights.** Each step asks its own right of the person: read the source, make the record, post, match (`bank_reconcile`). By the tick of who prepares the month nothing is booked.

## 8. For the owner's list (new, none given yet)
| Function | Login | What it does and asks |
|---|---|---|
| `platform.row_make_keep` | `north_star_runtime` | writes one make; asks that the person made that record in this transaction, in this company |
| `platform.row_make_undo` | the same | marks one make undone; the same right as the act it takes back |
| `north_star_internal.row_makes_source` | `north_star_module_runtime` | the list of makes; only those whose source and record type the person may read |
| `platform.bank_row_hold` | `north_star_runtime` | takes the lock of one line's account; asks `bank_reconcile` |

One table, no login may touch it directly. No new right, role or login. Said anew: BANK-MATCH-1's `bank_match_undo` (refuses while a booking stands). **What `bank_reconcile` can do does not grow:** booking takes the journal's own right beside it.

## 9. Cost, tests, slices
The conditions of a source's rules are asked in one read of its rows; 1,000 lines with 50 rules under two seconds, measured.
**Tests:** every "done when" of the brief, on accounts the test makes; the second source; a second company; two people at once; a line of 851.00; a closed month; an archived account; a rule changed after booking; 80 to 20 over odd cents. **Controls:** one live make for each row; a match undone alone; an entry of a second rule; an open bill passed over; a limit not asked; a company crossed; a record nobody made in this transaction.
**Slices, each lands whole:** (1) conditions, splitting, Book by a person, the makes, the tie and the undo, the second source; (2) `declareRowRule` with its 31 days, the lists, the assistant and "after the second time"; (3) exact proof and by itself, closed, after BANK-MATCH-1's slice 2.
**Left out:** a rule that makes several records of one row; a rule over two sources; a second currency (CURRENCY-1); whose card it is (CARD-1).
**Questions for the reader.** (1) Is "by itself" as an AI run of a person right, or does the owner want the robot of 0245 to be able to post? The second needs a wider wall; I build the first. (2) Undoing leaves the row asking for good, never by itself again. I build it so. (3) A rule by itself has to name an amount or "at most". I build it so.
