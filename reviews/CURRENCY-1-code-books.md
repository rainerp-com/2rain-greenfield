Verdict: REVISE
728e7490abf9881dcb4664f8f19df96a78e66d3d

Read by git only, nothing was run in the program: migrations 0414 to 0418 whole, the program around `#settle`, every rewritten function beside its last text at the base, on main (412a72fd) and in batch 291, the schema snapshot, the eight test files and the 34 controls. The figures were worked out by hand and with a small script of my own (100,000 drawn series with parts taken back: every paper and its account ended at 0.00).

**What holds.** The arithmetic. Every paper of question 2 ends at zero in its own currency and at home, no cent stays, none is booked twice. Posted entries never change. The one place is really the one place. A company that never sets up a second currency posts and sees the same as before. One must is left, and it is small.

## Must

**1. Once a second currency is set up, a press that takes in goods and issues the supplier's bill is refused, also in home money.**
- *Place:* `platform.ledger_plan_entries` (0418): `OR (invoices > 0 AND EXISTS (... currency_setups ...))`, together with `ledger_entry_planned` (0415).
- *Why:* a list of steps with one slip and one paper asks for a plan (`listEntries` in `entry-plan.ts`, slips 1 and series 1). In a company that does not keep its stock in the books, the slip writes no entry. So far that gave one entry, no plan, and the paper posted as a single entry. Now the set-up alone makes a plan. Under a plan a supplier's bill is admitted only with a row in `bill_clearing_claims`, and that row is written only where stock is in the books (`bill_issue_exact_review` answers `notStockRoute`). The writer refuses with `ledger.oneEntryPerTransaction`.
- *Harm:* books in CAD, stock not in the books. Ten pieces at CAD 12.00 arrive and are billed in one press: until today 120.00 cost against 120.00 owed. The owner sets up USD for one other supplier, and from then on this CAD press is refused every time, goods and bill, with words about "one entry" that no one can act on. The same happens to a press that takes goods out and issues an invoice whose line bills a quantity of an order line (0262: such a line is in no class of the plan).
- *Cure:* ask for this plan only where one paper is issued and used in the same press, which is the ticked rows; they always hand over 0 slips: `OR (invoices > 0 AND slips = 0 AND EXISTS (...))`. A list with a slip then does what it did before. A foreign paper with its own use, or with its pair of entries, makes its own plan in `open_item_post` and `open_item_settle` already.
- *Test:* a company with USD set up and its stock not in the books. The press "goods arrive, bill issued", once in CAD and once in USD, and "goods out, invoice by quantity" in CAD: one entry each. Then one ticked USD bill in the same company: payment and difference, two entries. Control: take `slips = 0` out again, and the first is red with `oneEntryPerTransaction`.

## Shoulds
1. **USD paid to a supplier before the bill, standing on an "other current asset" account, is refused with the wrong words.** The account may hold USD (`currency_line_allowed`), but `open_item_post` makes a plan for a paper used in the same press, and `ledger_entry_planned` admits for it only money and the account in between beside what is owed. USD 2,000.00 paid ahead and held on such an account: `oneEntryPerTransaction`. Admit that kind too, or refuse by name, as the account for money paid ahead does.
2. **What the bank shows has no second look.** A typed rate more than 10 % off asks for a second yes; the amount for a USD payment from a CAD account does not. 13,924.00 for 1,392.40 on a bill of USD 1,000.00 at 1.35 books a loss of 12,574.00. It stands in the review, as the rate does. Compare it with the rate of the day, where there is one.
3. **The check at commit does not work out a linked credit's home total again.** For `credited` with a link it checks the paper, its rate and the shares of the lines, not the total itself; only a credit without a link is tied to the use. Only the writer can write such an entry, so nothing is wrong today. Check at least that the total is not more than what the paper carried plus the rest at its rate.
4. **The upgrade of a filled database is tested through 0414 only.** 0415 to 0418 change the same tables again. Let that test run to the last one.
5. **Tests that are missing**, see 7.

