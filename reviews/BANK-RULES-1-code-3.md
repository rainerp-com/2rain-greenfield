Verdict: REVISE
9d3fea4e8c2e4434f6f868f483c271a45b402045

Read, with git only: 3c6934b4e1..7e9c592cfe (the seven shoulds), what the merge ee3b75cd8f put together by hand (beside both parents), ee3b75cd8f..9d3fea4e8c (slice 3). Nothing was run; "green", "red" and all times are the words of the record.

The act is well built, and booking with nobody asked is shut. Two gaps in the proof have to be closed, because "Book what the rules know" tells a person that nothing else could be the row. Both cures are small; the next read is of those lines alone.

## Musts

**1. Two payments to one party that went out as one amount are not seen, and the money is booked a second time.** `packages/postgres-provider/src/row-bank-beside.ts:142-144` leaves out every type of record that pays ("What pays is in the books already, as an entry of the account"). That is right for the list of open papers. But whose an open ENTRY is (`whose`, filled from the same types further down) is lost with it: the entry of a payment has no party, no name and no number. `open-beside.ts` adds up only what has a party.
- *How it goes wrong:* two payments to one landlord, 500.00 and 350.00, are issued and not matched yet. The bank takes them in one sum: -850.00 "RENT UNIT 4". The rule "Rent, exactly 850.00" fits. No entry is 850.00, the two have no party, so the line counts as exact: 850.00 is booked as rent once more, the line is matched with that new entry, and the two payments stay open for good. Cost and bank are both wrong by 850.00.
- *The same root:* one open payment of 1,200.00 to "Harbour Rooms" and a line "RENT HARBOUR ROOMS" of 850.00. With an open bill of that party it asks ("Its text names ..."), with a payment it does not. Nor is the number of a payment seen in the text.
- The match of one line (`answersFor` in `match-papers.ts`) does know the party of a payment (`items = [shape.pays, ...]`). So the button "Match" would offer the two payments for the very line that this act books. Must 4 of the design read asks for "alone or as several of one party", and the record says so of entries too.
- *Cure:* ask `readPapers({ only })` for the entries' records over ALL types of open items, those that pay too, and keep the left-out only for the open papers. Where a person may not read such a type, an open entry of it counts as "not seen", like a paper: the line asks.
- *Test:* the two payments and one line; the named payment of another amount; a person who may not read payments. One control that takes the party of a payment away again.

**2. A column that is kept from the person hides a second rule that fits.** `packages/postgres-provider/src/row-make-all.ts` (the reads in `look`) stops at `more` and `leftOut`, but not at `withheld`. A column this person may not see comes as empty, so a rule that asks for it "does not fit", and the other one is alone.
- *How it goes wrong:* harbour logs, rule A "Place has the word PIER", rule B "Reason has the word CRANE". A role does not see "Reason". Of a row with both, two rules fit, and a person who sees all is asked. For this role the page says it is A alone, and one yes makes up to 50 such records. My condition 5 was: whole lists, or say which not.
- *The same in the 31 days* (`row-rule-trial.ts`, `whole`): with a kept column the page says "Something of these rows is not shown to you, so it may fit others too" and beside it "the rule may go by itself in this company", and notes it.
- *Cure:* where a rule of the list reads a kept column, the list counts as not shown whole (named under what was not read), and in the 31 days `whole` is false. A kept column that no rule reads stops nothing. One test on a list of the company's own type.
- Lines of the bank have no column with a right of its own, so this touches only other lists.

## 1. The seven shoulds and the seven conditions

