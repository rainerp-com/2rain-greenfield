Verdict: REVISE
47a59f06ad81378667c083e07941a9a3a69a4444

Read with git only, nothing run: the design; the brief and BOOKS-PLAN; in the code `condition.ts`, `engine-sources.ts`, `standing-open-sources.ts`, `step-catalog.ts`, `money-move-step.ts`, `run-rights.ts`, 0402, 0412; BANK-MATCH-1 at 1f70cd21c3 (0413, `find-parts.ts`, `match-rule.ts`, its record); CARD-1's design at 9e068d0313. All examples are invented.

**The shape is right and stays:** a new block in the design, proven on "Harbour logs"; one transaction for record, entry and match; a line booked only as a part of its match; the unique row that lets two servers book once; the rule kept with the make; "always ask" at the start; a rule as a change of the design with its 31 days before the yes. Rule zero holds. Eight sentences are missing, all about booking without a person or about undo. With them slices 1 and 2 may be built, and no second design read is needed.

## Musts

**1. Amounts carry a sign, and the design does not say so.** The source "Lines of accounts with statements" gives money out as a minus (`bank_source_lines` returns `l.amount` as it stands). The rule "850.00" then never fits the rent of -850.00. Worse, "at most 200.00" is true of -9,000.00: that line goes by itself. A refund of +60.00 fits the fuel rule too.
*Cure:* for a source with a sign, a rule says **out or in**, and compares the size. `alone` asks for the direction, the amount (equal or at most) and at least one thing more of the row (words, number or party). Parts are worked out in size, and the direction gives the sides. Tests: -9,000.00 and +60.00 against "at most 200.00".

**2. One line under two names.** "Bank lines that are not matched" shows the same line under another row ID: `reconciliation/number` once a statement holds it, else the line's own. The wall is one make for each source and row, and "two rules fit" looks only at rules of the same source. So a rule on each list makes two records of one line, and neither asks. The match stops the second only where it books on the account.
*Cure:* a source declares what its rows **are** and a lasting key; a source without it cannot carry a rule. The wall and "which rules fit" go by that thing and key, not by the name of the list. The mixed list above carries no rule: its rows are lines and entries.

**3. "Once a month" counts makes, not rows.** May's rent was matched by hand with its bill on the 1st. A second RENT of 850.00 on the 4th is the first make of the rule, so it is booked by itself. Two accounts are held by two locks, so two servers can also use up the same "once" together.
*Cure:* count the rows that fit in that week or month, **whatever they were booked by**, on all accounts of the rule. Is there another one, both wait, unless one is already done; then the other asks and names it. Take a key for rule and company before the row's key.

**4. "Nothing open could be the line" needs its days.** The finder drops rivals outside the company's days (`isNear`). A rent bill of 20 April and a line of 3 May, 5 days allowed: the rule books the rent a second time.
*Cure:* a rule is exact only when no open entry, paper or own move of that amount is there, alone or as several of one party, **on whatever day**. One that is far away makes it ask: "A bill of 850.00 from 20 April is open."

**5. A part worked out from a balance can be wrong to the cent.** The loan line of May still waits; June's goes by itself. Interest is taken on 24,000.00, not on 23,120.00: 120.00 in place of 115.60.
*Cure:* rows of a rule go oldest first. Where a part comes from a figure of another source, the row asks while an earlier row that this rule fits is not done, on whatever day. The figure is read again after the locks, and kept in the proof.

**6. The company's own "always ask" is passed by.** BANK-MATCH-1 lets a company say, for an account, that a person is always asked, and the largest amount booked alone (`declareMatching`, `waitsFor`). Section 3 asks only `agent_limits`. A company that said "ask above 500.00" for that account sees 850.00 booked by itself. And limits add up over a run only if what was done is given: ten rents of 850.00 pass a limit of 5,000.00.
*Cure:* the strongest of all wins: the rule's own word, what the company **said** for that account (nothing said does not stop a rule with its own yes), and `agent_limits`. `planMay` gets the deeds already done in the run and the size of the whole list, and each deed is written down before it is done.

**7. Not every act can be undone, and the design promises it.** In `step-catalog.ts` `undo` is either another entry or a sentence, such as "An email that went cannot be taken back." A rule whose `then` sends or moves stock has no "Undo the booking".
*Cure:* a rule takes only acts whose undo is an entry the engine can run, asked when the rule is made; another act is refused by name. The undo runs them backwards. If what was made is gone already (a draft that somebody archived), the undo goes through and frees the row; today "all is refused" would lock that row for good.

**8. A make without a match does not hold its line.** A rule makes a draft "Fuel slip" from a line. The file is taken back and brought in again: the line has a new ID, and a second slip is made by itself. `bank_line_bound` knows held and matched lines only.
*Cure:* a live make holds its row as a match does, in `bank_line_bound`: undo it first. For the owner's list: that function is said anew too.

## Agree with CARD-1 (both lanes write the same words)

- **One block that makes a record from a row.** CARD-1's "Ask for a paper" also makes a record of a company's type from a row, fills it and ties it. That is this lane's `make`, pressed by a person. BANK-RULES-1 builds it in slice 1; CARD-1 uses it in its slice 3.
- **So the wall has two sorts.** At most one live make that **books** the row; beside it at most one live make of each type that does not. With one for all, asking for a paper would block the booking of that line, or the other way round.
- **A line is a cost once.** A tied paper that posts on the line's account is the line's booking. While a line has one, posted or still to come, no rule goes by itself on it. CARD-1 says the same from its side (its must 2).
- **An account that owes** has the same signs: a purchase is out. Open supplier's bills count as rivals there too, although such an account cannot pay them yet.
- **Files both change:** 0413's bodies, `step-catalog.ts`, `standing-open-sources.ts`, the kinds for review, the words of refusals, the snapshot, `CLASSIFIED`. Numbers: BANK-RULES-1 0414, CARD-1 0415. CARD-1 writes `bank_bring_in`; BANK-RULES-1 writes `bank_match_undo` and `bank_line_bound`, both from **0413's** text.

## Answers, as rulings

1. **By itself as an AI run of a signed-in person: right.** The robot of 0245 stays without a yes for posting. BANK-MATCH-1's section 4 speaks of a standing authority: it takes this way too, so there is one way. In a run the finder goes first, the rules only where it finds nothing. The entry says "by the rule Rent, in the run of ...", never only the person's name.
2. **After an undo the row asks for good: right.** Say in the undo that a line which comes in again by a new file is a new line.
3. **An amount or "at most": right,** with the direction and one thing more (must 1). "At most" has no second figure to agree with, so the preview names the largest amount it would have booked.

## Shoulds, no new round

- Lock the reconciliation that holds the line at step 1 as well. The design's order names it before the writer's, but the match takes it after the entry is posted.
- A line of a closed month: by hand the day may be chosen, the first open day is offered. Say so before the yes of an undo, for the row is then open and its month is not.
- The parts: one line is the row's own account with the whole amount; "what is left" is the last of the **others**.
- A rule knows no tax. Fuel split 80 to 20 books the tax in it as a cost: say it on the form, and name a type with a tax code as the way.
- A bill that comes after its rent was booked by a rule: name the booked line on the bill, or the rent counts twice and is paid twice.

## The owner's list

As in section 8, plus: `bank_line_bound` is said anew (must 8); whatever takes the key of a rule (must 3), if it is a function of its own. And one sentence more: "A rule books in the name of the person whose run it is, only what that person may book."
