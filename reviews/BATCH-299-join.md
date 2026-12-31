Verdict: ACCEPT
cf8c30fab1ac9c20a4dab6083cf50ff8b7cf1f53

Read: the four merges against what git alone makes of them, every commit that is no merge, 187 functions by script (base, both sides, joined), the picture of the database against the base, all controls by script, and test merges with 296, 298, 300 and 301. By git only: nothing was run, no test and no page.

## Musts
None.

## Shoulds
**1. The owner's list of what is LIVE is not complete. Put this right in the record before the owner is asked for the yes.** Three things are missing (`docs/execution/packets/BATCH-299.md`, line 16, and the lines on rights and accounts above it):
- **A second new refusal, live from day one: a booking in another currency than the company's own.** The record says it further up as a fact, not under LIVE and not as a refusal. Every company gets a home currency: that of its entries, or CAD where it has none yet (`0438_home_currency.sql`, line 22). Books that already hold several currencies get none and stay as they were.
  - Case A: a company in CAD with a supplier bill of USD 500.00. Until now it was booked as USD 500.00. From the join on it is refused: `ledger.currencyNotSetUp: CAD, USD`.
  - Case B: a company with no entry yet that keeps its books in USD. It gets CAD, and its first bill of USD 500.00 is refused. The act that says another home currency (`currency_apply_setup`) is there, but its button is closed in the real sign-in, so nobody can cure it on a page.
  - Nothing is booked wrong in either case. Cure: name it as the second new refusal, and say who sets the home currency of a company that is not in CAD while the button is closed (for example at the install).
- **Six new rights of the application, beside the one the record names.** `currency_rates_write` is the only new right of the ledger. The release we ship also has six new operations, each with a right of its own: `bookkeeping_currency_setup`, `_rate`, `_account`, `_exchange`, `_exchange_void`, `_month_end`. By the rule in `learn-guide.ts` whoever holds "all rights" gets those that are not given by name only; I read that as all but the one for rates. No page of the release has a button for any of them.
- **Two new kinds of account**, "Exchange gains" and "Exchange losses". They can be chosen in "Add or change an account" from day one.

**2. The record still says "Status: BUILDING".** The third slice of BOOKS-START-1 and the new numbers come later. This verdict is for this commit alone.

## 1. A company with one currency
Postings, papers, the bank, the close and reports give the same entries and the same figures. All new branches of the writer are skipped for money in the home currency, and the readers of the books give the home amount, which is then the same amount. The differences I found:
- Another currency is refused (should 1). With it go three cases that used to be let through: tax on an invoice in USD, a machine bought in USD, goods paid in USD. Two old tests that proved the first two now prove the refusal.
- A company without books or entries counts as CAD.
- An account that was given a currency of its own takes no other. None has one until somebody says so, and that button is closed.
- A card payment through the old card service is refused where the home currency is not CAD.
- The review of a journal without marks answers with no rows, where it refused before.
- The first day of the books and an account without a first day: see 3.
- Two more kinds of account in the list. Some words about the first day are new.
- Records from a file: 1,501 instead of 1,200 per call. That part is closed.

## 2. At a rate nobody read, twice, or half
I found no way in this commit.
- **Fee in dollars:** the page says rate, day and worth. The press works them out again behind the locks, in one transaction, and books nothing if they differ.
- **List of entries in dollars:** each entry says its rate before the yes, and the yes carries a digest that holds the rate. The database refuses a foreign journal without it (`ledger.currencyNeedsReview`). This was missing after git's merge; 5b0e9a3472 put it in.
- **A step of a posting rule** by any door is refused when nobody read its worth (`requireRuleWorthRead`).
- **Balances and old months** come in only in the home currency. That is said when the list is looked at, and the writer asks it again. A second list, a month that stands, or a month before one that stands is refused.
- **Half:** an old month is two entries of one press, and `ledger_history_paired` holds that they are exact opposites. Taking back writes the opposite with the same home cents, and is refused while a bank line is matched, also one on no reconciliation yet. That was a real gap between the pieces, cured in 0444.

## 3. Live in the real sign-in from the day of the join
1. **The first day of the books may move or be taken off.** Who may set up the books can correct a wrong first day while nothing stands but openings that were taken back whole. What can go wrong: a day moved by mistake changes which papers count as from before the books; it can be moved back in the same state, and a carried paper, a closed month, a begun statement or stock in the books stops it.
2. **An account may be switched off while there is no first day.** Before, a first day was needed. What can go wrong: a needed account is off and a later booking is refused until it is on again; no amount changes.
3. **New refusal, in the record:** the first day stays where a month was closed, a bank statement begun, or stock is in the books. What can go wrong: somebody who could move it before now has to undo that first.
4. **New refusal, not in the record's list:** another currency than the company's own (should 1). It lets nobody do more. What can go wrong: a company that books dollars today, or begins in dollars, stands still.
5. **Two new kinds of account** to choose. What can go wrong: a wrong choice; nothing books to them by itself.