| | What | Now |
|---|---|---|
| S1 | A proposed rule lost what the rule by hand says of the whole entry | cured (`saidOfWhole`), in the proposal, its sentence and the form; tested |
| S2 | Older bookings that went elsewhere | cured: any older one that fits and went another way, and nothing is proposed; more than 5,000 bookings: nothing either. The form says how many went which way; tested |
| S3 | The 31 days | cured: accounts by name, not there, not in use, kept by papers; the fields of a record; each company by itself, twelve on a page, the others named; tested |
| S4 | Two people at two lines | cured: the company is taken at once as the record after it takes it. Test with a third person who holds both back until they wait, and a control |
| S5 | One slow or full list | cured: four side by side, each with its own time; the one not read is named. The hint has 1.5 s and never takes the list or its undo with it. Measured: 10.6 s for 5,000 bookings is 2 s now |
| S6 | "Or take it off" | cured, in the refusal and for the approver |
| S7 | Two lists of one record type | cured: a row stands once and is judged by the rules of both |
| C1 | S4 is a must | met |
| C2 | Musts 4 and 6 | 6 met. 4 met but for must 1 above |
| C3 | By itself only after the 31 days in each company, with every account bookable; `alone` in a second change | met, also inside one set, and asked again by the database; but for must 2, and see 5 below |
| C4 | What a rule makes by itself teaches nothing | met: proposal and form read `by_itself='no'`, the memory of choices leaves out the AI's channel, and a field that starts from a choice makes the row ask |
| C5 | Whole lists, or say which not | met but for must 2 |
| C6 | A refused row stops no other; the answer names it; the same press twice | met, tested |
| C7 | 1,000 lines and 50 rules under two seconds | the look 0.65 s, the page 1.4 s, measured on the act |

## 2. The exact proof, by hand

Rule "Rent": out, words RENT, exactly 850.00, once a month, to 6000. Rule "Fuel": out, words FUEL, 80 % to 6000, the rest to 6100.

| Case | Answer of the code | Right |
|---|---|---|
| -850.00 RENT, nothing open | exact: 850.00 to 6000 | yes |
| -100.01 FUEL | exact: 80.01 and 20.00, together 100.01 | yes |
| -851.00 RENT | almost: "the rule says 850.00" | yes |
| -50.00 "FUEL DOCK SEVEN", two rules | two fit, a person chooses | yes; not with a kept column (must 2) |
| Two rents in one month | both wait, each names the other | yes |
| Loan 1,000.00 at 6 % of 24,000.00, two months open | the earlier one 120.00 and 880.00; the later waits, then 115.60 and 884.40 | yes |
| A bill of 850.00, five months old | asks, names the bill | yes |
| Two bills 500.00 and 350.00 of one supplier | asks | yes |
| Two bills that both are 850.00 | asks at the first | yes |
| Two issued PAYMENTS 500.00 and 350.00 to one party | counts as exact | **no: must 1** |
| A bill of 1,000.00 and a credit of 150.00 of one supplier | counts as exact | no, should 1 |
| +850.00 on another own account, any day | asks, names account and day | yes |
| The same on another own company | asks, for who has both rights in both; else it is not seen | told in the record, not on the page: should 2 |
| Rule or text that names an own account | asks | yes |
| A day in a closed month, or before the books start | left, with the day it is closed through | yes |
| A line on a finished statement | left | yes |
| Limit for the account 500.00, alone: 850.00, 500.00, 80.00 | asks, goes, goes; the database says the same | yes |
| "Always ask" for the account, alone | asks; the match refuses it as well | yes |
| Booked once and undone | both acts leave it to a person at the row; alone the database refuses it too | yes |
| The rule changed since | the form of the older design is refused; alone, a rule with any other word needs a new look | yes |
| Something of any size that the text names | asks (but for payments: must 1) | |
| More than 5,000 open papers of a type, 20,000 open entries, 400 of one party | nothing is exact, and it is said | yes |

The search for two, three, four or all of one party is right: I tried equal sizes, one amount used twice, and more than eight pairs of the same sum. It holds amounts of one sign only (should 1).

## 3. "Book what the rules know", pressed

- **What the yes shows is what is booked:** day, words, amount, rule and each account with its cents. The form is bound to the design, the company, and for each row the rule and a digest of plan, row and remembered fields. What is left stands beside it with its reason (200 rows, then how many more), what fits no rule is counted, lists not read are named. One small gap: should 3.
- **Something changes between look and yes:** the whole look is done again at the press; another row or another figure and nothing is booked, "changed". Then each row is looked at once more behind its locks: a bill that came, a balance, an account, a right, a closed month. A bill cannot come between that look and the end, because it needs the company, which is held.
- **A stop in the middle:** a row that is refused is named and the others go on. A fault of another sort ends it, says at which row, and what was booked stays. After 45 seconds no new row is begun and the rest is told.
- **Two people, the same press twice:** the locks of the rule and the row come first, and the second look finds the row done. The same form says "done already, 5 rows are booked". Tested. The indexes on `row_makes` stand behind it.

