Verdict: REVISE
fb55395e5fc12e7ba9f83f0fc0a9f77805097371

Read by git only: the design, its brief, BOOKS-CHECK-0, BANK-MATCH-1 at 5765668ae0 and at 99ccc7f5cd, the kernel note, and the functions at 8533dff330. Nothing was run in the program; the figures were worked out again by hand and with a small script.

**What holds.** Rule Zero. One entry in one currency, balanced in it and at home. Sharing by a running sum: both sides reach H, no cent stays. All figures of section 10 are right (30.00; 15.00 + 15.00; 3.00; 42.40; 460.00/455.16/447.08 paid, 450.90/450.89/450.91 let go, 9.54 together, 0.00 left; month's end 20.00 then 10.00; part paid 16.00 + 6.00 = 22.00). No posted entry is changed: an empty `converted` reads as home, the fingerprint keeps its formula, and the added column only makes PostgreSQL write the table anew. The count of readers is right: I find 97 functions (the design 98), and the same seven that add without naming a currency; each adds one entry or one movement.

## Musts

**1. The month's end is wrong for loans and for the account in between.**
- *Loans.* Section 7 turns back "open papers and loans". A loan has no paper, so no use ever takes its difference, which is the design's own reason for leaving the bank alone. USD 1,000.00 borrowed at 1.35, repaid by journal at 1.38: the loan stands at USD 0.00 and CAD 30.00. 30 June books the loss of 30.00, 1 July turns it back, and so every month for ever. Between two month's ends the loss is missing and a loan without dollars shows 30.00.
- *The account in between.* Section 7 does not name `currency_clearing`. After a USD bill is paid with 1,392.40 it holds USD -1,000.00 (CAD -1,392.40) and CAD 1,392.40. Worked out at 1.37 it gives a gain of 22.40 that nobody made, another one each month, and it no longer stands at zero.
- *Cure:* the word on each kind of account has three values: **worked out and turned back** (only receivable, payable and the credits on them, which papers control); **worked out and stays** (money, undeposited money, loans, the "other current" kinds); **never** (all others, `currency_clearing` by name). Add both cases to the figures and tests.

**2. The month's end cannot be posted as designed, and two presses at once count twice.**
- One press writes one entry for each currency and its turning back: two entries for USD, four with EUR. The writer refuses a second entry in a transaction unless its plan proves it (`ledger.oneEntryPerTransaction`). The design adds two classes, consequence and pair; neither fits, and BANK-MATCH-1 now lists its classes "and no other".
- "No second press counts twice" holds only one after the other. Two people who press together both read the balance before either has booked, and both book 20.00.
- *Cure:* a third plan class, the month's end, proven from a stored row of its own (company, day, currency), and added to that list. The act takes the company's books row first, as every plan does, and reads the balances only after that. Test: two connections at once.

**3. Three rows of the reader table are not right.**
- *A company with entries in several currencies.* It has no home currency, but its `home_amount` is still filled with the amount (`coalesce(converted, amount)`). The rule "not asked for a currency, a reader adds `home_amount`" would add its CAD and USD, the one thing that must never happen. *Cure:* say in the rule that without a home currency every reader answers by currency as today, and put such a company into the test of all readers.
- *The tax report* does not "only ever meet home entries". Section 9 refuses a tax code that is not 0, so a USD invoice with a 0 % code, or with none, posts, and `tax_report_page` lists it under sales ("sold", "bare"). *Cure:* it stays apart by currency there and the page says so; what it is worth at home for the return is one more question for the accountant.
- *Money in and out* (`ledger_cash_flow_page`) reads one entry at a time and leaves out a move between own accounts because its two lines cancel. A pair is two entries: buying dollars would show 1,392.40 in and 1,392.40 out, and a USD bill paid from the CAD account would show money to "account in between", not to suppliers. The month's end on a bank account would show as money received. *Cure:* the page reads a pair as one entry, and what the rate did to money held is a line of its own (IAS 7.28), neither in nor out.

**4. Slice 1 does not land whole.** It refuses a second currency "where the part was not set up", but the set-up comes with slice 2. The dozen test files that hold USD in the books cannot "set the part up first", and until slice 2 nobody can book USD at all, although it works today. *Cure:* slices 1 and 2 land in one batch, and the design says so. The refusal cannot simply move to slice 2: a USD entry posted in between would stand with an empty `converted`, which means "home".

**5. THE ONE PLACE: nearly the same now; two points are open.** BANK-MATCH-1 wrote its section anew at 99ccc7f5cd, after this design. Both now say the same about the place, the table (this lane makes it), its three columns, the last use that takes the rest, a row only where a paper carries a rate, and one consequence for each act, reason and paying paper. Still open:
- *The day of an undo.* This design: the day of the first entry, or the first open day. BANK-MATCH-1: always the day of the press, for payment and consequence alike. *Cure:* take the day of the press. All undos of one plan have one day (0273), and it meets no closed month. Add: never before the day of the entry it takes back, for a payment dated ahead.
- *Where "taken back" stands.* The table is only added to and `consequence_entry` holds the first entry; neither design says where the undo and its entry are written. Without that, "left at home" and the check at commit cannot be worked out from the table, and an undo has nothing that names it back. *Cure:* the undo is a second row that names the first, with the opposite cents and its own entry; "one row per application" becomes "one, and one more when it is taken back". Write it in both designs.

**6. The owner's list is not complete.** Missing or not said:
- who writes the pair and who takes it back (today `moveMoney` posts one journal through `ledger_apply_document_post`, taken back through `ledger_apply_turn_back`; `ledger_mirror_planned` knows two kinds of mirror only);
- the changed `open_item_post` (a credit at its paper's rate) and the changed planning functions (`ledger_plan_entries`, `ledger_plan_mirrors` or new ones), with their logins;
- that `open_item_settle` also takes back;
- the readers that change, by name, and the new tables with "no login reads or writes them".

## Shoulds
- **The yes covers the figure.** The review says "CAD 1,350.00". If somebody corrects the rate before the press, the writer books another amount. Send the ID of the rate that was shown, only to compare (as `expectedRoleId` does today), and refuse with "Something changed since you looked".
- **The fingerprint of an entry in home money only** holds nothing but zeros: a loss of 30.00 and one of 3,000.00 look alike. Keep the formula and put the home amount into the provenance, which the fingerprint already covers.
- **Two undos are no mirrors for the writer.** `bank_apply_deposit_void` and `bank_reverse_post` hand in the opposite lines without naming the entry, so they would take the rate of the day. A USD fee booked at 6.75 and undone after a corrected rate would leave cents in the costs. They name their entry, or the writer refuses them in another currency.
- **The day of a use is never before the books start.** Two opening papers are dated the day before it; a difference between them would meet `ledger.beforeBooksStart`, and the use could never be made.
- **Balances of existing companies:** say how the two home sums are filled. "No update runs" is true for entries and lines; the balances need one statement, or empty means the same as for lines.
- **The writer has two more walls that must open, for these reasons only:** `amount > 0` on every line, and "a control account is touched only by issue and void". Name both among the changes.
- **Income when paid (0404)** leaves out lines whose amount is 0, or it lists rows of USD 0.00.
- **Slice 3 in that batch too.** Without it, whoever books one USD invoice cannot close the month. If it comes later, the part is not offered before it is in.

## What can wait
The second yes above 10 %, the 0 to 31 days (5 is enough), two separate accounts for the month's end, the choice "USD only" on statements, EUR. Slice 4 cannot wait long: without it a company with only a CAD account cannot pay a USD bill.

## Answers to its questions
1. **Yes**, refuse, in the same batch as the set-up (must 4).
2. **Yes.** The running sum always ends at H and needs no account.
3. **Yes**, and the same reason holds for everything without a paper (must 1).
4. **Yes.** Income goes back at what it was booked; a gain or loss comes when the credit is used or paid out. A difference of one cent between such a credit and what the paper still carries is booked, not refused.