## 1. The design read, the part of the books
| Point | Kept |
|---|---|
| Must 1, loans and the account in between | yes: a word on each kind of account, three values; the account in between `never`, loans `stays`; both tested |
| Must 2, month's end: plan class, two at once | yes: `currency_month_ends` stored first, books row held before the balances are read, digest compared; tested with two presses |
| Must 3, readers | the functions: yes, without a home currency everything stays by currency. How money in and out looks belongs to the other half |
| Must 4, lands whole | yes, refusal and set-up in one packet |
| Must 5, day of an undo, where it stands | yes: day of the press, never before the entry it takes back; one row with `undo_entry`, filled once |
| Must 6, the owner's list | yes, it agrees with the snapshot (see 5) |
| Yes covers the figure | yes for papers, exchange and month's end. A journal by hand: the other half's must 3 |
| Home amounts in the provenance | half: money that changes its currency has them; a use and a month's end carry the ID of their row. The rows can be filled once and never changed, so that is enough |
| Undos name their entry | yes, `takesBackEntry`, account, side and amount compared line by line |
| Day of a use never before the books start | yes |
| The two home sums of old balances | yes, one statement |
| The two walls of the writer | opened for the two reasons only |
| A credit at its paper's cents | yes, as ruled |

## 2. The figures (invoice USD 1,000.00 at 1.3527 = CAD 1,352.70)
| Case | Result |
|---|---|
| Three parts: 333.33 at 1.3655, 333.33 at 1.3812, 333.34 at 1.3391 | came 455.16, 460.40, 446.38; let go 450.90, 450.89, 450.91; gain 4.26, gain 9.51, loss 4.53; together 9.24; left 0.00 and 0.00 |
| Middle part taken back and used again | back 9.51; left USD 333.33 and CAD 450.89; again 9.51; 0.00 |
| First part taken back, used as 200.00 and 133.33 | came 273.10 and 182.06, let go 270.54 and 180.36; gains 2.56 and 1.70 = 4.26; 0.00 |
| Credit and write-off: invoice USD 777.77 = 1,052.09, paid 333.33, credit 111.11, rest written off | 450.90 let go, credit 150.30, write-off 450.89; no gain on either; 0.00 |
| USD 777.77 owed, paid from the CAD account, the bank shows 1,069.43 | 1,052.09 let go, loss 17.34; account in between 0.00 in both |
| Overpaid: 500.00 at 1.3655 (682.75) on 433.21 (586.00); the rest next month on 80.00 at 1.3391 (107.13) | 591.55 let go, gain 5.55; rest USD 66.79 = 91.20; used against 89.44, gain 1.76; the payment ends at 0.00; the paper keeps USD 13.21 = 17.69 |
| CAD and USD ticked in one press | the CAD paper has one entry, the USD paper two; no row for the CAD use |
| Month's end at 1.3812 after the first part, then the rest at 1.3391 | 901.80 becomes 920.80: gain 19.00, turned back the next day; the rest brings 892.74, loss 9.06; 0.00 |
| Closed month: paid whole at 1.3655, used only afterwards | the closed month has the gain of 12.80 by its month's end; the first open day has -12.80 and +12.80; 0.00 and told once |

One thing to know, no fault: a use dated into a month that is worked out but not closed shows its 12.80 there twice until the month's end is pressed again. Closing asks for that press, so no closed month has it.

