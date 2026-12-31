# CURRENCY-1: other currencies

Status: CODE FINAL (slices 1, 2 and 3)
CI tier: pull request
Branch `packet/CURRENCY-1` from 8533dff33 (BATCH-288). Critical: every posting. The arithmetic of sections 3, 4 and 10 was run by a throwaway script (200,000 drawn series with parts taken back in between: every one ended at zero); it is not in the tree.

**A company adds this by** naming a second currency, its accounts for gains and losses, and who types the rates, **sees then** a currency on its papers and accounts, **and without it** nothing speaks of currencies.

**RULE ZERO.** Blocks: the button block, lists over a source, the register of parts (`engine-parts.ts`). The part "Other currencies" is registered there and placed by the company; nothing goes into `bookkeeping/workspace.ts`. The engine knows amounts, days and currencies; it knows no paper, no bank and no country. It works for every type that posts: papers with an open amount, own types with a posting rule, journals.

## Where this stands (30 December, after the third read of both halves)
Read at f8d94a7a68: the books accepted, the people one must (`reviews/CURRENCY-1-code-books-3.md`, `reviews/CURRENCY-1-code-people-3.md`). **The must and the shoulds the order names are cured; nothing else is touched and nothing was merged.** For BATCH-299: take the last commit of this branch on top.

**For the owner, changed since the last read: two functions a login may call. No new function, login, right, table or grant to a table.**
- `platform.currency_worth_read` (stands in 0416 alone): what was told of it before was not true. It said that whoever may press a line of the bank or a deposit is answered, and it asked a pair of rights that nobody can hold. So **who may do the bank's work but may post no journal could book no fee, no interest, no deposit and no small difference, in no currency and in no company.** Now it asks the very right the act asks when it books: for a line, a deposit and a match the pair in `platform.capability_engine_grants`; for a match also the tick of who prepares the month; for an old bill the right on its own type. Any other act of the bank opens nothing. The right comes first, then whether it is home money, then the cents.
- `platform.posting_rule_worth_read` (stands in 0420 alone) has a fourth argument: what the step itself fills in, by field. It reads and writes nothing, for whoever may take that step, as before.

| Order | What is so now | Test |
|---|---|---|
| (1) the must | above | `currency-said`: a role with only the bank's right posts a fee, one with only the right of deposits deposits, in a company that knows one currency and in USD with "USD 7.00 at 1.35 ...: CAD 9.45."; without the right, or with it in the other company, refused. `bank-match-papers`: a match with a difference of 1.50 the same way, in CAD before there is a second currency and in USD |
| (2) S1 | a posting step is no warning any more; a job and the assistant ask for its rate by itself | `currency-said`: 200 records in CAD within a limit of 10,000.00 that refuses all go, the one in USD stays for a person |
| (3) S3 | an amount in home money with too many decimals is told that. A posting step asks nothing of the design where nobody in the business has a second currency (it cost 11 ms each time) | `opening-bills`: 10.123 |
| (4) S2 | the answers of a step go along: its own page, the review of an action with steps, ticked rows, a Task, a job, the assistant; with what is calculated from them | `currency-said`: another day on the page; day and hours over ticked rows, "USD 50.00 at 1.4 ...: CAD 70.00." |
| (5) people 2 | a statement line that cannot be read: "The statement line could not be read. Try again.", and no yes | `currency-said` |
| (5) people 3 | where the line is not in the money of the books its code stands at the payment, the difference, "Matched, USD" and "Left after it, USD" | `bank-match-papers` |
| (5) people 1 | showing it was a few lines, so it is shown and not refused: what a workflow proposes says the rate, and the yes is bound to it | `currency-said` |

**By the tick nothing changes:** who has only the tick "May book the month's due costs and prepare the bank" books no difference, in any currency, as BANK-MATCH-1 decided ("your role does not do that"). The order names the three in one breath; the test holds what is true for the tick.
**Found, the bank's, and left alone:** the list "Bank lines" is not shown to a role with only the tick, and a role of one company that has the button by name beside the tick reads the review there but is refused at the yes ("You do not have the right to match statements in this company"): `wayIn` in `match-steps.ts` asks for the right in that company, where `company-act-step.ts` asks for it in none. Nothing is booked. On the company's own page the tick works.
**Told otherwise than before:** where nobody has set up a second currency, a posting step in one says why it is refused at the yes and not before it. Nothing is booked, as before.
**Not covered:** where the answer to a step changes a value of its lines (not of the record itself), the page reads the old one; the press is then refused with the new figure, and nothing is booked.

**What ran on this round's code**
- PostgreSQL, each green in its last run: all files of this part (`currency-*`, `home-currency`), the six of `bank-match*`, `bank-reconciliation` and `-product`, `bank-lines-pages`, `money-to-bank`, `books-parts`, `books-gaps-money`, `-month` and `-journals`, `opening-bills`, `open-item-carry-in`, `posting-rule-*`, `ticked-moves`, `board-policy`, `bulk-jobs`, `bulk-rest`, `credit-limit`, `approval-answers`, `role-shared-month`, `lost-unit-pages`, `workflow-proposals`, `workflow-told-doors`.
- The eight files of the assistant, the 92 unit files that touch a changed file, all of `test/architecture`; both type checks 0 (`--noEmit`), lint and format, `check-expected-red.sh` (8,810 entries), the snapshot of the schema made anew.
- **Controls, red as they say and put back:** new `currency-worth-asks-what-the-act-asks` (the pair of before: "who may do this cannot"), `currency-job-at-home-goes-on`, `currency-answers-go-along`, `currency-proposal-binds-its-worth`, `currency-unread-line-has-no-yes`; written anew for the changed line `currency-worth-asks-the-operation`; and four beside them, `currency-worth-asks-the-right`, `currency-rule-worth-asks-the-step`, `currency-rule-binds-its-worth`, `currency-act-compares-behind-the-locks`.
- **Red, and told in the rounds before already:** `bulk-agent` 3 and 4, `g16-linked-reads-s2` 28, `link-set-later` 7, `task-dismiss-edit` 1 and 2, `task-sections` 2, `record-names` 1, `pr-records-reuse` 18, `test-reachability` 10, 12, 22 and 23, `repository-hygiene` 10, `dependency-boundaries` 17 to 19. `test-lock-observability` did not end within 570 seconds here (13 of 20 green, 8 red). Of `preflight` the same four are red: `declarations` (3 types), `changed-contracts`, `general-block` (its list is the same as at f8d94a7a68, compared), `reachability`.
- **Not tried in a test of its own:** the answers of a step in a Task, in a job and through the assistant (the same reading as on the page and over ticked rows); the browser by hand.

**Next:** nothing; this lane stops. Everything stays closed.

