# STANDING-YES-1, slice 4: the books and paying, a read of the money

Verdict: REVISE (one must, a small one)

Commit read: 3a6eeb1485cc2ca17add9d31623ef69054163f44, as the change from 9a113c9af5b54136caad27ec1d03ba42d78ee283.

Read: `0501_standing_yes_books.sql` whole, the functions of 0498 to 0501 as they stand after every exchange of text, the TypeScript, tests and controls of the slice, the kernel page, the record, and 0506 of `packet/BATCH-306`; by reading only: no test, type check or database was run. Judged as if `aloneBooks` and `alonePays` were open.

## Musts

### 1. A refund in cash passes as a plain bill, under the word for the books and not under the one for paying
- **Where:** `db/migrations/0501_standing_yes_books.sql:122-124`. What may be issued is judged by the row of `openItems` alone: only harmless words, and side `debit`. A refund to a customer is exactly such a row: receivable, side debit, no lines, an amount typed in `amountFieldId` (`packages/customization/src/customer-credit-refund.ts:424`). That it takes the money out of the bank stands in another row, its `openItemPostings`, with cash as the counter role. The judge never reads that row; it only goes into the signed contract.
- **Which refunds:** those whose application has no `targetIssue`. A refund saved before that choice replays as saved (same file, lines 58 to 64 and 123 to 127), and the general change still takes one today: `packages/customization/src/apply/open-item-posting.ts:174`, `(role === CASH && !supplier) || application.targetIssue !== undefined`. With `targetIssue` the issue is named in `openItemApplications` and the judge refuses it. Money back from a supplier and held money always need `targetIssue`, so they are shut.
- **The case:** `aloneBooks` is open, `alonePays` is shut. Mara signs for the program "Counter desk": Issue, on Refunds, up to 100.00 each and 500.00 a day. The program issues a refund of 100.00 for the customer Oakline. The entry is receivable 100.00 debit, cash 100.00 credit: the books say that 100.00 left the bank. Mara had read "What is issued is in the books and owed" (0501:142). That is money paid out, not a paper that is owed. No line told her that it goes by the cash account, because 0501:193 leaves `openItemPostings` out of what the act opens. Five such refunds a day are 500.00 out of cash under a yes for the books, while the record calls paying "the last of all", with a word of its own.
- **The smallest cure:** in the same branch of `standing_act_never`, answer 'it is no plain bill' as well where the `openItemPostings` row of this type has cash, undeposited funds or held money among the roles of its `counterRole` (`defaultRoleId` or `allowedRoleIds`). One line more in `standing-yes-judge.test.ts:835`, where no refund stands today: one without `targetIssue`, refused with these words.

## Shoulds