## 4. Booking with nobody watching: shut

| Road | Shut by |
|---|---|
| The program | `bookRowsItself` is handed on in two files and called in none; the unit test reads every file for it |
| Clock, worker, automation | no kind of work is registered for it |
| Workflow, step of another button, import, ticked rows, a company's rule | `notAStep`, `onlyByYes: 'posts'`, no `ticked`, `onRow`, `workflowMayPrepare` or `proposable`. That is of the pressed act; the other is in no catalogue at all |
| The assistant | it presses no button; what it drafts with `alone` is a change that a person agrees to |
| Saying `alone` | the kind `declareRowRule` is closed (`STAFF_KINDS_AFTER_OWN_REVIEW`; the database lets in only kinds that are opened by name). When it is opened, `alone` stays closed: `STAFF_PARTS_CLOSED.untilOwnReview` and `staff_member_closed_part` |
| A direct call of the database | `row_make_keep` asks for an open run of this person here, the live rule with `alone`, the look for this company, and that the row was never undone. It asks for this also where the record came on another channel than a press, whatever is said. The match asks for the run too |

**`staff_part_waits` and `onNoForm` do not name it, and need not.** They hold parts of kinds that ready forms write. `declareRowRule` is in neither list of those kinds (`STAFF_FORM_KINDS`, `staff_form_set_member`), so a set with it goes the way of opened kinds, where `staff_member_closed_part` is asked. `byItself` of BANK-MATCH-1 stands the same way. The record should say this in one line, because it was asked.

## 5. The note that it was looked at

`row_rule_looked` cannot know whether a page was read; it notes what the program says. It asks for a person, the company, the live design and the right to read there what the rule makes. The text is compared word for word with the live rule, so a changed rule needs a new look. It is no yes, and by itself it opens nothing.

It can be made without everything having been read: company after company is noted while the page is still being made, so a fault at the third leaves notes for two although the page says "could not be worked out"; more than 500 rows are noted though not shown; no row at all is noted too. And after the yes there is no way to look any more: `draftedRules` takes only a change on the live design. A company that comes later, or whose account was missing on that day, never gets its note unless the rule is changed again. All of it errs on the side of asking, but for the first. Should 4, a condition before anything opens.

## 6. The functions

All new ones: owner as the others, fixed search path, nothing for PUBLIC, tenant and environment from the trusted context, the company in every read.

| Function | Right it asks | Company |
|---|---|---|
| `row_make_keep` (more in it) | a person; the record is made by them in this transaction; alone: the four above | yes |
| `row_makes_of` | a type is named only to who may read it; who may read none learns nothing; without rows only what one made oneself in a day | yes |
| `bank_rows_open` | the person's own right to match; another company only with both rights in both | yes |
| `row_rule_looked`, table `row_rule_looks` | above; the table has forced row security, no login, no change or removal, no robot | yes |
| `row_rule_accounts` | the right to post entries | yes |
| `bank_row_hold` | as before; only the lock is another | yes |
| `row_rule_alone`, `bank_line_by_rule` | called by no login | yes |

- **`bank_match_parts` lets one thing more through:** a line alone in the AI's run where the design says nothing of the account, if a live make by itself of the same person books this very line. Whatever is said of the account holds. The amount has then no upper limit but the rule's own and the limits on the AI, and a difference is never booked. The change is made in the last text and stops if that text is another: good.
- **`staff_member_closed_part` lets nothing more through:** 0415's text and one closed part more, compared line by line.
- **Said anew:** `bank_line_bound`, `bank_match_undo`, `bank_lines_matched_stay`, `bank_lines_plan`, `bank_completion_review` are still the last texts with only the added lines; 0414 and 0415 do not touch them.
- **The "narrow door" to the AI limits** is in the program alone: the act is handed one function that lists them for this person and company, read anew before each row. No new right, and no way to change one.
- No new sort of advisory lock: the two by key are of the sort `north_star_runtime` already has.