## The round before (after the second read of both halves)
**THE RULE: the rate a person read is the rate that is booked, on every road, or nothing is booked and the person is asked anew.** The must of `reviews/CURRENCY-1-code-books-2.md` is cured by it, with should 1 of `reviews/CURRENCY-1-code-people-2.md`. What was read is compared **inside the transaction that books, behind the lock of the company's row**, which a typed rate has to wait for (`worth-before-yes.ts`; a posting rule in `record-move-after.ts`). The page says the new figure: "What this is worth in the currency of the books changed since you read it, so nothing was booked. It is now: ... Look again."

**For the owner, as it was told then (corrected above).** One function of this packet opens to more people: `platform.currency_worth_read` has one argument more, the operation that books the amount. It answers whoever may post a journal in that company, and now also whoever may press that very operation there (a line of the bank, a deposit, an old bill). It reads the rate of a day and what an amount comes to, and writes nothing. No new function, login, right, table or grant to a table. `open_item_cash_choices` says of each account whether it is in another currency than the books.

**Every road that books in another currency** (looked for once over all callers of the one writer and of `prepareIssueConfirmation`)

| Road | Who reads the rate, and where | Where it is compared |
|---|---|---|
| A paper issued on its page, by the assistant, in a job over many, by an action that makes and issues it | the review of the paper: "USD 1,000.00 at 1.35 of ...: CAD 1,350.00" (a job shows its sums, not the rate) | its digest names the rate; the ledger compares under its locks |
| Ticked papers paid in one press | summary of each payment, gain or loss of each use | `tick-run.ts`, inside the transaction |
| A journal by hand, with marks or without | its page | the digest; past a page it is refused |
| "Move money" | its review | **new:** `own-money-journal.ts` (`write`), inside |
| A line of the bank that pays papers | the look: payment, each use, **and now the difference** | **new:** `match-steps.ts` (`book`), at the end, inside |
| A line matched with entries alone, and a small difference | **new:** the difference says its rate | **new:** the same place |
| Money between own accounts from a line | its review | **new:** `write`, as "Move money" |
| A step of a posting rule: the page of a record, a board, ticked rows, a Task, a button, a row of a file, the assistant | "Booked as USD 40.00 at 1.35 of ...: CAD 54.00." | **new:** the sentence goes along with the yes; `requireRuleWorthRead` compares it after the entry is written |
| Fee or interest of a statement line; deposit of receipts | **new:** said before the yes; nothing was said before | **new:** `pressAtWorth`, inside |
| An old bill brought in by a file | **new:** each row says it | **new:** bound by the row's own reading, and inside |
| Money that changes its currency | both amounts typed; between two other currencies the rate is shown | the ledger, by the ID of the rate |
| The month's end | every account with its rate | the digest of its rows |
| A credit, a write-off, a use | no rate of a day: the rate of the paper it is used on | - |
| Everything taken back | no rate: the cents of what it takes back | the ledger |
| **Nobody reads one** | an automation that takes a posting step; the match by itself (closed, called by nobody) | booked at the rate of the day, as the second read describes |

**Found on the way, and cured:** the assistant and a job over many records never read what a posting rule books (`warnsBeforeMove` did not know such a step), nor did a Task; the read of this round said they did. A job now leaves such a record out ("needs a person"), and the assistant's card says it, so the assistant always asks a person for such a step, whatever its setting says. A step of a posting rule in another currency that a person or the assistant takes without having read it is refused.

**The other shoulds.** Books 1: the difference says its rate and is bound (above). 2: tested in USD: a payment with a fee and its undo to the cent, a difference beside an entry alone, own money from a line. 3 (people 4): "This journal is in CAD ..." is gone; such a journal is refused as before, `ledger.previewChanged`. 4: a line in the money of the books is not tried beforehand. People 6: the assistant cannot fill in a use (its plans take no list of lines); it now says so and sends the person to the page of the payment, which names the gain or loss. People 5: the owner's list below is corrected.
**Not walked in a test:** several papers of one line in USD, and a supplier's bill from a line in USD; the reader worked both out by hand.
**Still not bound:** of a single use of a payment, its gain or loss: no rate of a day is in it, but if somebody pays a part in between it may differ by that part's share.

**What ran on this round's code**
- PostgreSQL, each green in its last run: all files of this part (`currency-*`, `home-currency`), all six of `bank-match*`, `bank-reconciliation` and `-product`, `bank-lines-pages`, `money-to-bank`, `books-parts`, three of `books-gaps-*`, `opening-bills`, `open-item-carry-in`, `file-import`, `posting-rule-*`, `ticked-moves`, `board-policy`, `bulk-jobs`, `when-paid-cases` and `-ways`, `ledger-document-post`, `result-marks-*`, `repeating-journals`, `booking-edges-check`.
- Four files of the assistant, some 90 unit files that touch a changed file, all of `test/architecture`; both type checks 0 (`--noEmit`), lint 0, `check-expected-red.sh` (8,805 entries), the snapshot of the schema made anew.
- **Controls, red as they say and put back:** the six new ones (`currency-line-compares-behind-the-locks`, `currency-own-money-compares-behind-the-locks`, `currency-act-compares-behind-the-locks`, `currency-opening-bill-binds-its-rate`, `currency-rule-binds-its-worth`, `currency-worth-asks-the-operation`), five older ones of this packet at a changed line, and four of other packets beside one. The controls of the migrations were not all run again: only two functions of 0416 and one of 0417 changed, and those that stand on their changed lines ran.
- **Red, and not from this round:** `bulk-agent` 3 and 4 (red at 2d6e5ffdf0 too: "no operation purchase_order_create"), and what stands below under "Red here, not of this lane".
- **`preflight`: 13 of 19 steps good, 6 red.** `format` is cured (two files, spaces only). The others name nothing of this round; `declarations` (3 types that cannot be named) and `changed-contracts` (a word in the gateway) are red at 2d6e5ffdf0 too. `reachability` waits for `ci.yml` to be packed, and `lock-observability` 8 and 20 need a user who is not root. **`general-block` is this packet's own, from slices 1 to 3, and was not told before:** the names of its own operations (`currency_account`, `_exchange`, `_exchange_void`, `_month_end`, `_rate`, `_setup`) stand in the shared lists of capabilities as those of the bank do, and `party_name` twice in the bank's `match-papers.ts`. For the reader or the joiner: whether they go into `externalNames` with their reason.
- **Not run:** the browser by hand.

## The round before (after the first read of both halves)
**The four musts are cured and the shoulds taken** (reads at 728e7490ab: `reviews/CURRENCY-1-code-books.md`, `reviews/CURRENCY-1-code-people.md`).

