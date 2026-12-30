Verdict: REVISE
00b762e792e778dbced438df13bcbfff8258f870

Second read, the half of the books: 728e7490ab..e98ce2131b (the cures), the merge 8123c20b64 beside both its parents, and what came after it. By git only, nothing was run. The figures were worked out by hand and with a small script of my own.

**What holds.** The must of the first read is cured and all five shoulds are built. The merge loses no line of either side. Every entry balances in its own currency and at home, a match with the bank in USD ends to the cent, and its undo gives the same cents back. Nothing of an old entry changes. One must is left. It is in what the merge added, and it is small.

## Must

**1. The press that matches a bank line books at a rate the yes did not cover, when a rate is typed during that press.**
- *Place:* `match-steps.ts` (`match`, `run` and `book`). The same in `match-own-money.ts` (`book`) and `money-move-step.ts` (`run`), which both go through `own-money-journal.ts` (`write`).
- *Why:* the press reads everything once more, compares it with the yes, and only then opens the transaction that books. In that transaction the rate is read anew and compared with nothing: `book` collects the words only when it looks (`looks`), and `write` takes whatever digest the ledger names at that moment. For papers the reading is itself a whole press that is undone, so it holds the row of the company for as long as it takes. Somebody who types a rate meanwhile waits for that row and gets it at the very moment the look lets go, before the press takes it again. So it is no matter of a lucky millisecond: a rate typed during the look always lands in between. Typing a rate does not change the revision of the company, so nothing else stops it.
- *Harm:* an invoice of USD 1,000.00 at 1.3527 stands at CAD 1,352.70. The line is read at 1.3655: "CAD 1365.50. Gain CAD 12.80". A colleague corrects that day to 1.3391 while the yes is pressed. Booked are 1,339.10 and a loss of 13.60, and the page says "The line is matched". The design says the opposite (section on rates: "Another rate since: ... Look again. Nothing is booked"), and so does the record of this round ("The yes is bound to both"). Ticked papers do it right: `tick-run.ts` compares inside the transaction and commits only the same.
- *Cure:* compare behind the locks, before the end of the same transaction. `book` collects the words in the press too, and throws `TickFiguresChanged` when they are not those of `abroad`. `write` is handed the worth that was agreed and compares it with the `worth` that `ledger_manual_review` now returns beside the digest. That cures both ways of own money in one place, and the digest binds the rest.
- *Test:* read the step, type another rate, then call the `run` of that reading: refused as changed, no entry. Once for a paper, once for own money from a line, once for `moveMoney`. Control: take the comparison out, and each is red because an entry was booked. The test there is today types the rate before the press, so it passes with the gap open.

## Shoulds
1. **The difference of a USD line says no rate.** "The difference of 15.00 is booked on ..." names neither its currency nor what it is at home (20.48 at 1.3655), and the yes does not hold it. This also goes for a line that is matched with entries alone, where nothing is looked at first. It is small, because the company sets the most, but it is the only figure of that page that is booked unsaid. Say it with `currency_worth_read`, or let the look return it, and bind it with the cure above.
2. **Tests of a USD line that are missing.** The ledger's own difference and its undo are tested (`currency-bank`), and one press with one invoice. Not walked: the undo of a match that made a payment with a gain or loss; several papers; a payment with a fee; a supplier's bill; own money in USD from a line. I walked them by hand (below) and found nothing wrong. The first and the third are the ones worth having, because there two plans meet: the mirrors of the bank and the entries that turn a use back.
3. **A company that never uses a second currency gets a wrong sentence.** `ledger_apply_document_post` raises `ledger.currencyNeedsReview` whenever a digest is due and none was sent. A journal with marks in home money has a digest too. Sent without one, past its page, it was "something changed" and is now "This journal is in CAD, and is posted only after its rate ... were read". Raise it only where `currency_rate_said` is not empty.
4. **The look is made for home money too.** In a company with one USD account every line on its CAD bank that pays a paper is pressed, undone and pressed again, and finds nothing to say. Ask for the currency of the line's own account.
5. **A posting rule on the page of one record** takes a rate corrected between page and press. The record says so openly and the ruling asked only for the words, so I leave it. A record of USD 10,000.00 read as 13,500.00 at 1.35 can still be booked as 15,300.00.

## 1. The must and the shoulds of the first read
| Point | State |
|---|---|
| Must: goods and bill in one press | cured: `slips = 0` stands in `ledger_plan_entries`. 10 pieces at 12.00: one entry of 120.00 before and after the set-up, in USD one entry worth 162.00 at 1.35. Goods out with their invoice: one entry. All pressed through the list; the control is red with `oneEntryPerTransaction` |
| 1, paid ahead on "other current asset" | admitted, only for a paper the plan names and only two lines. USD 2,000.00 at 1.3527 = 2,705.40, put aside at 1.3655 = 2,731.00: gain 25.60 |
| 2, a second look | 1,392.40 against 1,350.00 passes; 13,924.00 is asked about first. What it is compared with is in the digest |
| 3, a linked credit at commit | `currency_credit_most`: 111.11 of 777.77 after 333.33 was paid may be 150.30 and two cents. The two cents are for the shares of several uses in one press. A total that is 5.00 too high is refused |
| 4, the upgrade | runs through the last migration there is, and compares every entry, fingerprint and figure |
| 5, the missing ways | all walked, with my figures; the steps with goods are in `currency-goods-press` |