## 7. Undo

One way for all: a booking at the row, from the list and alone leave the same note, and "Undo the booking" takes match and entry, or the record, in one press. After it no rule takes the row again. Tested for one that went alone. Fifty booked with one yes are undone one by one; nobody asked for more, but it is worth a line in the record.

## 8. The owner's list against the migration

Eight functions for a login and two tables: all there, in plain words. To put right (should 5): the note of the look should read "the program says that somebody was shown"; `row_rule_alone` and `bank_line_by_rule` belong to "called by no login"; the head of the migration names five functions as stated again and there are seven; the paragraph of slice 2 still says that the 31 days are of one company.

## 9. General, and RULE ZERO

Held. The act goes by things, lists and rules; it names no bank, type or trade. What is of the bank stands in the one host (`beside`), and another thing can have its own. Proven on the harbour log, from its own list and from the list of all rows. The button is one of the catalogue, and a company places it.

## 10. Tests and controls

I counted in git: each of the 370 controls in the 26 evidence files that changed finds its text exactly once. The nine new ones fail for their own reason. **Not covered:** the two musts; money of another own company; a finished statement; a stop by a fault in the middle; a design that changed between look and yes; that the database alone refuses a row that was undone (the program stops it first); what `row_rule_looked` refuses.

## The merge ee3b75cd8f

Right. Every conflict keeps both sides. The five texts of BANK-MATCH-1 are untouched in 0412 to 0415, and the two of CHOICE-MEMORY-1 only have new numbers. By hand is one thing of weight: "Move money" now lives in `own-money-journal.ts`, and there the yes from the server's own review replaces the reading of the digest, for the button and for the match alike; without such lines the old way stays. The list of lines keeps the account's number and the filter of the other side.

## Shoulds (with the two musts, no round of their own)

1. **A credit note of the same party.** A bill of 1,000.00 and a credit of 150.00: 850.00 goes out, and nothing is seen. The finder of BANK-MATCH-1 does not see it either. At least try all that is open of one party with its credits, and one paper less one credit; or say it among the limits.
2. **Another own company that this person may not match in.** Say on the page that it was not looked at. Before anything goes alone, it must make the line ask.
3. **A line of which a part is matched** is shown with its whole amount under "It books" and then refused. `bank_rows_open` knows what is left: say it before the yes.
4. **The note of the look** (5 above): write the notes when the page for all companies is ready, not for rows that are not shown, and give a way to look again for a rule that is live.
5. **The record and the head of the migration** (8 and 4 above).
6. **Alone, a rule that was not looked at writes a deed for each row** before the database refuses it, and those deeds count in the limit of the run. Ask first, then write down. Before anything opens.
7. The missing tests of 10.

## For the joiner

- **Numbers.** Main holds migrations up to 0419 now; 0412 to 0418 here come behind it, and every evidence file, the kernel note and the 22 controls that name 0416 follow. Readers and PostgreSQL shards 875 and 876 as well.
- **`staff_member_closed_part`:** main's last text is `0415_formulas_closed`, with fourteen parts for formulas that are missing here. The last text must have those, the two of BANK-MATCH-1 (`byItself`, `bankMatched`) and `alone`.
- `bank_match_parts` is changed by one line in whatever stands last; if somebody states it anew, the migration stops by itself. That is meant.
- The control `happened-older-runtime-refuses` (HAPPENED-1) lost its text at BANK-MATCH-1 56c0e1d31f, not here.
- Counts that add up from both sides: tables 406, controls 2721, `ci.yml` made anew, both snapshots, the pinned words of the assistant.
- The two shoulds of the last read of BANK-MATCH-1 go with the join.

## For the owner, before a rule may ever go alone

"A rule books in the name of the person whose run it is, only what that person may book, and nobody reads it first." The musts above and shoulds 2, 4 and 6 come before that yes. Nothing of it opens with this packet.
