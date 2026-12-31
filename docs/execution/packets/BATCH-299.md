# BATCH-299 — more than one currency, the old books, the first day of the books

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-299` from `packet/BATCH-295` at 661580339f, with its last commit e91e67b544 on top as the note asked; it holds batches 294 and 293 whole. Integrator lane: no new feature. Critical: every posting, rights, the close. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens blocks that stand (its record): the part "Other currencies", "Records from a file", the ready-made set. The join adds none.

## For the owner: everything new, checked against the picture of the database
**No new login, no right on a table for any login, no new tick, no new clock. Seven new rights.** One of the ledger: `currency_rates_write`, "type exchange rates". No role has it until a company ticks it, "all rights" does not hold it, and neither the assistant nor an automation can. Six of the application, one for each act of currencies: `bookkeeping_currency_setup`, `_rate`, `_account`, `_exchange`, `_exchange_void`, `_month_end`. Whoever holds "all rights" has those that are not given by name alone; no page of the release has a button for any of them.
| New | What it is, in plain words |
|---|---|
| 28 functions a login may call | **Currencies, 14:** `currency_apply_setup`, `_rate`, `_account`, `_exchange`, `_exchange_void`, `_month_end` are the six buttons; `currency_setup_read`, `_rates_read`, `_exchange_read`, `_month_end_read`, `_worth_read` and `posting_rule_worth_read` say what there is and what an amount is worth, before a yes; `open_item_settle`, `open_item_settle_preview` book, and say before, what a use of a payment gains or loses. **Lists, 5, read only:** `currency_source_rates`, `_papers`, `_month_ends`; `published_start_rows` (accounts this program proposes), `ledger_start_stands` (the first day, and papers issued before it). **Old books, 5:** `ledger_entry_doubts`, `ledger_moving_in`, `ledger_opening_review` and `ledger_account_rests` read; `ledger_apply_opening` posts balances or an old month, or takes them back. **Start, 4:** `ready_set_read`, `_keep`, `_go`; `ledger_account_used` says whether an account is in use, no amount. |
| 8 tables no login reaches | `currency_setups`, `currency_exchanges`, `currency_month_ends`, `open_item_settlements`; `ready_set_runs`, `_versions`, `_stops`, `_passed`. |
| Columns | A company says its home currency; an account may say the one it takes; an entry has its rate, a line its worth at home. A row of a job says that it stayed because the month was closed. |
| Said anew, 45 functions | The writer of entries and every reader of the books. **In a company with one currency the same postings are let through and refused as before.** `bulk_job_undo` takes one day more. |

**LIVE from the day this lands. You said yes to 1 and 2 on 30 December;** 3 to 5 come with it and are told here. The pages of the ready-made sets, other currencies and records from a file stay closed.
1. **The first day of the books can be moved, or taken off,** by who may set up the books, while nothing stands but openings that were taken back whole. A day moved by mistake changes which papers count as from before the books; it can be moved back in the same state.
2. **An account can be switched off while there is no first day.** A booking on it is refused until it is on again; no amount changes.
3. **New refusal:** the first day of a company with nothing booked stays once a month is closed, a statement of the bank is begun, or stock kept in the books has moved.
4. **New refusal: a booking in another currency than the company's own.** A company in CAD books a supplier bill of USD 500.00 today; from the join on it is refused, with tax, machines and goods in USD. A company with no entry yet counts as CAD, so one that is to begin in USD stands still from its first bill. The act that says another home currency is there and its button is closed: **until it opens, we have to set it for such a company.** Nothing is booked wrong in either case.
5. **Two new kinds of account** to choose: "Exchange gains" and "Exchange losses". Nothing books to them by itself. A card payment through the old card service is refused where the home currency is not CAD.

**And from BOOKS-IN-1:** the ledger takes entries dated before the books start, for old months alone, each with its exact opposite.
**Every company has a home currency now:** the one its entries are in, or CAD where it has no entry yet; one that holds several already has none and stays as it was. It never changes once an entry stands. An entry in another currency is refused until that one is set up and has a rate.

**Stays closed in the real sign-in:** `declareReadySet` and the pages of the sets, `declareEnginePart` with "Other currencies", the step of "Records from a file" (accounts, balances, old months, entries), buttons of engines, booking by itself. Tax in another currency is refused (`ledger.currencyTax`) until your accountant has spoken.

## The pieces, each a merge commit of its own, at the commit the brief names
| Piece | Migrations | Readers |
|---|---|---|
| CURRENCY-1 `f8d94a7a68`, and on top its cure `8b599ef55b`, ACCEPTED | 0438 to 0442 | none |
| BOOKS-IN-1B `2022dd7b20` | 0443, 0444 | operations 350, 351 |
| BOOKS-START-1 `8cfe3c5874`, slices 1 and 2 | 0445 | agent 7 |
The brief says 0470 on: the loader takes no gap, so the script gave the next free ones. They are numbered anew when this goes on top of 296 to 298.

## What git joined and was not right
- **`ledger_source_lines`** is written by hand: `marks` and who may read them (0417), then the five columns at home. All other functions were compared as a database holds them, each piece with its own base: every one has the lines of both.
- **A fee in dollars would have been booked unread, and a statement thrown away without its word:** `company-act-step.ts` holds both reviews. One press waits for its lists (`goingPast`) AND compares the rate behind the locks (`pressAtWorth`).
- **Taking balances back would have ended in a fault.** It finds matched lines through the match itself now, also one on no reconciliation, and says the day of that line (`moving-over-edges`; control `b299-matched-on-no-reconciliation`).
- **Old months were offered to the bank** for a statement that ends before the books start, by three looks that are newer than the piece. The two entries of a month net from the first day on, in the one function all looks ask (`bank_undone_pairs`), so no look needs a line of its own (`batch-299-old-books`; control).
- **RULED: balances and old months in another currency** are refused when the list is looked at: "This list is in USD. For now, balances and old months can be brought in only in CAD, the currency of your books." The words name whatever currencies they are; tried both ways round. Two controls.
- **A list of entries in dollars** was refused without a way out, or, where its lines carry marks, booked at a rate nobody was told. It says each rate before the yes, however many, and another rate since then posts nothing (`books-in-told`; control).
- **Two acts had one name.** `putAccount` is the button of a company; the act on a row of a list is `putAccounts`, as BOOKS-START-1 calls it too.
- **An account a setting names by its number alone** counts as in use: also what the design says of matching with the bank, and also when a list of accounts is taken back, which asked only for keys (two controls).
- **A company's own set could not hold "Add or change an account":** its kind is a choice since BOOKS-EASE-1 and the set offered nothing to choose. It offers the kinds; ours knows the two kinds of exchange.
- **A step tried in a rehearsal** goes back with its notes of limits (`takenSavepoint`). **Whose numbers a column holds** is kept with the job.

- **"Start the books" lost every kind of account a person chose:** a list of more than five is written by letters now (BOOKS-EASE-1), and the form of a set took only IDs back. It takes the name too, on the server, and stands on the page once for all lines (`books-start-clicks`, from the first day to the first bank line).
- **A ready-made set would have renamed an account that has the number already.** The help of the button filled in the name the books know over what the set says, so the refusal before the yes was lost. What a set says is final (`ready-set-clicks`; control).
- **The page "Accounts from a file" vanished when it was published in Customize:** no button of the account stood on a page, so the release left the operation out. A page that takes a file's rows keeps what they use (`placed-things`, `moving-over-clicks`; control).
- **With the cure of CURRENCY-1:** what a press waits for and what an amount is worth are both asked at the plan and at the run of the assistant. Its other text went in by itself; the picture of the database made anew is the one git joined.

## What the cure of CURRENCY-1 changes for the owner
No new function, right or table. `currency_worth_read` asks the very right of the act: who may do the bank's work but post no journal can book a fee, a deposit and a small difference again, in every currency. `posting_rule_worth_read` also takes what the step itself fills in. Three shoulds of its last read stay open in its own record; none books anything wrong.

## To know
- A company with papers in dollars cannot bring its balances in whole: what customers owe in dollars is not in what the list says in CAD, and the list is refused for the difference. Refused, never booked wrongly.
- A set names its acts itself. Where the company takes the button of one off its pages, the set says that this act is not here any more; nothing is done.
- The last kill of the control `moving-over-month-back-last-first` stands on the case before it; not changed.
- Red on batch 295 itself at the commit this began from: two words in `bank-match-own-money` and `bank-match-papers`, `side-page`, two lists of `act-savepoints`, one of `books-readers` (cured here), and `bank-reconciliation` 29 (not cured).

**PIECES IN** at `4c8d158b2d`. **Read:** `reviews/BATCH-299-join.md` on `claude/review-BATCH-299-join`: ACCEPT, no must; its should on the list for the owner is cured above. Since that commit only the reasons of controls and this record changed.

## Checked in the lane (node 22.22.2, PostgreSQL here; nothing was started on GitHub)
- **PostgreSQL, green in the last run of each.** For this join: `batch-299-old-books` (new), `moving-over-edges`, `-months`, `-clicks`, `-own-type`, `books-in-told`, `currency-said`, `bank-match-papers`, `-own-money`, `-pages`, `opening-bills`, `bulk-jobs`, `workflow-proposals`, `ready-before-doors`, `ready-set-*` (6 files), `books-start-clicks`, `own-pages-speed`; the other files of `currency-*`, `books-in-*`, `moving-over-*`, `file-import*` and those of the bank and the reports after the merge that touched them. That is more than the 25 the rules name: three pieces write one ledger, and seven of the faults above were found so.
- **Unit and architecture:** the files that touch what the join changed, green, with `customization-upgrade` (163), `part-pairs`, `module-press-law`, `company-rule`, `surface-runtime-contract`. The bytes in `rows-pages-replay` were taken anew after a comparison with the base: only the six operations of currencies, with their rights and capabilities, are new.
- Both type checks, build with declarations, lint, format, page budget, `regen-shared --check`, `check-expected-red.sh` (9,316 entries), the picture of the database and of a full replay (both unchanged by the join itself), new document names, shipped release, demo, lineage, boundaries; `preflight` but for two of its 19 steps: the check of all records needs the whole history of git (it only reports), and two cases of `test-lock-observability` are red wherever root runs them, as here, because root may write what they made unwritable.
- **Controls run red and put back:** the nine of `BATCH-299.expected-red.json`, and the six new ones of CURRENCY-1. The others were not run: their lines did not move, or only their file has another number.
- **The assistant's first call:** 77 of 16,384 bytes were left before the join, 239 are left now (16,145).
- **Not run here, by the rules:** whole suites, `part-pairs-1` to `-10`. `repository-hygiene` 43 needs a real Docker.

## For whoever joins this next (BATCH-301)
Ended by order without the third slice of BOOKS-START-1 (a later batch), without main and without 296. With 296: `ledger_source_lines` in 0440 must also state what EXPLAIN-1 sets, `enable_nestloop=off` (control `xp1-every-pair`), and the numbers are made anew. **`bank_match_undo` is written whole here (0438) and in 296 (`0439_row_makes.sql`), and git says nothing:** the last text needs `currency_takes_back` AND `bank.lineBooked`, with a control for each, or money goes back at another rate, or a bank line is booked twice. `row-make.ts` of 296 shows no worth before the yes. `reviews/BATCH-299-join.md` (ACCEPT at cf8c30fab1), section 6, has all of it. With the third slice: it cured in the same words two things that are cured here, in `placed-things.ts` and in `books-start-source.ts` (`wholeQueryIds`); take its text of both.

## Test it yourself
1. Customize, a company without books: take "Books". On Today press "Start them?", choose British Columbia, save: its accounts stand there. Type "credit card" as the kind of one more, read what it does, say yes.
2. Customize, "Records from a file", on Companies: "Add an account for each row". Publish. Open Companies: "Accounts from a file" is there, also if no button "Add or change an account" is.
3. The same on Journal drafts, "Bring in as the balances when the books start", with a list in USD: it is refused when you look at it, in plain words.
4. Bring balances in, take them back: the exact opposite stands on the same day.
