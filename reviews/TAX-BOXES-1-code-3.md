Verdict: REVISE
3ba134d537c85968b184dc3d2664fe442522221d

Read by git only, 1d526fdb99..3ba134d537, under the same rules. Nothing was run; whether the tests are green is the lane's word. Line numbers without a file are of `db/migrations/0408_tax_boxes.sql`; "step" is `packages/postgres-provider/src/tax-return-step.ts`.

One must, in the new road for purchases. Everything else of this round is right.

## Must
**Every payment to a supplier now lowers "Purchases without this tax" (1509 to 1511).**
The new part takes each paper with an `openItem.issue` entry, no tax settings and a line on what suppliers are owed. A payment to a supplier is such a paper too: it is issued like a bill and books "owed to suppliers" on the left and cash on the right, with that same reason (`test/postgres/builder-payable.test.ts` shows it: cash C 32.47, payable D 32.47, `openItem.issue`). So it counts as a purchase with a minus. The road for sales does not have this fault: it adds up only income and what is put off, so money received comes to nothing.

*Harm:*
| In the quarter | Right | Before this round | Now |
|---|---|---|---|
| rent 1,000.00 on a paper without tax settings, paid in full | 1,000.00 | 0.00 | 0.00 |
| the same, not paid | 1,000.00 | 0.00 | 1,000.00 |
| goods of 10,000.00 at 5 %, all charged by the supplier, a bill of 1,000.00 with a code without tax, 11,500.00 paid | 1,000.00 | 1,000.00 | -10,500.00 |

The last row was right and is now wrong for every company that pays its suppliers. Filing keeps that box for good and the person hands it in. What is owed is not touched. Money a supplier pays back counts as a purchase with a plus. Payments are now also held by returns, named as late, and, when in another currency, named as papers "in no box".

The same line stands in `tax_entries_before` (1752): payments from before the first return are listed as "was this reported before?", and they take places among the fifty that are named.

*Cure:* in both places leave out an entry that has a line on cash or on money not yet banked (`role.cash`, `role.undeposited_funds`). That is the rule the core has already (`RECEIVED_MONEY_ROLES`, `packages/canonical-model/src/open-item.ts:574`): every other posted paper takes something off what was billed, or adds to it. Put right the comment at 1501 and the sentence in the record. A void needs nothing of its own; it is the same entry turned round.

*Test:* in `tax-boxes-cases`, "Rents": a payment to the supplier of 1,000.00, applied to the rent note. The box stays what it was; the payment is in no row, not late, and not named before the first return. Add a payment in another currency (not named), and a supplier's credit without tax settings (it does lower the box). A control that takes the new condition away must turn this test red with the wrong amount.

## Shoulds
**1. When the first return comes out in the wrong currency, the advice is wrong** (1687 to 1692, step 201 to 206). With no return booked yet, the currency is the one with the most papers that bear tax. Example: a new company with 40 sales in CAD without tax and one in USD with 5.00 of tax gets "Owed USD 5.00". The review says so plainly, so nothing is hidden. But if it is filed, each later return is in USD, and the refusal tells the person to void all papers in CAD. With twelve taxed papers in USD and ten in CAD the first one says so at once. The way out is there but is not said: take the last return back, or void the few in the other currency. *Cure:* say it in the refusal ("If this return should be in CAD, take back the return of ... first"). Better: ask for the currency on the form when the papers with tax are in more than one, and propose this one. Which currency an office wants is something the person knows.

**2. An invoice in another currency that was undone by a credit, not by a void,** still stops the return: both bear tax, and neither has a void (1681 to 1685). The person must void the credit and then the invoice. That can be done, but say "invoice and credit" in the sentence, or count the two that name each other as one.

## The six questions
**1. My shoulds.**
- *Another currency:* done. Papers without tax are held, named with their currency, and in no box; tests with the next quarter too. Control: tax in another currency lost, red with its own sentence.
- *Purchases without tax settings:* done for the bill, its void and a late one; see the must.
- *The page named by the refusal:* done, in the step and in the words. The database's own names reach the person.
- *Missing tests:* all there, among them another door, two taking back at once, the same key after the answer, own tax claimed by 100 and by 0, and no number. By hand: 100.00 with 10 % charged and 5 % own claimed by 0 gives 100.00 + 5.00, to get back 10.00, to pay 5.00, supplier 110.00; half back gives 52.50, 5.00, 2.50, 55.00. Both tie.

**2. The currency of a return.** Once a return has booked something, all later ones follow it; only taking all of those back changes it. So it never moves between two returns.
- First return with one paper in another currency: the other one wins, and the one paper is refused by name.
- As many in each: the currency the books hold most of, then the alphabet; always the same answer, and it is part of what the yes is bound to.
- Last return booked nothing: the last one that did decides; if none did, it is worked out again.
- Voided later, in another period, or after a return held it: both halves are free on any day, are named, and are booked in no return, for their sum is nothing.
- A reversal taken back: cannot be. The writer turns back only an entry by hand, never a reversal, and a void is final.
- For good: no. There is always a void or the taking back of the last return; see should 1 for the words.

**3. "Bears tax".** `owes` holds tax on sales, own tax, what is claimed, also by hand; `notClaimed` holds the rest. What is neither is money paid by hand in another currency: it is named and stays on its account. Boxes are read from the part of the return's own currency, and the entry takes only rows of that currency (1699, 1713). Nothing slips through unsaid.

**4. `boughtWithout`.** Once for each tax it does not bear, as for sales; several lines are one amount; a void and a supplier's credit have the right sign; an opening paper is not in it. A payment is, wrongly: the must. A purchase paid at once without a debt is only an entry by hand, so it is in no box; the record should say so. No form gets a box it did not ask for; only the kind it already named holds more.

**5. The yes** shows what is booked, to the cent: legs, what stands on the accounts and money by hand are all in the return's currency, and the currency is in the digest.

**6. The record** says all this rightly for the owner, apart from the must. No rate, treatment or conversion was decided. The question about tax in another currency is on the accountant's list.

## Notes for the joiner
- No new function, grant or table in this round: the snapshot changes five texts. The 19 functions written again are not touched, and main is still 412a72fd20, so the notes of the last read hold.
- For the owner's list one sentence more: a company that charges or pays tax in a second currency has to void those papers before it can file. For a company that sells at home in two currencies that is no way to work; it needs a rate in the books first.
