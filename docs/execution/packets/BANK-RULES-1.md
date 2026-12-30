# BANK-RULES-1: a row of a source fits this condition, so make this

Status: BUILDING (slice 1 is CODE FINAL again, both musts and all shoulds of its read cured; slices 2 and 3 wait and are not begun)
CI tier: pull request
Branch `packet/BANK-RULES-1` from packet/BANK-LINES-1 at 7319b5eefe, with packet/BANK-MATCH-1 at 1f70cd21c3. Critical: money, one migration (0414, behind BANK-MATCH-1's 0413; 0439 was named, the loader refuses a gap). The design read (claude/review-BANK-RULES-1-design) is binding above what stands here.
**A company adds this by** placing "Rules for bank lines" where it wants them, or by saying a rule in one sentence, **sees then** its rules and, on a line, "Book", **and without it** a line can only be matched, and nothing asks about rules.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? Conditions (`condition.ts`), lists over a source, the button block, and one new part of a design, "Row rules". The nearest block, the company rule (`company-rule.ts`), stands on a move of a record and never posts, so it cannot be widened to rows that are no records. The proof is a second source without money: "Harbour logs", a type the test makes, make a "Berth check", another one.

## For the owner's list (new; nothing opens in the real sign-in)
| Name | Login | In plain words |
|---|---|---|
| `platform.row_makes` (table) | none | one note for each record that was made from a row: which row, which rule, who, when, and whether it was undone. Nobody can change or delete a note |
| `platform.row_make_keep` | `north_star_runtime` | writes such a note, only for a record this person made in this very step, in this company |
| `platform.row_make_undo` | the same | reads one note, or marks it undone; only for who may read what was made. At the end of the step the record must be taken back |
| `platform.bank_row_hold` | the same | holds one bank line while it is booked, and reads what is left of it; asks the right to match (`bank_reconcile`) |
| `north_star_internal.row_makes_source` | `north_star_module_runtime` | the list of what was made; leaves out every type this person may not read |

- No new right, role or login. **What `bank_reconcile` can do does not grow:** booking takes the journal's own right beside it.
- **Said anew, for the logins that have them already:** `bank_line_bound` (a line something was made of is held, like a matched one); `bank_match_undo` (the match of a booked line is undone only with its booking); `bank_lines_matched_stay` (a file is not taken back while something made of its lines stands); `bank_lines_plan` (0413; a later file is told before the yes that such a line stays); `bank_completion_review` (0412; the review of a month still counts a line as open if only a paper hangs on it).
- New and called by no login: `row_made_back` says what became of a record: archived, turned back, voided, or issued and standing.
- "A rule books in the name of the person whose run it is, only what that person may book." (slice 3; today a person presses.)

## Slice 1, on the branch: a person books a line
- **Conditions**, for every block: a text has these words; a day is from the 1st to the 7th of its month (`first`, `last`). Reader 306; the rules themselves 305 (both provisional).
- **Book** (`makeFromRow`): says which rule fits, names all where several do, or the best guess and why it fails. The record, its lines, its steps, the match and the note are one transaction or nothing; the review tries exactly that. Parts by amount, share, a month of a yearly percent of a balance, the last takes what is left.
- **Undo the booking** (`undoMake`): match and entry, or the record, in one press. It goes by what became of the record, not by the rule (`row_made_back`, one answer for the undo and at commit): removed, turned back or voided before, the line is only let go and nothing is posted; a bill that is issued and stands is refused, "Void it first". It is offered wherever the list "What was made from rows" stands, also when every rule is taken off, and takes the right to remove or post that record.
- **`declareRowRule`** makes, changes and takes off a rule, by form and by the assistant; closed (`STAFF_KINDS_AFTER_OWN_REVIEW`). A rule takes only steps whose undo runs (must 7): Remove is still allowed where the last step leaves the record, and no day of reversal is named. It makes only a type whose records belong to one company: a shared one would be one company's to take back for all.
- **Musts of the read.** 1 sign: done. 2 lasting key: done; "Bank lines that are not matched" carries no rule. 3 once a month: counts what fits, on all accounts, booked by whatever; the other one is named; the key of the rule is taken before the row's. 5 balance: an earlier line of the rule that waits is named; the figure is worked out again behind the locks and kept in the proof; paid too much is no interest. 7, 8: done. **4 and 6 are slice 3.** For a person 3 and 5 are told before the yes; in slice 3 the same answer (`waitsOf`) holds the row back.
- **Shoulds.** Done: the reconciliation is locked first; the first open day is named; a new file is a new line; the tax is said. Not done: naming the booked line on a bill that comes later (the yes says it).
- **CARD-1 can merge this slice** at the commit "CODE FINAL BANK-RULES-1 SLICE 1 AGAIN". "Ask for a paper" needs no code: a rule without a condition that makes the paper's type, and a button "Book" with that rule fixed and worded "Ask for a paper" (`row-make-beside`). It works on a line that is booked too, holds the line, and leaves its booking free. CARD-1 still owes: a tied paper that posts is the line's booking.

## Found on the way, not mine
- **"Turn it back" and "Move money" crash at the yes in a company whose journal lines name what they cost** (`declareJournalCostObject`): such a journal takes only a yes from a review of the server. My undo needs the first, so it is cured (`prepareIssueConfirmation`, `#turnBackReview`). **"Move money" had the same fault and is cured the same way**, with `books-gaps-money-costs`.
- **Cured in the undo while testing:** it answered with a general error page where the person may not match, and where lines were typed on a draft that was made. Both are said in words now.
- Red on the accepted base 1f70cd21c3 as well, run there: `books-gaps-money` step 5 (a matched journal is not turned back any more: BANK-MATCH-1); `staff-review-kinds` 2 (`declareBudget`, `declareFileImport`, `declareOpenItemCarryIn` have fields nobody ruled on: a ruling, not mine); `company-rule` 2 (pinned words of the assistant); `role-shared-tables` (`bulk_job_records`); `record-names` (`record-with-lines.ts`); `test-reachability` 12 (eight PostgreSQL shards over budget); four steps that need the real Docker; `preflight` (language coverage); `refusal-words` (three codes of BANK-MATCH-1 without a sentence). **For the reader:** `link-set-later` 7, the list of the only files that may give a yes, does not name `match-steps.ts`, `row-hosts.ts` and `row-make.ts`: it guards the yes, so I did not widen it myself.
- The assistant's first call was 33 bytes over its 16,384 on that base. It is within them, paid with shorter first sentences of `limitBookingStates`, `declareResourceBlock` and `declareBookingSet`.

## Slice 3: which rule, and is it exact
Of the rules of the source, those whose condition is true:
- **One:** it is proposed. **Two or more:** nothing is chosen: "Two of your rules fit: Rent, Office. Choose one."
- **None:** the best guess is a rule of which exactly one part fails, with it: "Rent fits but for the amount: the rule says 850.00, this is 851.00." Never booked by itself.
**Exact** = all four of BOOKS-PLAN: **(1)** one rule fits, and nothing open could be the line instead: no entry on the account, no paper, no move between own accounts (the finder of BANK-MATCH-1, both sides); until its slice 2 is merged nothing is exact here. An open rent bill of 850.00 therefore asks: booking the rent again would count it twice. **(2)** the parts add up to the cent. **(3)** the company's rule says so. **(4)** the day is in the rule, and `once` is not used up.
**A rule goes by itself only if it names an amount**: exactly, or "at most". Without one Customize refuses `alone`.
Then the company's limits (`agent_limits`): the act is asked of `planMay` with its kinds, the record type and the amount, with nobody there. A limit that asks or forbids makes the row wait, and says which.
**The proof kept:** the row as read, the rule, the four answers, how many rules and open things were seen, the limits read. BOOKS-PROOF-1 shows it.

## Slice 3: by itself, closed
"Book what the rules know" is one act on the whole list. A person reads every row, entry and reason, and says one yes for those ticked. The same act without a person takes only exact ones, each row in a transaction of its own, so one refusal stops no other. It runs as an AI run of a signed-in person (AI-BASE-1), with that person's rights read at each row, never wider. Nothing starts it: no clock, no kind of work is registered, and it stands on the owner's list. A robot of 0245 cannot give a posting its yes (`confirmation_grants`), and that stays so.

## Slice 2: making and changing a rule
- **One kind of change, `declareRowRule`** (add, change, take off), for the form and the assistant alike. It stands on the list that waits for a review of its own. The assistant's first call pays for it with shorter words elsewhere.
- **Before the yes** the review shows what the rule would have done with the rows of the last 31 days: how many fit, each with its parts, which almost fit and why, and where another rule fits too. It is read with the rights of who looks, writes nothing, and says so if some rows are kept from them. At most 500 rows are shown; more is said.
- A rule that was changed or taken off touches nothing that was made: the make holds the rule it had. A rule whose account is archived, or whose field is gone, waits and says so; it never picks another.
- **After the second time.** When a person books by hand what they booked the same way before (same source, same parts and shares, words in common), fixed code works out the rule: the common words, the amount if it was the same, the days if both lie in one week of the month, once a month. The assistant or the page asks "Make this a rule?". It is a draft of `declareRowRule` like any other, and a person says yes. It proposes a condition that fits both rows and no other row of those 31 days, or says nothing.
- **Earlier choices** come from CHOICE-MEMORY-1: the words of the line stand in the memo of the journal, so a company that says "Account starts from what was chosen before when Memo is the same" gets the account filled in on "Book". The memory compares whole values only, so the rule after the second time reads the makes themselves.

## What is left
**Slice 2:** the 31 days before the yes (what a rule would have done), "Make this a rule?" after the second time, the memory of CHOICE-MEMORY-1 on the form, the list "Rows and their rules". **Slice 3**, after BANK-MATCH-1's slice 2: exact proof, "Book what the rules know", musts 4 and 6. Until then `alone` is kept in a rule and does nothing.
**Left out:** several records of one row; a rule over two sources; a second currency (CURRENCY-1); whose card it is (CARD-1).

## Gates of slice 1
- **First round, at 5703b1a67f:** the 17 PostgreSQL files that stand on the same functions, 13 controls, the first call of the assistant, 26 of 26 designs.
- **After the read, PostgreSQL 16 in the lane:** new `row-make-undo` 6 (turned back in a later month and reopened; a draft bill issued and voided, with entries and without; every rule taken off; finished statement; closed month), `row-make-edges` 9 (the same press twice, a failure after the post, another currency, two accounts, a race with a match by hand and with a file taken back, a later file, the tick for the month), `books-gaps-money-costs` 1; again `row-make` 11, `row-make-beside` 6, `row-make-walls` 5, `bank-lines` 14, `bank-lines-pages` 17, `bank-lines-carried` 1, `bank-lines-reconciled` 7, `bank-match` 18, `bank-match-pages` 9: all green. `books-gaps-money` is red in step 5 alone, as on the base.
- **Controls run red and restored after the read:** `row-undo-asks-what-stands`, `row-undo-without-a-rule` (one for each must), `row-books-once`, `row-asked-once` (each names its one sentence now), `row-make-goes-with-its-record`, `bl1-alike-at-an-edge` and `match-keeps-its-line` (their function stands in 0414 now). The other ten were not run again: what they break did not change.
- 55 architecture files, green but for the reds named above. Both halves of the types, lint, format, `regen-shared --check`, the schema snapshot. Unit: 151 files, among them every one that reads the step catalogue, the change kinds or the rules: 148 green, 3 red as on the commit before.
- **Not run:** the other unit files (662 in all) and shares 3 to 9 of `part-pairs` whole. No pull request, no run on GitHub.
- **Measured** on this machine, busy, with 50 rules: the review of one line about 2.9 s, with 10,000 more lines in its month 3.5 s. The goal of the design, 1,000 lines with 50 rules under two seconds, is of slice 3 and not measured.

## Test it yourself
In a company with a bank list: Customize, "A new rule for rows", "Rent", money goes out, words RENT, exactly 850.00 CAD, day 1 to 7, once a month, to 6050. Put "Book" on the list of bank lines and "Undo the booking" on "What was made from rows". Press Book on a rent line: read the entry, say yes; the line is matched. A second rent in that month names the first. Undo: the entry is turned back and the line is open.
