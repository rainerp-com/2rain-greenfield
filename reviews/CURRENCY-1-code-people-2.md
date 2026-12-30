Verdict: ACCEPT
00b762e792e778dbced438df13bcbfff8258f870

Second read, the half of what people see and may do: 728e7490ab..e98ce2131b, 8123c20b64..00b762e792, and of the merge 8123c20b64 the pages and words. By git only. **Nothing was run by this reader**: that a test or control is green or red is the record's word. The screens were not looked at in a browser.

## Musts
None.

## 1. My three musts
| Must | Cured | Where, and what proves it |
|---|---|---|
| 1. Ticked papers booked a loss nobody was told of | yes | `settle-rows.ts` asks `reviewUse` before each use, inside the rehearsal, and puts the sentence and its fingerprint into the result. The press works it out again inside the transaction that commits, and compares. `currency-settle`: "Loss CAD 5.00, on 7200", for the USD bill alone; another account for losses in between: nothing is booked. Two controls |
| 2. A USD bill paid from a CAD account stood under "Not sorted" | yes | `together.several` in `engine-sources.ts`: where one act is several entries, a place that comes to 0.00 is no place. The engine knows no kind of account; acts of one entry answer as before. `currency-said`: suppliers 1,392.40, a customer 670.10, the void. A control |
| 3. A journal by hand did not say what it books | yes | "USD 10000.00 at 1.35 of ...: CAD 13500.00." on the page, with and without marks; the rate is in the digest, compared by the ledger under its locks. Past a page: `ledger.currencyNeedsReview`. Tested through the page, with a rate corrected in between. Two controls |

## 2. The ruling on posting rules
Kept as it was written. The step says "Booked as USD 40.00 at 1.35 of ...: CAD 54.00." wherever it says anything before a yes (page, board, ticked rows, approvals, the assistant, bulk changes), and it refuses with the sentences of `currency-words.ts`. On the page of one record the figure is **not bound**; the record says so. See should 1.

## 3. My shoulds
1 (four readers with a USD cost): yes, `currency-marks`, 335.00 in all four. 3 (ticked bills, no USD account): yes, "Pay these one at a time". 4 (closed month): yes, it names the day. 5 (USD left out while open): yes, it names currency and account. 6 (saved money report): yes, under Limits, with the way out. 7 (speed): yes, only the asked papers are read. The record's figures for 10,000 USD papers beside 10,000 in CAD, 5,000 used: one paper 56 ms before, 5 now; a page of fifty 61 and 9; the whole list 84. The test of that size is not kept, so nothing would notice it getting slow again; fine for now.

## 4. A line of the bank in USD
The look does the whole press and undoes it, so the sentence comes from the functions that book. It says the payment's rate and home amount and each paper's gain or loss, before the yes: "USD 1000.00 at 1.3 ...: CAD 1300.00. Loss CAD 50.00, on 7200". Rate typed as 1.29 while the page stands open: refused, read again, 60.00 booked. Money between two own accounts says and binds it too.
**Can what is booked still differ?** Only in the moment of the press: it reads and compares, and then books in a transaction of its own (should 2). And a small difference in USD says no home amount (should 3).

## 5. Rights, assistant, automations
- `currency_worth_read` asks the right to post journals, `posting_rule_worth_read` the right to that very step, both in the right company, with a control each. Who may take a step but not see a figure it adds up reads the rate and no amount. The bank offers only papers that this person may read and pay; it says that others are left out, not how many or how much. I found no sum, count or refusal that tells more.
- **Typing or changing a rate:** not the assistant (AI-COVERAGE, section G) and not an automation. It needs the named right, in no role's "all", and a person's yes.
- **Booking without a person's yes:** a journal in USD, no: refused past its page. Three ways exist, each only where a company chose it: (a) "match by itself" may match an exact USD line and books its payment with rate, gain and loss; a limit set in CAD does not let a USD amount pass, it asks; (b) an automation that takes a step a posting rule stands on; (c) an assistant that a company lets run without asking. All take the typed rate, none at 1. This follows what was decided for home money; (a) is closed by a word of its own.

## 6. A company with one currency; what is closed
- It sees nothing new: the extra question at a journal answers nothing (tested: no field, no sentence), the bank does not rehearse, reports of one entry answer as before. One wrong sentence, should 4.
- **Closed in the real sign-in:** `staff_member_closed_part` names `addPopupActionRevision` with `engineAction` (every button of this part) and with `tickedRows`, and `declareMatching` with `byItself`. `STAFF_PARTS_CLOSED` names the same three. `STAFF_KINDS_AFTER_OWN_REVIEW` names `declareEnginePart` and `declareMatching`: the installer's command refuses them. `staff_part_waits` and `onNoForm` name nothing of this part; nothing in it needs them, because its kinds are on no open list.