1. **A tax that the company owes itself is booked and not counted, and the page says otherwise.** A supplier's bill of 1,000.00 with 5% of such a tax books 1,050.00 on the debit side and 50.00 owed for tax (`0455_tax_boxes.sql:656` leaves it out of the total, `:678` books it). The use counts 1,000.00. The kernel page says "its total", so it is kept, but the owner reads "its total, with its tax" (0501:142). Say there: a tax that you owe yourself is booked beside it and not counted.
2. **Two things that a person reads at an issue do not stop a program.** A tax as printed that is not our own figure (`open-item-capability-executor.ts:3451-3455`) and another price than was ordered (`:3765-3777`) stand only in the text of the review, never in `warnings`, and `readByAPerson` looks only there. A supplier's bill of 900.00 for goods ordered at 800.00 is issued with 100.00 on the difference account, and nobody reads that. Inside the limits, so no must. Either these go through `withWarnings`, as the cost of a job does now, or the page says it.
3. **The review is not held against the version that was taken.** `standing-yes.ts:211-215` gets `taken.revision`, but where there is a review `:315-317` uses the version of the review, and `pressedAlone` gets none. A draft that somebody saves between the two goes out as it is then: 80.00 was taken, 95.00 is issued. The right figure is counted and the limit holds; only "as it stood when it was asked" is lost. One comparison in each of the two places, then `Waits`.
4. **Paying a bill in another currency** books a gain or loss on the rate in the money of the books, as for a person; counted is only the payment in its own currency. One sentence on the page ("a difference in the rate is booked beside it").
5. **Control 7 of the kernel page (section 9) is not there and its absence is not said:** the count left out once for an open item and once for a journal, that one inside a savepoint. The four controls of this slice prove the receipt, the two acts of Post, the day, and the document paid. `sy1-what-was-done-was-counted` is of an earlier slice, on a record. Add it, or say in the record why the older one is enough.
6. **No test** has a bill paid in part and then whole by a program, a closed period, or a payment in a second currency. The first is the plainest case of "what is left": 120.00 with 50.00 paid must count 70.00.
7. **Two kinds of payment for one kind of bill:** the page takes the first in the order of the design (`settling-document.ts`, `payWholeOffers`), the day and the engine the smallest operation id (0501:18-29, `pay-whole-step.ts:90-99`). Where they differ the act is refused, never booked wrongly; the same order in all three ends that.
8. **The kernel page still lists for this slice** `writeOff`, `moveMoney`, `postBankLine`, `recognizeOverTime` and `reverseRecognized` (sections 5 and 11). That they are left out, and why, stands only in the record. One line on the kernel page.
9. **Turning back a journal** is signed for the type: the program may turn back one that a person posted. The page should say "also one that a person posted".

## Checked and found right

1. **The figure.** An entry counts the debit side of every entry of the transaction, found by `written_xact`, in one company, on a signed day and in the signed currency; another currency is refused. A bill counts its total with sales tax. A line below nothing is refused by the plan itself, so a small total cannot hide large lines. A payment counts its own size, must be used whole and only on the named document; of a bill paid in part that is what is left.
2. **Limits, two at once, a crash.** Take, act, count and commit are one transaction. The counter of the day is locked and read last, and `standing_yes_kept` reads the figure again at the commit. A crash or a lost lease puts back everything; a grant left over is bound to its lease and try and is worth nothing. Two wishes for one bill pay it once.
3. **Days.** No day to come. The company's own day, taken at the start of the transaction. Days back only as signed. A closed period refuses a program as it refuses a person, for a bill, a payment and a turning back alike.
4. **The supplier's bill.** One that is not in the books is refused. What changed or was paid since is seen under the locks. The books know no "on hold" or "disputed" state; for that the owner has the field "only a person may touch it", read after the take, and the warnings of the payment's own Issue, which stop the program.
5. **Turning back and the cost of a job.** Post carries two acts, and the day looks at what was confirmed: posting a draft under a yes for turning back is refused. A journal is turned back once, never before its own day. The two cost acts are bound to their direction. Apart from should 9, neither undoes more than was signed.
6. **The three places that ask who confirmed.** The person, or the one use of this transaction, compared together as a pair. A person's posting leaves the same rows, `standing_ask` empty. Both tables of grants are guarded at the insert. The issue that also pays (`v2`) cannot be reached.
7. **The kernel page** is kept but for shoulds 5 and 8.
8. **ADOPT-1 (0506).** No collision of text: it changes the start of `ledger_entry_planned`, a capability in `open_item_verify_post`, and puts a branch before another one in `open_item_grant_receipt`; 0501 exchanges only the expression over `human_id`, which stands there once in either order. Its own grants name their columns and leave `standing_ask` empty, and it asks that the person is the one who acts, so no program can give that yes.

## What reading cannot settle
- That the tests and controls ran as the record says, and the times it gives.
- How long two payments of one supplier wait for each other in a real store.
- A real store with a second currency and a tax that the company owes itself: both are read in the code, in no test of this slice.
- 0501 and 0506 installed one after the other in the joined tree.

## For the owner's list
- Paying has a word of its own. Until must 1 is cured, opening the books alone would also open refunds in cash, where a company has such a type.