| Point | Cure | Test, through the page where a person presses |
|---|---|---|
| Books must 1: goods and their bill in one press were refused, also in home money | the plan for one paper is asked for only without slips (0420) | `currency-goods-press`: before and after the set-up, in CAD and in USD; goods out with their invoice |
| People must 1: ticked papers booked a loss nobody was told of | each use is asked before it is made; the sentence is shown and bound by the yes | `currency-settle`: "Loss CAD 5.00" for the bill in USD alone; another account for losses in between: nothing is booked |
| People must 2: a USD bill paid from the CAD bank stood under "Not sorted" | where one act is several entries, a place that comes to 0.00 between them is no place. A source says which column tells them apart; an act of one entry answers as before | `currency-said`: suppliers 1,392.40, a customer's 670.10, and the void; `source-report-sql`: 300 drawn reports, half with such acts |
| People must 3: a journal by hand did not say what it books | "USD 10000.00 at 1.35 of ...: CAD 13500.00." before the yes, which binds the rate, with marks (`currency-marks`) and without. Past a page it is refused: "ledger.currencyNeedsReview" | `currency-said`, `currency-marks` |
| Ruling: a posting rule | says the same before the yes to its step, and refuses with the sentences of `currency-words.ts` | `currency-said` |

**The shoulds.** Books 1: money paid ahead may stand on "other current asset". 2: what the bank shows, more than a tenth off the rate of the day, is asked about before a yes is offered. 3: a credit that a link names is worked out again at commit. 4: the upgrade of a filled database runs through 0420. 5: the four ways are walked in `currency-parts`, with the figures of the read. People 1: `currency-marks` compares results by shop, the record of a job, profit by job and the companies together. 3: ticked papers in USD without an account in USD: "Pay these one at a time". 4: a use whose day is closed says on which day it is booked. 5: a currency left out while something in it is open is named before the yes. 6: under "Limits". 7: measured, below. 8 stays.
**Found beside them:** money between two own accounts in USD (`moveMoney`) said no rate either; it does now, and its yes binds it. The void of a payment through the account in between counted as money that came in; it is taken off where it stood.

**All three slices are built.** Merged: packet/BANK-MATCH-1 at 56c0e1d31f (whole, as the note of 30 December says) and packet/BOOKS-PARTS-1 at 6d55fb11a6. The migrations are 0416 to 0420, provisional, behind the bank's 0414 and 0415.
**For the reader: the commit before the merge is e98ce2131b.** Everything in the table above and the shoulds stand there; the merge is 8123c20b64, and what the merge itself asked for comes after it.
**What the merge asked for:**
- `ledger_entry_planned` (0417) is stated once, with the lines of both: a match of own money or its planned difference; the bank's line for a customer's payment; the two branches of this part before all others. `bank_match_make` is not written here, so nothing was to be put together; the bank's stands.
- The two entries of `currency.exchangeVoid` stand for no record (`noRecord`): the pair is a row of `currency_exchanges` and no document, so it is not in `bank_record_matched`.
- The bank's press said nothing of a rate. Money between two own accounts in USD, booked from a line, says it now; and a line that pays papers in USD says what the payment is worth and what each paper gains or loses ("Loss CAD 50.00, on 7200"). The yes is bound to both. For that, the look does the press and undoes it, only in a company with an account in another currency (`bank-match-papers`, last test; two controls).
- Several ticks are `ask:<question>@<one>` here; two tests of the bank pressed them by their older name.
- `.github/workflows/ci.yml` is as it was: the parts of the tests are packed at the join.
- The wall of readers knows the bank's three new functions that read single entries (`bank_difference_planned`, `bank_match_parts`, `bank_shown`); `bank_match_lookup` reads none any more.
- `workflow-happened` was green on both sides and red together: BOOKS-PARTS-1 starts a company without the entries by hand, and the bank's new case listens to them. It is tried in a company that keeps its books here.
**What ran on the merged tree**
- PostgreSQL, each green in its last run: all files of this part, all six of `bank-match*`, `bank-lines-pages`, `bank-reconciliation`, and 34 more of the books, posting rules, credits, tax, stock and intercompany. Before the merge, at the code of e98ce2131b or just before it: 26 others of the books. `books-gaps-money` 5 is cured by the bank's slice.
- **Red, and the bank's:** `source-rights-everywhere` stops at the list "lines and what fits" ("A report names a column its source lacks"); it is red at 56c0e1d31f too. With that one list left aside, by hand and not kept, both its tests are green, with the lists of this part among them.
- The whole unit and architecture suite once, one file at a time: red is only what stands below under "Red here, not of this lane". Both type checks 0, lint 0, `check-expected-red.sh` (8,799 entries) and the snapshot of the schema.
- **Controls:** the 14 of this round are red as they say and put back, with four older ones whose text the merge touched. `currency-journal-is-reviewed` is written another way: its first text was caught by a second wall, so it proved nothing of the first. Three tests of this part clean up after themselves now, so that one red is one red.
**Written anew over the bank's text (0412, 0413):** `bank_apply_deposit_void` and `bank_match_undo` name what they take back; `bank_source_not_matched` leaves out lines of home money only; `bank_undone_pairs` and `bank_receipt_void_guard` with its trigger know `currency.exchangeVoid`. `bank_open_lines` stays the bank's. `bank.difference` and `bank.differenceUndo` are on the closed list of the writer.
**Several ticks of one question** were built twice, by BANK-LINES-1 and BOOKS-PARTS-1: one way is left (`ask:<question>@<one>`), and none ticked is an answer.
**Page readers:** this packet has none of its own.

## What stands (the build)
| Slice | Stands |
|---|---|
| 1 (0416) | home currency and set-up; home amount and rate on entries, lines and balances; rates typed, corrected, refused; the list "Exchange rates"; before the yes a paper says "USD 1,000.00 at 1.35 of 2026-05-03: CAD 1,350.00." |
| 2 (0417, 0420) | an account says its currency; money that changes its currency, and back; a use with its gain or loss, told before the yes ("Gain CAD 20.00, on 7100 ..."), booked once and taken back to the cent; a credit and a write-off at what their paper carries; ticked bills in two currencies in one press; a USD payment from a CAD account, which asks what the bank shows |
| 3 (0418, 0419, 0420) | every report at home or in one currency; the month's end; Close asks for it; the wall of readers; the list "Open amounts in other currencies"; the figures "Carried at home", "Rate" and "Gain or loss" of a paper; "What is owed, beside the books" compares at home too |

**THE ONE PLACE** is `#settle` in `open-item-capability-executor.ts`, at the end of `#apply` and `#unapply`: every use goes through it, whoever starts it (a page, ticked rows, a payment run, a step, the bank). It hands over the used-up grant and no figure; `platform.open_item_settle` reads the rest.
**Tests (PostgreSQL):** `home-currency`, `currency-acts`, `currency-money`, `currency-uses`, `currency-settle`, `currency-bank`, `currency-readers`, `currency-month-end`: the figures of section 10, both ways, with the walls. **The wall of readers:** `test/architecture/books-readers.test.ts`; a new function that reads the books and is not on its list fails.
**Tests that held another currency in books at home in CAD** set it up first, or prove its refusal: goods, equipment and tax in USD are refused now (`company-moves-refused`, `asset-lines`, `sales-tax-amounts`, `tax-report`). Seven report tests keep their old expectations on a company without a home currency.