## 3. A company without a second currency
**Posted and seen: the same.** Plan and digest of its papers are the old text, byte for byte. `open_item_settle` and the check at commit leave at once where nobody in the place has a set-up, `open_item_post` goes the old way.
**What differs, all of it:**
- an entry in another currency than the books is refused until it is set up (the design's own cost, ruling 1). A company without an entry starts at CAD; one that keeps its books in USD presses one button first;
- `ledger_entry_planned` also admits several customers' payments in one press, for everybody. That was refused, and is right;
- `intercompany_bill_facts` compares the currency of the books, so an old open dollar entry no longer stops a bill;
- a document that posts by a rule takes the books row a little earlier; `ledger_entry_balanced` runs with its owner's rights; one more read of the account for each line; the guard of closing runs one short question. None of this can be felt.

**Against main and batch 291.** Every rewritten function starts from the last text there is, with **one exception: `ledger_source_lines`** (batch 291 adds the column `marks` in its 0417). The text of 0416 here drops the function and makes it again without `marks`; nothing reports it. Main itself has nothing that is taken back.

## 4. Balance, rates, two at once, no yes
- Home amounts always balance: both sides share one total, and the check at commit adds them up again.
- A rate is only added, never changed or deleted (trigger since 0142). A corrected one is a new version; what is posted names its own.
- Two at once: a poster holds the books row `FOR SHARE` before it compares the digest, typing a rate takes it `FOR UPDATE`. So no rate slips in between the yes and the entry. Two uses of one bill wait for its row and share 1,352.70 between them; tested.
- No rate for the day: refused with the currency and the day; never 1, never turned round.
- A gain or loss needs the used-up yes of that very use, in the same transaction and by the same person. Nothing books one on its own and no timer calls the month's end. That ticked rows do not tell it before the yes is the other half's must 1, and I agree with it.

## 5. Rights
The snapshot against both merged parents: 64 new functions, 15 of them callable (12 by `north_star_runtime`, 3 by `north_star_module_runtime`), exactly those of the record. No new login, no table grant, nothing for PUBLIC, no policy. Four new tables, row security on and forced on each. 14 new triggers. Every query I read names tenant, environment and company, or a key that holds them. `search_path` is set everywhere but in `ledger_told_lines`, `ledger_told_entries` and `ledger_told_balances`; those are plain SQL, name every table with its schema and no login may call them.

## 6. The upgrade
All waiting migrations run in one transaction: an interrupted one leaves nothing. No entry or line is updated. But `home_amount` makes PostgreSQL write `ledger_lines` and its indexes anew, 0415 reads the table once more for its new rule, `ledger_balances` is updated whole, and nobody reads or writes the books from there to the end of the last migration. It needs free space of about the size of that table. Nothing of a real size was measured, as the record says; before the first company with many entries it should be.

## 7. Tests and controls
The 34 controls each take away the line their claim names and name the test and the words it fails with; I found none that is red for another reason. The walls are tested past the page too.
**Cases of 2 without a test of the whole way (the arithmetic alone is tested):**
- a part from the middle taken back while the others stand, and used again;
- a credit that names its invoice by a link, used at once and used later (only the write-off is tested);
- the rest of an overpayment used on a paper of another month;
- a refund of a USD credit, issued and used in one press (only its review is tested), and the same paid from a CAD account;
- a list of steps in a company with currencies set up (must 1).

## For the joiner
- **Whole in more than one migration here; the last one counts:** `ledger_write_entry`, `currency_entry_checked` (0414, 0415, 0417); `currency_line_allowed` (0414, and 0415 with five arguments); `currency_setup_read` (0414, 0415); `currency_ordered`, `currency_entry_planned` (0415, 0417). A line that a join adds to the writer goes into 0417, or it is lost.
- **`ledger_source_lines`:** state it once with `marks` of batch 291 and the home columns of 0416, and `books-source-read.ts` with it.
- **`ledger_entry_planned`:** also in the bank's slice 2; the record says how to put it together.
- **Written anew over the bank's text (0413):** `bank_apply_deposit_void`, `bank_match_undo`, `bank_source_not_matched`, `bank_undone_pairs`, `bank_receipt_void_guard` with its trigger. They must stay behind the bank's migrations.
- **`ledger_write_entry` and `open_item_post_account_plan`** were last changed by a statement in 0396 that replaces words, not by a whole text. The texts here hold those lines (money paid ahead to a supplier); a comparison by whole texts does not show it.
- **Numbers:** main has 0408 to 0415 and batch 291 0416 to 0419, with other names. All of this packet's move behind them.