**The rest is closed, in the program and in the database.** `staff_member_closed_part` and `staff_part_waits` are letter for letter those of the base, and hold the button of an engine, ticked rows, a list of the program, booking by itself, and the step of a file. `declareReadySet`, `declareEnginePart`, `declareFileImport`, `declareBudget` and `declareOpenItemCarryIn` wait for their own yes. The pages of the sets are wired in the local demo only.

## 4. The owner's table against the picture of the database
| | Count | In the record |
|---|---|---|
| New functions a login may call | 28 (23 newly granted to the web login, 5 to the module login) | yes, 14+5+5+4 |
| One function signed anew, same login | 1 (`bulk_job_undo`, one argument more) | not counted there, no harm |
| New functions in all / changed bodies | 101 / 45 | no need |
| New tables | 8, all closed by row security, no login has a right on any | yes |
| New logins, rights on tables or columns, anything open to everybody | 0 | yes |
| New rights of the ledger | 1 | yes |
| New rights of the application | 6 | **no** |
| New kinds of account | 2 | **no** |

Every new function that a login may call runs with a fixed search path.

## 5. Tests, controls, limits
- No test file and no control is gone. All 9,316 places that the 785 files of controls name stand exactly once.
- Two cases have another name because the answer changed: `sales-tax-amounts` (an invoice in another currency) and `asset-lines` (a machine in another currency). That is CURRENCY-1's own decision, not the join's. The credit for a taxed dollar invoice therefore has no test until tax in another currency opens.
- `company-moves-refused` proves its old case on books without a home currency, and the new refusal beside it.
- No skip was added, and I found no limit raised by the join. The baseline of general blocks has four new lines, each with its reason. The nine new controls each break one thing that the join itself decided.

## 6. Traps for the next merges
Where git shows no conflict in a migration, or something goes without a word:
- **296, the readers of the books.** 0440 makes `ledger_source_lines` and `ledger_source_balances` anew, with the same arguments. If 0440 runs after 296's `0446_books_join_plans.sql`, `enable_nestloop = off` is gone from both and nothing says so. State it in 0440 too. Control: `xp1-every-pair`.
- **296, `bank_match_undo`: not in the record, and money.** 299 (0438) and 296 (`0439_row_makes.sql`) each write it whole, in files of different names. The later one wins.
  - If 299 wins, `bank.lineBooked` is gone: a bank line of 80.00 that a rule already made a record of can be let go and booked a second time.
  - If 296 wins, `currency_takes_back` is gone: a difference of USD 10.00 booked at 1.35 (CAD 13.50) goes back at the rate of another day, say 1.40 (CAD 14.00), and 0.50 stays.
  - The last text needs both lines, and a control for each.
- **296, `row-make.ts`.** It takes the input of a paper's review and shows the person only its warnings, not its `worth`. For a bank line in dollars the rate would be booked with nobody reading it, also where a rule books by itself. Show the worth before the yes, and let nothing in another currency be booked by itself. That is closed in the real sign-in today, so it is a must before it opens.
- **296, `ledger_together_goods`** adds up `l.amount`. Between companies that hold other currencies that is no amount of the books. The same for one currency.
- **296 and 298, numbers.** 0438 to 0445 (296) and 0438 to 0444 (298) stand twice after the merge, without a conflict. Controls name migrations by file.
- **298.** `program_guard_tables()` guards the tables that are there when it runs. If 299 stands behind it, its last migration that makes a table has to call it, or the eight new tables are open to the program's login. `program-door.test.ts` turns red then.
- **300 and 301** hold this batch at 53d3851dea. Git takes the newer 0438 to 0445 without a conflict, which is right. No function loses a line: 300 restates `bank_source_not_matched` and `open_item_post_account_plan`, 301 restates `ledger_entry_planned` and `bank_receipt_void_guard`, each on top of this batch's text. The picture of the database merges without a conflict too, so make it anew and do not trust it.
- **301, `match-steps.ts`** conflicts: keep the sentences on worth for a payout as well. 301 also drops `card_collections`, and with it the trigger `card_home_money`; its function then stays behind without use.
- **The rest of BOOKS-START-1:** take its text of `placed-things.ts` and `wholeQueryIds`, as the record says.

## What the owner must hear
1. Two buttons are live from day one: the first day of the books can be moved or taken off while nothing stands on it, and an account can be switched off before there is a first day.
2. From day one a booking in another currency than the company's own is refused. A company without any entry counts as Canadian dollars. If one is to begin in US dollars, we have to set that for it, because the button is still closed.
3. Tax on papers in another currency waits for the accountant.
4. Everything else of this batch is closed.

## Not checked
- Nothing was run: no suite, no control, no page.
- Whether a person with "all rights" could send one of the five currency acts without a button. I found no page of the release that holds them, but did not try it.
- The pieces themselves, as ordered. In 296, 298, 300 and 301 only what meets this batch.