**What ran**
- PostgreSQL: 183 files (all of the bank, of open items, of the ledger, the reports, closing, tax, credits, payment runs, and every file that has another currency beside the books), each once on the join; what was red and of this lane is cured and ran green again. The eight files of this part ran again on the last code.
- The whole unit and architecture suite once; a file that ran out of time or memory beside others ran again by itself. Both type checks on the last code: 0 and 0. Lint and format of the touched files, `regen-shared`, `check-expected-red.sh`, the check of the release files.
- **Controls:** all 195 whose text stands in 0416 to 0420 were run red and put back (34 of this packet, 161 older ones). 194 are red as they say; most ran before the last small changes, which touch none of their texts but one (the order of two questions in `open_item_settle`). **One is not:** `plan-series-key-beside-issue` (LEDGER-ENTRIES-1) stops two of its three tests; it is the same at BANK-MATCH-1's 1f70cd21c3. The restored run was measured once for each set of test files, not once for each control.
- **What the controls found:** two tests of JOB-PROFITABILITY were green for a wrong reason since the home amounts came (their forged entry no longer reached the wall); they forge the whole of it now.

**What the full run found, and is cured here:** the list of open amounts asked for a part of a list where it must ask for the whole; Customize walked a design twice (`engine-part-plan.ts` takes what was read); a company without other currencies was told another refusal for a use that is not in order; the first question to the assistant was 4 bytes over its limit after the join (one sentence of BANK-MATCH-1's is shorter); the kinds of entry were not answered in `entry-take-back-reasons` and in the register of equipment; the part of the bank was not yet tried with every other part (`part-pairs.json`: 184 orders, each works).
**Tests changed on purpose:** the pinned texts of `company-rule` and `rows-pages-replay` (new offers, no design changed); `line-accounts` and `credit-limit` set dollars up first; `ledger-dimensions`, `home-currency`, `tax-report-size` and `ledger-record-profitability` know the new columns.

**Red here, not of this lane** (on the merged tree).
- BOOKS-PARTS-1 at 6d55fb11a6 (an act of the books is no Task of the company's page any more): `bill-first-clicks`, `bought-cost-bill`, `credit-accounts-closed`, `credit-frees-work`, `credit-line-accounts`, `credit-line-accounts-taxed`, `money-asks-deposit`, `money-asks-hire`, `sections-job-credits`; `supplier-money` 9, `task-dismiss-edit` 1 and 2, `task-sections` 2, `staff-review-kinds` 2, `link-set-later` 7 (`company-act-step.ts`, and the bank's `match-steps.ts`).
- BANK-MATCH-1 at 56c0e1d31f, with what it merged: `source-rights-everywhere` 1 and 2 (above), `record-names` 1 (`record-with-lines.ts`), `g16-linked-reads-s2` 28 (`file-row-records.ts`), `role-shared-tables` 1 (`bulk_job_records`).
- Until the parts of the tests are packed at the join: `test-reachability` 10, 12, 22 and 23, `pack-postgres-shards` 9, `pr-records-reuse` 18, `regen-shared` 18 (the two lists in `ci.yml`).
- Both: `unit-parts` 2 (new unit files without a time).
- In this machine only: `dependency-boundaries` 17 to 19 and `repository-hygiene` 10 (they need Docker), `test-lock-observability` 8 and 20 (they need a user who is not root; on the merged tree the file did not end within 570 seconds by itself, red so far: 8).
**For whoever keeps the controls:** where a replaced text holds `$$`, the runner writes `$`. The migration then breaks instead of changing, and the control is red for that. 24 older controls have such a text; the one of this lane is written another way now.
**Did not run:** the browser by hand; the upgrade of a database of a real size.

**Otherwise than the design says**
- **A plan of its own for a paper** (section 4 and 6): a paper with its use, or with the two entries of its money, writes under a plan that names those papers (`ledger_entry_plans.currency_papers`). The class "the consequence" is the reason `settlement.%` with its stored rows; the class "pair" is the row in `currency_exchanges`.
- **A credit is not always at rate times amount.** Its home cents are what its paper lets go of; only what is over the paper's rest is turned at the paper's rate. At commit such an entry must be the paper its link names, or be used whole on it in that same transaction.
- **One entry for each act and paying paper**, not for each bill; when one of three bills is taken off, the entry back is for that one.
- **A payment from an account in a third currency** (a USD bill from a EUR account) is refused, by name. Section 6 speaks of home money only.
- **There is no `ledger_cash_flow_page`** here to change: money in and out is read by the reports over `ledger_source_lines`, where a pair is told as one entry.
- "Income when paid" says no "without USD": it lists each currency apart already, and lines of home money only are nothing in it (tested).
- The six new acts are not planned by the assistant; they stand in the dated list of `AI-COVERAGE.md`, section G.
- `intercompany_bill_facts` compares the currencies of the books now. Before, one open dollar entry stopped every bill between two own companies.
- The month's end is refused where nothing is left to work out ("Nothing is left to work out through 31 May 2026"), and where the figures are not those that were shown.
- One press books at most what its day holds: a rate corrected for an older month moves money and loans of the later months too, so those are worked out again; Close asks for it.

- "What is owed, beside the books" and the page of who owes what compare each currency by itself (`open-accounts.ts` read the statement before, which adds up at home now).

## For the owner's list (nothing is taken as given)
**One new right**, `currency_rates_write` ("type exchange rates"). No role has it until a company ticks it. **No new login, no table grant.** Two permanent names of accounts (section 5).

No grant on a table changed, and no function changed its login.

| Function (all new, all ask the company inside) | Login | Does | Asks |
|---|---|---|---|
| `platform.currency_apply_setup` | `north_star_runtime` | writes home currency, accounts, age of a rate | `books_configure` |
| `platform.currency_setup_read` | `north_star_runtime` | reads what is set up, the company's cash accounts with their currency, and which accounts, loans too, hold something open in another currency, without the amounts; who may only type rates reads that too | `books_configure`, the new right or `journal_read` |
| `platform.currency_apply_rate` | `north_star_runtime` | writes one rate | the new right |
| `platform.currency_rates_read` | `north_star_runtime` | reads rates and what was booked at them | the new right or `journal_read` |
| `platform.currency_apply_account` | `north_star_runtime` | says the one currency of a bank account, a till or a loan | `books_configure` |
| `platform.currency_apply_exchange`, `platform.currency_apply_exchange_void`, `platform.currency_exchange_read` | `north_star_runtime` | write the two entries of money that changes currency, take both back, read them before that | `journal_post` (there is no right of its own for turning back) |
| `platform.currency_month_end_read`, `platform.currency_apply_month_end` | `north_star_runtime` | read, then write, the month's end | `journal_post` |
| `north_star_internal.currency_source_rates` | `north_star_module_runtime` | the list "Exchange rates" | `journal_read` |
| `platform.open_item_settle` | `north_star_runtime` | writes the row beside a use and its gain or loss; also takes both back | the used-up grant of that very use, or of its taking back, in the same transaction and by the same person |
| `platform.open_item_settle_preview` | `north_star_runtime` | reads what a use would gain or lose, and writes nothing | the right to use, or take off, that payment |
| `platform.currency_worth_read` | `north_star_runtime` | reads what an amount in another currency is worth at home on a day, and writes nothing | `journal_post`, or the right that the act that is named asks when it books: the ledger's right on a line of the bank, a deposit or a match, for a match also the tick of who prepares the month, for an old bill the right on its type |
| `platform.posting_rule_worth_read` | `north_star_runtime` | reads what a posting rule is about to book at home for one record, and writes nothing | the right to take that very step; it is told what the step fills in |
| `north_star_internal.currency_source_papers`, `north_star_internal.currency_source_month_ends` | `north_star_module_runtime` | the list of open amounts in other currencies, the three figures of a paper, the tie at home | the gate of the reports of the books |


**Six new operations of the books**, each with a permission of its own that a role is given or not: `bookkeeping_currency_setup`, `_rate` (never in a role's "all"), `_account`, `_exchange`, `_exchange_void`, `_month_end`. A page shows one only where a company placed its button.
**New tables; no login reads or writes them, only the functions above:** `currency_setups`, `currency_exchanges`, `currency_month_ends`, `open_item_settlements`. One column more on `ledger_entry_plans`: `currency_papers`.
**Changed, with the login and right they have.** Writers: `platform.open_item_post` (a new body around the old one, which is `north_star_internal.open_item_post_alone` now and is called by no login), `ledger_plan_entries`, `ledger_apply_document_post`, `bank_apply_deposit_void`, `bank_match_undo`; called by no login: `ledger_write_entry`, `ledger_entry_balanced`, `ledger_entry_planned`, `ledger_manual_plan`, `ledger_close_findings`, `dated_factor_on`, `bank_reverse_post`, `open_item_post_plan`, `open_item_post_account_plan`, `open_item_verify_legs`, `bank_undone_pairs`, `bank_receipt_void_guard`. Readers: `ledger_statement_page`, `ledger_report_page`, `ledger_manual_review` (also tells the rate and the worth of a journal in another currency), `ledger_file_accounts`, `ledger_file_lines`, `ledger_result_page`, `ledger_result_entries`, `ledger_own_result_lines`, `ledger_record_pl`, `ledger_read_cost_object_pl`, `ledger_read_consolidated_trial_balance`, `ledger_source_lines` and `ledger_source_balances` (made anew, the lines with five columns more, the balances with four, the same grants), `intercompany_bill_facts`, `open_item_cash_choices`, `bank_source_not_matched`. `dated_factor_record` and `dated_factor_on` (0142) stay internal: no login calls them.
**Closing the books is refused** by one more guard, `currency_close_guard`, while an amount in another currency is not worked out for that day. It is a trigger of its own; nothing that closes books was changed.
**The online card is refused** by a trigger of its own (`card_home_money`) in a company whose books are not in CAD: "card.currencyUnsupported".

## What the check said, and what is otherwise
1. **Tax on a paper in another currency is not refused today.** It posts: `tax-report.test.ts` books USD 70.00 with USD 7.00 of Tax A into account 2100. The order says it "stays refused", so the refusal has to be built, and that test changes.
2. No function adds two currencies today. Of the 98 SQL functions whose newest text reads `ledger_lines` or `ledger_balances`, 52 add; 45 of these name the currency, and the 7 that do not (such as `bill_claim_complete`) add the lines of one entry or one goods movement. Counted by script over the texts, not by running them.
3. What the program does today with a USD paper is to keep it beside the CAD ones for ever. So the danger is not a wrong sum but a statement in two halves.

## 1. The home currency of a company
**Rule.** `ledger_companies.home_currency`, with how it came: `said` by a person, or `found`. It cannot change once the books hold an entry (`ledger.homeCurrencyFrozen`, under the company's row lock).
- **Companies with entries in one currency:** that one, `found`. **Without entries:** CAD, `found`, still free. **With entries in several:** empty. Nobody can know the old rates, so such a company stays exactly as it is, apart, and cannot add this part ("These books hold CAD and USD without a rate. Start new books to use currencies."). No company is live.
- **A company that keeps its books in USD only** places the one button "Say the currency of the books" and presses it before its first entry. *Reason:* a question at "Set books start" would speak of currencies to everybody. *Cost:* its first USD entry is refused until then, in words that name the button.
- **From now on an entry in another currency than home is refused** where the part was not set up: "These books are kept in CAD. Set up other currencies first, or write this in CAD." *Reason:* one such entry without a rate could never be added up later. *Cost:* this takes away what works today (question 1), so it lands only together with the set-up (section 14); the dozen or so test files that hold USD in the books set the part up first.

## 2. The home amount on every line and balance
| Where | New | Says |
|---|---|---|
| `ledger_entries` | `rate`, `rate_day`, `rate_factor_id`, `rate_from`: all empty for home | which rate, or which entry or amount it came from |
| `ledger_lines` | `converted` (empty for home); `home_amount`, worked out by the database as `coalesce(converted, amount)` | the line in home money |
| `ledger_balances` | `home_debit_total`, `home_credit_total` | sums of `home_amount`, checked in the same transaction like the others. The table is a projection, not a posted entry: one statement of the migration fills both from `debit_total` and `credit_total` |

**Entries that exist are not touched.** No update runs and the append-only trigger is never switched off: an empty `converted` *means* "home". The quarry switched the trigger off and rewrote every row; that is left. The test compares every old column and digest of a filled database before and after. *Cost:* PostgreSQL writes the lines table anew once when the worked-out column is added.
- **The fingerprint** (`ledger_entry_digest`) keeps its one formula. The rate stands in fields of its own, as ruling 4 says; otherwise the claims of stock and bills no longer find their entries. An entry with lines of home money only would hold nothing but zeros there, so its home amounts are put into its provenance, which the fingerprint covers.
- **The caller never sends a home amount or a rate.** The writer looks the rate up for the day of the entry. Three exceptions, each proven from stored rows: a mirror copies its original; an entry that follows a paper takes that paper's rate (a credit of its lines, a write-off); money that changes currency brings the amount that really arrived (section 6).
- **An undo names its entry.** `bank_apply_deposit_void` and `bank_reverse_post` hand in opposite lines without naming what they take back. In another currency the writer refuses them unless they name it, and then copies its home cents. A USD fee booked at 6.75 goes back at 6.75, whatever the rate says since.
- **Two walls of the writer open, for these reasons only:** `amount > 0` on every line (a line of home money only, in a settlement, a month's end and their taking back), and "a control account is touched only by issue and void" (the same two reasons).
- **Closed list in the writer** of what may be in another currency: papers and their voids, opening papers, uses, manual entries and their turning back, posting rules, the month's end, money that changes currency. Everything else refuses by name (section 9). A new kind of entry is therefore refused until somebody thought about it.

## 3. One entry, one currency, and two sums that agree
**An entry keeps one currency.** It balances in that currency and in home money. *Reason:* between thirty and forty functions tie lines to entries by currency (counted by a search of the texts); a line in a second one would vanish from them without a word. What needs two currencies becomes two entries in one transaction (section 6).
- **Rounding inside an entry.** The home total H is the total times the rate, rounded once, halves to the even cent. Each side shares H by a running sum: line k gets round(H × sum to k ÷ total) less what the lines before it got. Both sides come to H exactly, always. *Reason:* the quarry rounded each line and put the rest on a line of a rounding account, which a company without that account met as a refusal on some amounts and not on others. *Cost:* a line can stand one cent beside its own product.
- **A line of home money only** has amount 0 and a home amount. It is allowed only in uses and at the month's end. That is how a USD account loses CAD without losing USD.
- The deferred check at commit works all of this out again from the stored rows. An entry whose H is 0 is refused (`ledger.homeAmountZero`).

## 4. A payment is put on its paper: THE ONE PLACE
Agreed with BANK-MATCH-1 as its design of 5765668ae0 says it: `#apply`, the table `platform.open_item_settlements` beside the row, the reason `settlement.exchange`, one plan class "the consequence". This lane makes the table.
- **What a paper carries** is the home amount of its own control line. A use of `a` lets go of round(left at home × a ÷ left) on each of the two papers; the use that brings a paper to 0.00 takes all that is left. **Gain or loss = the two shares compared.** So a use asks for **no rate**: both papers have theirs.
- **The entry:** the control account gets the difference as home money only, against the account for gains or for losses. Owed to us: more came than was carried is a gain. Owed by us: more went than was carried is a loss.
- **Its day:** the later day of the two papers, never before the books start (two opening papers are dated the day before it). If the books are closed through that day, the first open day, and the review says so. *Reason:* IAS 21 puts it in the period of the payment; for a closed month the month's end already has.
- **Used in the press that issues it,** a credit or write-off takes its home cents from what the paper lets go, not from a rate: 333.32 USD left carries 449.99, at 1.35 the credit would give 449.98; the paper's figure counts. A credit used later may differ by a cent from what the paper still carries: that cent is booked, not refused.
- **Taken back:** the row's stored shares go back onto the papers, and an entry books their exact opposite, never a figure worked out again. **It is of the day of the press**, like every undo of one plan (0273), so it meets no closed month; for a payment dated ahead never before the day of the entry it takes back. The settlement row has the column `undo_entry`, set once and never again: a row is undone once, and "left at home" is worked out from the rows that are not undone. Where a use had no difference no entry is written, and the row says `undone` all the same. No second row.
- **Rows stand only beside uses of papers that carry a rate.** The check at commit asks for one there and nowhere else, so the online card (CAD only, 0117) and every home use stay as they are. If home is not CAD, a card is refused.
- **Guards:** the shares given and what is left always add up to what the paper carries; left 0.00 means left 0.00 at home. Checked at commit, under the locks of both papers, which `#apply` holds already.

**Asked of BANK-MATCH-1 and agreed there** (packet/BANK-MATCH-1, THE ONE PLACE): (a) one consequence for each act **and reason and paying paper**: ticked rows pay in several currencies in one press, and a fee and a loss can meet in one match; (b) `consequence_entry` is not simply mirrored: one entry can cover three bills of which one is taken back, so the undo is an entry for the rows taken back; its provenance names them, and "written in this same transaction" becomes "written or taken back"; (c) a row only where a paper carries a rate; (d) a line on a USD account finds USD papers only; its allowed difference is in USD and books at the day's rate.
For DUE-PARTS-1: the share is worked out on the whole paper, not on a part of it.

## 5. The accounts, the rates and who types them
- **Two kinds of account** are added to ADR-0093: `exchange_gain` (income) and `exchange_loss` (cost). These names are permanent (door 2). The company makes the accounts with "Put account" and names one of each in the set-up; for the month's end it may name two others, else the same ones are used. No other account is ever chosen, and without them nothing in another currency posts.
- **A rate** says: 1 USD is worth 1.35 CAD, for one company, on one day, typed by one person. Table `dated_factors` stands since 0142. No feed.
- **How old:** the newest rate on or before the day, at most 5 days back; a company may set 0 to 31. A missing or older one refuses and names the day. It is never 1 and never turned round by itself.
- **Typing it:** a form with currency, day, rate. No day after today. A rate more than 10 % away from the last one is shown beside it and needs a second yes: 13.50 for 1.35 is the likely mistake.
- **Correcting it:** a new version for the same day; the old one stays readable. **Nothing posted changes.** The answer names the papers booked at the old one; whoever wants them otherwise voids and issues again. The month's end is worked out again (section 7).
- **The yes covers the figure.** The review shows "CAD 1,350.00" and hands on the ID of the rate it used, only to compare. Another rate since: "Something changed since you looked. Look again." Nothing is booked.
- **Two people at once:** both are kept, the later one counts, and the second is told what the first typed. **The same form twice:** one rate.

## 6. Accounts in dollars, and money that changes its currency
- **An account may say its currency** (`ledger_accounts.currency_code`). A bank or cash account that says none is in home money and takes nothing else; one in USD takes USD only. It is set at the start, or later if all its lines agree. *Reason:* today one account can hold both, and no statement of a bank does.
- Statement, matches and deposits are kept by account and currency already (0199). They compare USD with USD and need one change: a line of home money only (amount 0) is never offered to match.
- **Money from one currency to another** (`moveMoney`, today refused): the person types both amounts, as the bank shows them. Two entries in one transaction, through the kind of account `currency_clearing`, which ADR-0093 has. The USD entry carries exactly the CAD that left; the rate is worked out from the two amounts, not looked up. The account in between ends at zero in home money. Buying dollars is therefore neither gain nor loss.
- **A USD bill paid from a CAD account:** the payment asks "how much left the account". The same two entries, then the use of section 4.
- **Plan:** a second new class, `currency.pair`: two entries that name each other, one each way through the account in between, the same home amount. It touches no row beyond those behind the books row, so the order of locks stays. A void takes both back.

## 7. The month's end
One press, "Work out open amounts", for one day before today. It needs a rate for that day for each currency held.
- **What is worked out again.** Each kind of account carries one of three words in `ledger_core_roles`:

| Word | Kinds | Why |
|---|---|---|
| worked out **and turned back** the next day | receivable, payable and the credits on them (customer credit, supplier credit) | a paper settles them later and compares with what it carries, so May's part would count twice |
| worked out **and stays** | money, undeposited money, loans, accrued costs and the two "other current" kinds | no paper ever takes that difference. Turned back it would come again every month for ever |
| **never** | all others: goods, equipment, costs paid ahead, income to come, deposits and prepayments, tax, equity, income, costs (IAS 21.23), and `currency_clearing` by name | the account in between is at zero in home money by itself; worked out it would show a gain nobody made |

- **How much:** for each account and currency, the balance that day at that day's rate, less its home balance that day. Lines of home money only, one entry for each currency.
- **The plan class "month's end".** One press writes two entries for each currency (what is worked out, and what is turned back), so it needs a class of its own, the third: accepted only when a stored row of `currency_month_ends` (company, day, currency, press) names exactly these entries, on the two or four accounts of the set-up and the kinds above.
- **Two at once count once.** The act takes the company's books row first, as every plan does, and reads the balances only after that. The second press then sees what the first booked and writes nothing.
- **Pressed again it books only what is missing**, because it compares with the balance as it now is. After a corrected rate or a late paper one more press puts it right. So no undo is needed. The turning back is of the next day, so the balance of that day does not hold it.
- **Close** refuses while a figure of that day is not worked out: "USD 600.00 is open. Work out open amounts through 31 May first." Its check of the projection (0152) compares home sums too.
- **By the clock:** nothing.

## 8. Every reader of the books
**Rule one: without a home currency nothing is added up.** A company with entries in several currencies and none said has `home_amount` equal to the amount, which means nothing there. Every reader asks first and answers such a company by currency, as today. It is in the test of all readers.
**Rule two, for all others.** Not asked for a currency, a reader adds `home_amount`. Asked for one, it adds `amount` in that one. It never adds `amount` over two. For a company in one currency both are the same figure, and its answers stay byte for byte.

| Readers | Become |
|---|---|
| income and balance (`ledger_statement_page`), trial balance and account detail (`ledger_report_page`), file for the accountant (`ledger_file_*`) | home; "USD only" as a choice; detail shows both amounts and the rate |
| money in and out (`ledger_cash_flow_page`) | home. A pair is read as **one** entry: buying dollars is neither in nor out, and a USD bill paid from a CAD account is money to suppliers, not to the account in between. What the rate did to money held is a line of its own (IAS 7.28), neither in nor out |
| the tax report (`tax_report_page`) | stays apart by currency, and says so: an invoice in USD with a 0 % code or with none is listed under sales in USD. What it is worth at home on the return is a question for the accountant |
| results by job and mark (`ledger_result_*`, `ledger_own_result*`, `ledger_record_pl`, `ledger_read_cost_object_pl`), budget beside the books | home. Gain and loss carry no job: they stand under "no job" |
| sources for reports (`ledger_source_lines`, `ledger_source_balances`) | the columns of today keep the paper's currency; beside them home amount and home currency. The report block refuses to add two currencies already (rule 5 of `engine-sources.ts`) |
| own companies: `ledger_read_consolidated_trial_balance`, `ledger_companies_together`, `ledger_intercompany_*` | compare home currencies instead of all currencies; steps between companies stay in home |
| bank (`bank_figures`, `bank_open_lines`, `bank_source_not_matched`, deposits), owed lists, customer's statement, payment runs | stay in the paper's currency, one total for each; leave out lines of home money only |
| owed beside the books | two ties: in the paper's currency as today, and at home against what open papers carry, with what the month's end put on top named apart |
| income when paid (`ledger_cash_*`, 0404) | stays apart by currency, and says "without USD 1,000.00". Its home figure is left out, and so are lines whose amount is 0 |
| stock, equipment, months, company moves, closing | only ever meet home entries (section 9): `amount` is home there |

**The wall against the next one:** a test lists every SQL function that reads these two tables with its row above. A new or changed one that is not on the list fails. A second test runs all of them over a company with CAD, USD and EUR and compares with sums worked out by hand; a third over a company with CAD and USD and no home currency, where no reader may give one figure for both.

## 9. Refusals of a second currency today
| Refusal | After |
|---|---|
| `moveMoney` "Money that changes its currency on the way is not booked here" | falls (slice 2) |
| `ledger.consolidationMixedCurrency`, `currencies` of companies together, for companies with one home currency | falls (slice 3) |
| `openItem.currencyMismatch`: payment and paper in two currencies | stays. A CAD payment of a USD bill goes by section 6 |
| `bank.mixedCurrencies`, `bank.currencyMismatch`, `openItemPost.creditCurrencyDiffers`, `recognition.creditCurrency` | stay, and are right |
| `intercompany.otherCurrency`, `companyMove.currency` | stay: a question of two sets of books |
| `billClaim.currencyMismatch`, `supplierCredit.currencyDiffers`, `stockCost.otherCurrency`, `stockFinish.currencies`, `stockDifference.*` | stay |
| limits, order figures and totals of own types (`otherCurrency` in `credit-limit`, `bill-rules`, `ordered-for`, `made-totals`, `starting-value`); online card in CAD | stay: they show no figure rather than a converted one |

**New refusals,** because the figure would be wrong without a word:
- **Tax:** any line on a tax account in another currency, and any paper with a tax code that is not 0. "Your accountant has to name the rate for tax first."
- **Goods at a cost** in books that hold stock, equipment, income or cost over months, cost of made things. They keep the rate of the day they came, not today's. *Cost, and the largest one:* a company that buys its goods in dollars and has stock in its books cannot book them yet. That is a piece of its own (the arrival turns the cost into home money once).
- **Money in advance** (customer deposits, supplier prepayments): the standard (IFRIC 22) keeps the day of the money for the income, and no gain or loss. For the accountant.

## 10. The figures by hand
Bill of 1,000.00 USD at 1.35: payable 1,350.00 CAD. All in CAD.

| Case | Paid | Let go | Loss | Left on the bill |
|---|---|---|---|---|
| whole, at 1.38 | 1,380.00 | 1,350.00 | **30.00** | 0.00 |
| first half 500.00 at 1.38 | 690.00 | 675.00 | 15.00 | 675.00 |
| second half at 1.38 | 690.00 | 675.00 | 15.00, together **30.00** | 0.00 |
| 100.00 USD at 1.35, paid at 1.38 | 138.00 | 135.00 | **3.00** | 0.00 |
| from a CAD account, 1,392.40 left it | 1,392.40 | 1,350.00 | **42.40** | 0.00 |

**Three uneven parts**, bill of 1,000.00 USD at 1.3527 = 1,352.70:

| Part | Rate | Paid | Let go | Loss | Left |
|---|---|---|---|---|---|
| 333.33 | 1.38 | 460.00 | 450.90 | 9.10 | 901.80 |
| 333.33 | 1.3655 | 455.16 | 450.89 | 4.27 | 450.91 |
| 333.34 | 1.3412 | 447.08 | 450.91 | -3.83 | **0.00** |

Together 9.54 = 1,362.24 paid less 1,352.70. Each part turned at the bill's own rate would let go of 1,352.71 and leave a cent for ever.

**A month's end between.** Bill 1 May at 1.35; 31 May at 1.37; paid whole 10 June at 1.38. May: 1,370.00 - 1,350.00 = loss 20.00. 1 June: 20.00 back. 10 June: loss 30.00. June carries 10.00, together 30.00.
**With a part paid.** 400.00 on 20 May at 1.36: paid 544.00, let go 540.00, loss 4.00; left 600.00 USD = 810.00. 31 May: 822.00, loss 12.00. June: 12.00 back, 600.00 at 1.38 = 828.00 less 810.00, loss 18.00. May 16.00, June 6.00, together 22.00 = 544.00 + 828.00 - 1,350.00.
**A loan over three months.** USD 1,000.00 borrowed 1 April at 1.35, repaid by journal 10 June at 1.38 from a USD account. 30 April at 1.36: loss 10.00, the loan carries 1,360.00. 31 May at 1.37: 10.00 more, 1,370.00. 10 June: 1,380.00 goes off, USD 0.00 and CAD 10.00 stand. 30 June: loss 10.00, the loan stands at 0.00 and 0.00. 31 July: nothing. Together 30.00, once.
**The account in between.** After a USD bill paid with 1,392.40 it holds USD -1,000.00 (CAD -1,392.40) and CAD 1,392.40: 0.00 at home. Month's end at 1.37: nothing is booked on it.
**A missing and an old rate.** Payment of 10 June. No rate: refused. Newest of 4 June (6 days): refused, "The last rate for USD is of 4 June. Type one for 10 June." Newest of 5 June (5 days): taken.

## 11. What a person reads and presses
| Thing | In the catalogue, of the part "Other currencies" |
|---|---|
| Set up other currencies; Say the currency of the books; Type a rate; Work out open amounts | acts. The part needs "Put account" and "Set books start" of the part Books |
| Rates, with who, when and the versions; open amounts in other currencies with what they carry | lists over sources |
| "carried at home", "rate", "gain or loss" of a paper | record facts, for any page, condition or workflow |

The review of a paper adds one line, "USD 1,000.00 at 1.35 of 3 May: CAD 1,350.00"; that of a use "Loss CAD 30.00, on 7100 Exchange loss". In home money neither line is there.
**Taken off:** buttons, lists and lines go; entries, rates and what papers carry stay, and the statements still add them up. Open USD papers stay open and can still be paid, because the use needs no rate, but a new payment does: named before the yes. Added again, all is there.
**Changed design:** a paper keeps the rate it was booked at, whatever its type says later. **Assistant:** it may draft the part and show rates. It cannot type one: a rate asks a person's yes, and its text names the amount, never the assistant's own figure.
**A second company** has its own home currency, rates, accounts and right; a rate is never shared.
**Cost on 10,000 papers:** one row read for a rate, one row for each use, no search. The month's end reads the balances, not the papers. Statements read the same rows as today; measured before and after.

## 12. The change to ADR-0093 (its text comes with slice 1)
Section 3: two kinds of account, permanent, and the word "worked out again" on every kind. Section 4: "currencies stay separate, no conversion" becomes "one currency for each entry, and its home amount"; a line may be 0 in its currency if it has a home amount, in uses and at the month's end only. Section 6: two plan classes, consequence and pair, and the day of a use. Section 9, row Currency: rate frozen on the entry; gain or loss at the use; month's end. Section 8: Close asks for it. The kernel note changes in the rows of the one writer, the plan, the matching of papers and the close.

## 13. A company in another home currency in the combined statements (later, with TOGETHER-1)
Nothing more has to be stored now: each company has its home currency and its home sums. Later: assets and debts at the rate of the last day, income and costs at a rate for the period, equity as it was, and what is left over on a line of its own, "Difference from other currencies", never inside another figure (IAS 21.39). Until then `currencies` refuses, now by home currency.

## 14. Slices: pushed one by one, landing together in one batch
Never a rate without its gain and loss, and never a refusal without the way to set it up. So no slice lands alone, and no USD entry can be posted in between with an empty `converted`, which would read as home.

| Slice | What | Tests |
|---|---|---|
| **1. The books know their currency** | home currency and its set-up; home amount and rate on lines and balances; the migration of what exists; rates typed, corrected, refused when missing or old | a filled database before and after: every old column, fingerprint and figure the same; two people set it at once |
| **2. Papers and accounts in another currency** | the accounts' currency, uses with gain and loss, taken back, money that changes currency | all of section 10 but the month's end; a made-up type; a posting rule; ticked rows in two currencies; void; 1,392.40 |
| **3. The month's end, and all readers** | work out, close; every reader of section 8 | section 10; pressed twice; two connections at once; a loan over three months; the account in between; corrected rate; the list of readers |

**Controls, one red each:** two sums that disagree; a home amount sent by the caller; a missing and an old rate; tax in USD; an entry outside the closed list; a use without its row; a part that leaves a cent; a take-back worked out again; a consequence without its use; one half of a pair; a rate typed without the right; a rate or a use of another company; the month's end twice, and by two at once; a loan turned back; two currencies added for a company without home currency; a rate changed since the review; two payments on one bill at once.
**Order with others:** the one writer is changed by LOCK-PARTS-1 too, so not side by side. Slice 2 merges packet/BANK-MATCH-1 when its slice 1 is accepted; until then its arithmetic stands with unit tests. BANK-LINES-1 keeps the currency on the account's lines.

## Limits
- **The finder of the bank offers no paper in another currency than its account,** also where the text of the bank names it. A bill in USD that left the bank in CAD is paid from its own page, which asks what the bank shows; the line is then matched with that entry. The half at the bank names no record, so where a company lets something wait until the bank showed all of a payment (`bank_record_matched`), such a payment goes on waiting. To take its money back while that half is matched is refused, as before.
- What a paper carries is read from its uses, one index for each side. **Measured** with 10,000 papers in USD beside 10,000 in CAD, 5,000 of them used: the figures of one paper 56 ms before and 5 ms now, a page of fifty 61 and 9, because only the papers asked for are read; the whole list of open amounts, which reads them all, 84.
- A report of money in and out that a company saved before this part keeps its old columns: it stays apart by currency, and shows a payment through the account in between on that account. The way out: open it in Customize and choose the columns "at home".
- The figures of a paper are those of now, not of a day in the past.

## Test it yourself
In a company with books in CAD: Customize, add the part "Other currencies" and its buttons. "Set up other currencies": the accounts for gains and for losses. Say that one bank account is in USD. "Type a rate": USD 1.35 for the first of the month, 1.38 for the tenth. Write a bill of USD 1,000.00 of the first and issue it: the review says CAD 1,350.00. Pay it on the tenth from the account in USD and use the payment on it: the review says "Loss CAD 30.00". Yes. The list "Open amounts in other currencies" no longer has it, and the balance sheet owes nothing. Take the payment off: 30.00 comes back.

## Left out
Rates from outside; tax in another currency; goods, equipment and months in another currency; money in advance; income when paid in home money; a rate typed on one paper; a paper in one currency paid by a paper in another; more currencies than CAD, USD and EUR (a row each in `ledger_currencies`).

## Questions
**Answered by the reader, yes to all four:** a second currency refuses without the set-up (landing with it); the running sum instead of a rounding account; nothing without a paper is turned back; a credit takes its paper's rate.

**For the owner:** the new right; the two permanent names `exchange_gain` and `exchange_loss`; that goods bought in dollars wait for a piece of their own.
**For the accountant** (only what stays refused waits): the rate for tax; what a USD sale without tax is worth at home on the return; money in advance; whether gains and losses at the month's end stand on accounts of their own.
