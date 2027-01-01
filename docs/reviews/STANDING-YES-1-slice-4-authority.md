# STANDING-YES-1, slice 4: who may book and pay

**REVISE** (three musts, each a small cure). Read: 3a6eeb1485 against 9a113c9af5. By reading only; nothing was run.

No program, page server or login books or pays without one live use of a signed yes, above its numbers, for another company, act or document. What fails is what people are told, and what ends a yes to pay. All three musts are about paying; issuing, turning back and cost have none.

## Musts

**1. The company's own warning about a payment is never shown to the person who confirms it.**
`packages/postgres-provider/src/pay-whole-step.ts:286-323`

The warning goes only into `warnings`, and the review's `summary` only into `agreed`. The page draws `parts` alone (`step-engines.ts:3020`, `workflow-acts.ts:514`, `apps/web/src/step-button.ts:784`). The note at `step-engines.ts:424` says a warning stands in the parts as well. Here it does not.

Case:
1. Tern Works has on the Issue of its supplier payment: "warn when the supplier's bank account was changed in the last 14 days".
2. Somebody changes the account of supplier Marsh Lane.
3. A program asks to pay a bill of 80.00. It stops, rightly: "There is a warning that somebody has to read first."
4. A person opens the wish. Day, account, amount and posting stand there, and no warning. They say yes, and 80.00 is booked as paid.

The same happens to anybody at the new button "Book its payment". That button is not behind the two words, so this is live from the day it lands. The ordinary payment of ticked rows does show the warning.

*Certain:* traced from the condition to the page.

*Cure:* put `read.warned` first among the sentences of the review, as `write-off-step.ts:572` does. Add a test at the button and one at the waiting wish.

**2. A yes to pay does not end when the company's rule on that payment changes.**
`db/migrations/0501_standing_yes_books.sql:110-112` (`standing_act_parts`); `standing_act_never` (0498:363, as changed by 0501)

An approval, its amounts, and a condition such as the one above stand on the move by which the payment is issued. For paying, the contract holds the ids of the payment's operations, its open-item row and its posting. That move is not in it: `standing_act_of` gives no move for paying, and stages are left out as "only shows". For a bill's own Issue the move is in the contract, and an approval on it refuses the signature.

Case:
1. Payments of 1,000.00 and more need a second person's approval.
2. An owner signs "book its payment, up to 5,000.00 each, 10,000.00 a day". Nothing on the form mentions the approval. A bill of 4,000.00 waits, as it should.
3. Later the approval is taken off in the design, or raised to 5,000.00.
4. The contract is the same, so the yes stays. The next bill of 4,000.00 is paid and nobody reads it.

*Certain* in the text of the functions.

*Cure:* for paying, add the payment's issue move, and its create and issue operations, to `standing_act_parts`. Ask of that move in `standing_act_never` what is asked of a bill's. Add a judge test: approval added, raised, removed, and a condition removed.

**3. What starts when the bill becomes paid is neither told nor part of what was signed.**
`db/migrations/0501_standing_yes_books.sql:85` and `:110-112`

Paying moves the bill to its settled stage, and that move starts workflows (`open-item-capability-executor.ts:1712, 5621`; the designer offers it, `engine-transition-moves.ts:176-180`). Named are only the payment, its use and their first stage.

Case:
1. A workflow starts when a "Supplier bill" becomes Paid and writes to the supplier.
2. The owner opens the form for paying. "What that opens" does not name it.
3. They sign, the program books 80.00 as paid, and the supplier is written to.
4. If the workflow is added after the signature, the yes does not end.

The owner's page promises both. It is the gap of slice 3 (the draft of a bill) once more, at a stage instead of a type.

*Certain.*

*Cure:* for paying, add the bill's settled stage as "into", and its open and partly settled stages as "out". Add a judge test with such a workflow and with an outside view.

## Shoulds

1. **A company's refusal loses its words.** `pay-whole-step.ts:59-72`. An approval that is needed is not caught and comes out as a fault; `write-off-step.ts:97` names it. A condition that refuses reads "The books refused it, and gave this reason: waits", and the company's sentence is dropped.
2. **One control proves less than it says.** `sy1-a-payment-is-for-this-document`. With the line taken out the other bill is still refused, by the next check ("Its amount changed while it was done"). It goes red for the wording. The test should use the line key of the named bill with another bill as target; only this line stops that.
3. **The signature page does not say what else this program may do.** 0498:699 lists the limits of the other yeses without program or act. Who signs paying is not told there that the same program already drafts and issues bills, so it picks whom it pays. Only the packet says so.
4. **"No bank is told" is half of it.** Where a company makes payment files from a saved list of payments, this payment stands in that list like any other. Say so on the page.
5. **`alonePays` is never closed in a test.** Only `aloneBooks` is.
6. **The payment's own history names the program once.** The words of the yes hang on its first document, the making. Its Issue and its use say only "automatic". No test reads the history of a payment.
7. **Another company is called another day.** 0501:150-153 raises "It is dated on another day" also for an entry of another company.
8. **No test pays** with a warning, an approval on the payment, or another currency.

Note: which account stands behind a role is kept in the books and not in the design. Changing that ends no yes, and the page does not say so.

## Checked and found right

- **Without a live use nothing is confirmed.** A grant for a robot needs its lease, robot, holder, live yes and a listed operation. At the commit it must name the very use this transaction took. Without such a use the old refusal of robots holds.
- **New functions.** Two `SECURITY DEFINER` functions, callable only by the login that writes confirmations. The helpers belong to the database owner alone. No login writes the three new columns directly. No other grant is wider.
- **Paying.** The database works out the three keys itself, each operation once. The payment must be of a signed day and currency, and used whole on the named bill. Two wishes for one bill pay it once.
- **Entries.** All entries of the transaction are counted, of this company and a signed day only. Turning back and posting are told apart by what was confirmed. Posting a journal is never signable.
- **Endings.** Yes, seat, right of today, word, program text, stop and last day are asked again when the wish is taken. A changed program needs a new yes.
- **Company rules.** An approval on a bill's Issue makes it unsignable. One on a payment's Issue stops the program while it stands. Roles narrowed per operation hold for the owner who signed, so a program is no way round them. There is no block "who entered it may not pay it"; roles and approvals are what a company has.
- **The signature page** says what is counted (with tax, or the debit side), currency, days, that the program names day and account, that undo does not take it back, and that nobody reads one first.
- **Amounts** are told only to who reads that field for every record. For waiting cost no field says it, so only the owner's list does.
- **General blocks.** No type, page or trade is named; only acts and roles of engines. The four button names stand a second time in the database, and a test compares them.
- **The other three controls** go red for the thing they claim.

## What reading cannot settle

- What a person sees on the page when the approval of should 1 comes out as a fault.
- That the three musts behave as traced; no test touches them.
- Two at once beyond the tested pair, and a crash between payment and count.
