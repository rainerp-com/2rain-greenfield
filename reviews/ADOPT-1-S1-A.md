Verdict: ACCEPT
bdef2f2612702d2042a99efbd2e04fd83e6937d7

**For the owner.** I made up six small businesses, wrote down first what every figure must be, then brought their old papers in and did what people do afterwards, in two orders.
Every figure was right to the cent: the papers, what customers owe or suppliers are owed, and Opening balances. No paper came in twice, by halves, or on a wrong day.
Old papers come in slowly because the database does not yet know how big its own tables are. One housekeeping command cured that here; no rule about money has to change.
Still open for the next part: when several papers cannot come in, only the first is named; and a tax somebody typed as an ordinary line is not recognised as tax.

RAN = pressed here on PostgreSQL 16, Node 22.22.2. READ = in the code. No must. RULE ZERO (READ): the migration names no type of paper, page or trade; no breach.

**1. To the cent. RAN**, 12 of 12. Figures pushed before any press: `ADOPT-1-S1-A-expected.md`. Part paid; 250.00 on three invoices; a credit that names its invoice; a bill with two payments; money on nothing; invoice, payment and credit in one group. Papers = account = expected, and Opening balances as expected, on entering and after each act: new money, a new credit, uses put on and taken off, every paper void, down to 0.00. An invoice cannot be made void while the credit that names it lives: refused in words.
- A credit of today for **lines** of an entered invoice: RAN, refused, nothing stands. See should 4.

**2. Half, twice, beside. RAN.** Three invoices and their payment, each of the four left out in turn: `usedOutside`. One paper twice: `paperTwice`. A total changed with the same revision: `paperChanged`. A second entry for a paper of the group, written as the owner of the tables: stopped by a unique key. A journal behind the group, or before it, also with the mark of the session cleared: `oneEntryPerTransaction`.
- **One way past, no cent wrong:** a journal before the group, inside a SAVEPOINT, with the mark cleared: both were booked. Should 1.
- The older way in takes a draft only, and a draft has no uses. READ. An ordinary issue is an entry of kind `posting`, which such a plan refuses. READ; pressed with a journal, not with an issue.
- What the check at commit does not see: entries that are not of its papers (should 1), and uses of a kind that has left the design. For those the check before it says `figuresDiffer`. READ.

**3. Day and accounts. RAN.** Dated the day before the books: enters. Dated the first day: refused. Month closed after the yes: `closedBooks`. First day moved later: `yesEnded: day`; under a new yes both papers entered on the new eve, and the day is then locked. Opening balances, and what customers owe, each switched off (`unmappedRole`), exchanged (`yesEnded: accounts`), doubled (`ambiguousRole`). Books in USD, papers in CAD: refused without a rate and with an older use on them; else 233.32 = 233.32 CAD, and a USD pair 30.03 = 30.03. An account switched off in the same moment: the writer locks and asks again. READ.

**4. What is refused.** "No tax inside" is certain where the type of paper has the tax part: the evidence is kept with or without books, no tax in it can be below 0, so a total of 0 hides none, and tax the company owes itself is asked apart. READ; the lane's cases on stored rows RAN. **Not certain** for tax typed as an ordinary line, or on a type without the tax part: nothing says it is tax. Should 3.
- Which and why: RAN, one good and three bad papers in one list: the first bad one is named, no yes is kept, and the good one waits too. Should 2. After the yes a bad group stays out by itself and the others go (the lane's `MANY`, RAN).

**5. Everybody else. READ**, each against its last definition: `ledger_entry_planned` has one new branch, only for a plan with `adopts`, which is empty for all others; `open_item_verify_post` one more kind of grant; `open_item_grant_receipt` one branch for that kind; `open_item_carry_in` only loses `adopt`. Nothing refused before is let through. **Slower:** each bill of another program now reads the design twice more at commit, 7 to 8 ms (RAN on the papers of a group).
- Neighbours RAN, all green (`# pass`): `ledger-entry-plans` 10, `open-item-carry-in` 12, `open-item-posting` 9, `open-item-issue-apply` 37, `mirror-undo` 12, `opening-bills` 22, `ledger-posting-coverage` 18, `currency-parts` 7. The lane's three suites: 9, 8, 7.

**6. Time. RAN.** Groups of 150: 2.0, 3.8, 7.2 s, and 12.0 s for a fourth in another run. The writer adds up the month at every entry, and PostgreSQL has no statistics on the two ledger tables yet (`reltuples -1`), so it holds each line against each entry: with 450 papers in, 101,025 pairs thrown away for one sum, 27 ms; with statistics 0.4 ms.
- **Smallest cure:** `ANALYZE platform.ledger_lines, platform.ledger_entries` between groups, by a login that may: 1.7, 1.7, 1.8 s. No kernel change. Adding the month up once at commit instead of at every entry: 1.9, 1.7, 1.8 s, but that touches the writer. Of what is left, about 1.2 s is the design read again for each note: ask it once for a group. 5,000 papers: NOT CHECKED.

**Shoulds**
1. (here or slice 2) `ledger_plan_adopts` compares the counter's `xmin` with the top transaction, so an entry of a savepoint is missed. 0272 and 0273 have the same line, so main has the gap too. I weighed it against the bar "a check that can be gone around": it guards the order of locks, each entry beside it is itself whole and checked, and it takes hand-written SQL that clears the mark. I wrote the entry as the owner of the tables; that the program's login could do it too is READ, not pressed. So no must. Cure: a counter row this transaction sees whose writer is still in progress is its own; in all three, with this case as the test.
2. (2) The plan says **every** paper that cannot enter, with its reason, before the yes; `open_item_adopt_check` stops at the first.
3. (2) The review says that a tax typed as an ordinary line is not seen, and asks. How it is to be treated is for an accountant.
4. (2) The refusal of a line credit says "no entry in the books" and "correct it with a journal entry"; both are wrong for an entered paper. Name the credit that stands by itself.

**NOT CHECKED:** rights, two at the same moment and the migration itself (reader B; I only ran the lane's cases); a gateway or browser; a paper taxed by a real issue; income spread over months; the controls.