## 2. The merge
**`ledger_entry_planned`** (0417) holds both: the bank's difference in the branch of the mirrors and at the head of the last one, its customer's payment said once with the same meaning, and the two branches of this packet, the first before all others. **`bank_match_make`** and **`bank_match_lookup`** (now the bank's 0415 around its older text) are written by the bank alone and stand unchanged. Also written by both, and each the bank's last text with the lines of this packet added: `bank_match_undo`, `bank_apply_deposit_void`, `bank_undone_pairs`, `bank_receipt_void_guard` with its trigger, `bank_source_not_matched`. `ledger_mirrors_complete`, `bank_match_parts` and `bank_match_hold` are the bank's own. The five migrations differ from those before the merge only in numbers and in these lines.

| A line in USD | Worked out |
|---|---|
| One invoice, 1,000.00 at 1.3527, paid at 1.3655 | came 1,365.50, let go 1,352.70, gain 12.80; a supplier's bill the same way round: loss 12.80 |
| A part, 333.33 on it | came 455.16, let go 450.90, gain 4.26; left 666.67 = 901.80 |
| One customer, two invoices: 333.33 at 1.3527 (450.90) and 217.49 at 1.3812 (300.40) | one payment of 550.82 = 752.14, shared 455.16 and 296.98: gain 4.26, loss 3.42; the payment ends at 0.00 |
| Two customers and a fee: 600.00 at 1.3527 (811.62), 400.00 at 1.3812 (552.48), the line is 985.00 | payments 819.30 and 546.20: gain 7.68, loss 6.28; the difference of 15.00 is 20.48; the bank account has 1,345.02, which is 985.00 at 1.3655 |
| Its undo | the difference back at 20.48 whatever the rate is by then, each use back at its own cents, each payment void at the cents it was booked with; everything 0.00, all of the day of the press |
| Own money, both accounts in USD, 2,500.00 | 3,413.75 on both sides, no gain; the undo takes the same |
| Own money between CAD and USD | not offered from a line. It is booked by its own act, and each half is matched with its own line; while one half is matched the pair cannot be taken back |

**The plans.** One payment with its use: made by `ledger_plan_entries`. Undo of one payment without a difference: the bank makes no plan, `open_item_settle` makes one when it turns the use back, and the void after it is let through by `currency_papers`. Undo of several, or with a difference: the bank's mirrors are the plan, the difference of the use has its own branch, and the check at commit counts the mirrors only. Both ways hold.

## 3. Balance, rate, two at once, a stop
- No entry stands with home amounts that do not balance; what checks this did not change. The worth said before a yes and the worth in the entry come from the same function.
- Two presses on one line, one paper or one payment: the second waits for the party, the paper or the account and is then refused as changed.
- A stop in the middle leaves nothing: payment, use, difference and match are one transaction, and the look is always undone. A paper number taken by a look goes back with it.
- What the AI could match by itself asks nobody about a gain or loss. Nothing starts it, and it stays closed. Before it is opened that needs a decision of its own.

## 4. The upgrade
The migrations 0414 to 0420 update no entry and no line. The bank's two add one table, functions, three triggers and one index on the bank's lines. What the first read said of time and of the lock still holds.

## 5. The live functions that changed since the first read
- `ledger_manual_review` answers for a journal without marks too, to whoever may post it: revision, currency and day, no lines. Each Post of such a journal reads it once more. The digest of a journal in home money is the same as before, byte for byte.
- `ledger_apply_document_post`: a journal in another currency needs its digest at every door. For home money only should 3.
- `ledger_plan_entries`, `ledger_entry_planned`, `currency_entry_checked`, `currency_planned`: nothing new for a company without a second currency.
- New to call: `currency_worth_read` (the right to post a journal in that company) and `posting_rule_worth_read` (the right to take that step), both reading only. `currency_source_papers` has one more argument. All agree with the snapshot and the record's list for the owner. No new login, table or grant to a table since the first read.

## 6. Tests and controls
The 14 new controls each take away the line their claim names and are red with the words they give. The one that says the yes to a matched line is bound (`currency-matched-line-binds-its-rate`) proves the time between page and press, not the press itself: that is the must.

## 7. For the joiner
- **`ledger_source_lines`:** main's 0417 gives it `marks`; the text of 0418 here drops the function and makes it again without. Nothing reports it. State it once: main's columns up to `marks`, its `shown` with the read of the kinds, then the five columns at home; the reason `currency.exchangeVoid`; and the grant again.
- **`staff_member_closed_part`:** not of this packet, but in this tree. The bank's 0414 and 0415 state it whole and drop the 14 lines that main's 0415 added for formulas. Those would be open without a word.
- **Numbers:** main stands at 0419. The bank's migrations go first and these five after them, in this order. Comments, controls and the lists of tests name the numbers.
- **BOOKS-IN-1B changes texts by phrases and has to come after this one.** Three phrases do not fit any more, and it then stops by itself: in `ledger_write_entry` the line `reverses uuid; planned boolean; BEGIN` (more is declared there now) and the block that ends with `subledger.supplier'))) THEN` (one more condition stands between); in `bank_open_lines` the line with `r.period_end` (the bank's new text). The other way round nothing would stop: the whole texts here would take back its changes in `ledger_write_entry`, `ledger_report_page`, `ledger_result_entries`, `ledger_file_lines` and `bank_source_not_matched`.
- **Whole in several migrations of this branch, the last one counts:** `ledger_write_entry`, `currency_entry_checked`, `currency_ordered`, `currency_entry_planned`, `currency_setup_read`; `ledger_entry_planned` (0414 and 0417), `bank_match_parts` (0413, 0414, 0415), `bank_match_undo` (0413 and 0416), `bank_undone_pairs` and `bank_receipt_void_guard` (0413 and 0417), `bank_source_not_matched` (0413 and 0419).
- The schema snapshot, `package.json`, the parts of the tests in `ci.yml` and the pinned release files clash with main and are made anew.