## 7. The owner's list against 0416 to 0420
Whole for logins, grants, tables, triggers and the right: every function a login may call is in the table, and every changed one is named. The internal new ones are not named; no login calls them. In plain words:
- **One new right, "type exchange rates".** Nobody has it until a company ticks it, and "all" does not include it. Whoever has it types and corrects the rate of a day for that one company. Entries already booked keep theirs.
- **New functions of the ledger:** set up currencies; say the currency of an account; type a rate; change money into another currency and take that back; work out open amounts at the month's end; book the gain or loss of a use, which only the very use can call. The others only read: set-up, rates, the preview of each of these, what an amount is worth, what a rule will book, the lists.
- **Four new tables,** which no login touches directly. No new login, no wider grant.
- **Two sentences are not whole (should 5):** the set-up also tells which accounts hold something open in another currency; and the lines have five new columns, not four.

## 8. and 9. Rule Zero, tests, controls
- Nothing knows a page, a bank, a country, a document type or one currency. No rate and no tax rule stands in the code. The old exception is `card_home_money`, closed, as ruled.
- Musts, ruling and bank page are pressed through the page or through its own gateway, and each has a control with a reason of its own (14 new ones; two of the rights expect a refusal from the SQL function, which is the right place). No test was made weaker: field names of the bank, a copied line without its worked-out column, and an automation tried in a company with books are changes of the setting, not of what is asked.
- The record is honest about what is not bound, what is red and whose it is.

## Shoulds
1. **Bind the posting rule on the page of one record.** *Example:* the page says CAD 54.00 at 1.35, somebody corrects the rate to 1.25, the press books 50.00 and nobody is told. *Cure:* send the rate and home amount along as the journal does (`worthSeen`) and compare under the lock. *Test:* the one of the journal, on the step. Best before the part is opened.
2. **Compare once more where the bank books.** `match-steps.ts` hands `looks` to the rehearsal only; `book` in `run`, and `moveReview` with `ownMoney.book`, take whatever rate counts then. The gap is the moment between the second reading and the write. *Cure:* give `looks` to the commit too and throw `TickFiguresChanged` where the words differ from the bound ones; the same for the `worth` that `ownMoney.book` and "Move money" read again.
3. **A small difference in USD on a matched line** says "The difference of 0.50 is booked on ...", with no rate and no home amount; a missing rate is told only after the yes. Say it as elsewhere, also where only entries are matched.
4. **"This journal is in CAD, and is posted only after its rate ... were read"** is what a company with one currency would get for a journal with marks that is posted past its page: `ledger_apply_document_post` raises `currencyNeedsReview` for every digest. Raise it only where `currency_rate_said` holds something, else `previewChanged` as before.
5. **Owner's list:** at `currency_setup_read` add "and which accounts, loans too, hold something open in another currency, without the amounts"; who may only type rates reads it too. "Four columns more" is five for the lines, four for the balances.
6. **The assistant's card for using a payment on a paper** does not ask `reviewUse` (it is asked by the page, ticked rows and the bank). I could not see that the assistant is told how to fill in such a use, so it may never come to it. If it does, the yes is to a loss nobody named. *Cure:* put the sentence on the card, or send the person to the page, as it does for stock differences. My first read missed this.

## For the joiner
- **Numbers:** 0416 to 0420 here and the bank's 0412 to 0415 are taken in packet/BATCH-291 (up to 0419).
- **BATCH-291, `ledger_source_lines`:** its 0417 makes it anew with `marks`; 0418 here with `home_debit`, `home_credit`, `home_net`, `home_currency`, `booked_with`, and `currency.exchangeVoid` as something that takes back. No conflict is shown and the later one wins. State it once with all six, that reason and one grant. Its ready money report keeps the home columns, and any source with a bundle of several entries keeps `together.several`.
- **Whoever posts a journal by hand from code** gets the digest from `ledger_manual_review` first, or is refused in another currency.
- **Whoever puts a payment on a paper** asks `reviewUse` before the yes and binds the words: PAY-ONLINE-1, CARD-1 and every later press.
- **`currency_source_papers`** has a sixth argument, the records asked for; null reads all.
- **TOGETHER-1:** `ledger_together_goods` adds `amount` without a currency. Read the home amount and refuse companies with different home currencies.
- **Written twice:** `open_item_post_account_plan` (TAX-BOXES-1), `ledger_entry_planned` and `bank_receipt_void_guard` (PAY-ONLINE-1), `bank_match_undo` (CARD-1: keep the line that names what is taken back). Join by hand, then both sides' controls.
- **TAX-BOXES-1:** a box adds one currency; never `home_amount` by itself.
- **All:** a new SQL reader of the books goes into `books-readers.test.ts`; a new reason of an entry goes on `currency_may_enter` or is refused in another currency. Several ticks are `ask:<question>@<one>`.
- At the join: pack the parts of the tests in `ci.yml` (several architecture tests are red until then), and give the new unit files a time.
- Red with the bank's lane and not from here: `source-rights-everywhere`. Its cure has to be in before the batch.
