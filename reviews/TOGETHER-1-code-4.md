Verdict: REVISE
06417e48597fa41969cb823abf366988f94d04f1

Read: de77977b08..06417e4859, by git only; nothing was run. **M2c is cured, and what this difference changes is right.** The must below is not new: it has been there since slice 2 and the earlier reads, mine too, did not see it. The question whether a figure can look whole with a kind of papers left out led to it. It needs one more sentence, and most of the words are written already.

## Must

**M5. A kind of papers that was taken off in Customize: its sales, costs and gain are no longer taken out, and nobody says so.**
- Place: `readBetween` (`own-company-bills.ts`) goes over `partsOf(view)`, the kinds declared now; `0408` over `intercompany_declared`. The links of a kind that is not declared any more are looked at by neither.
- Why the new `gone` does not catch it: it speaks when a kind is still declared and has lost its shape. Such a design cannot be published: Customize and the compiler refuse it (`ownCompanyBillsProblem`). The tests reach it only by changing what the program reads. The way a kind really goes is `declareOwnCompanyBills` with `show: false`: the entry is deleted, the two types and their papers stay ("Bills that were made stay").
- It is an ordinary act: whoever wants another bill type for the same invoices is told to do it: "becomes a bill in your other companies already. Take that off first."
- Harm: outside sales 5,000.00. In March North bills South 1,000.00 of work, both papers booked. In June the owner takes off invoice to bill and adds the same invoice type with another bill type. The report of the year:
  - May: sales 5,000.00, costs 0.00. July, for the same time: **sales 6,000.00, costs 1,000.00**. Right is still 5,000.00 and 0.00.
  - The invoice is not named as unbilled either: its old bill stands.
  - Said is only, from 0385: "What South owes North by invoice could not be read whole, so nothing of it is taken out." That is about what is owed. Of sales and costs no word.
  - With goods for 600.00 billed at 1,000.00 and added to stock: stock 1,000.00 instead of 600.00, result and equity 400.00 too high. No sentence and no row.
- Cure, one of the two:
  - (a) read them on. The two types are still there, and `intercompany_shape` needs only the type, not the part. `0408` and `readBetween` take the declared kinds and those of the links between the companies asked for, with the same rights. Then nothing changes on the page when a kind is taken off; or
  - (b) say it. `0408` gives the kinds of links between these companies that are not declared now, and the sentence of `gone` is said for them. Only to whoever passes both rights for that kind in both companies. For anybody else the sentence about what is owed stays as it is, or a sentence would tell that such papers exist.
- Test, through the app: trade 1,000.00, take the kind off by the change a person makes, read the same time again: 5,000.00 and 0.00 (a), or 6,000.00 and 1,000.00 with the sentence (b). Once more with another bill type added for the same invoices. Once by somebody without the right to that kind: no name, no amount. A control that reads only what is declared.

## Shoulds
1. The branch `gone`, as built, never speaks in a real design (see M5). My should 6 asked for it; with cure (b) it gets its use, with cure (a) it can go.
2. The control `t2-credit-used-elsewhere-said` names nine reds. The first two are red for their own reason; the other seven because the 400.00 and 250.00 of the first two are missing from the sum. Two names would say as much, and seven fewer would have to be kept true.
3. A credit used on a paper of a kind that was taken off is said as "used on no bill the two companies share". With M5 cured by (b) that sentence stands beside the one for the kind; the two together are right, but read oddly.
4. Not measured, and said so in the limits: what linked papers still have open is asked for each pair, one after the other. With 42 pairs that all have papers it is the next thing to reach a limit; then the whole report is refused in words.

## Notes for the joiner (what changed since `-code-3.md`; the rest of that list holds)
- Main is still f8fca1f721. 0409 still states `staff_member_closed_part` from 0407's text: take main's 0415 and add the `eachCustomer` line.
- Suite 862 holds three files now, about 390 s by their own estimates (150, 120, 120): perhaps two suites when they are numbered again. `ci.yml` was sorted again by the scripts: take main's and let the scripts make it.
- `ReadsBetween` has one field more, `gone`: every maker of it in a test needs it (`companies-together-rights.test.ts` merges by itself).
- `0408` no longer calls `intercompany_pair_may`; it says the same rule by itself, with `intercompany_may`. Whoever changes the one has to change the other.
- `CLASSIFIED` is 2679 here: count again after the merge.
- CURRENCY-1: as before. The walk over every use of a credit is gone, so one place fewer to look at.

## Answers
**1. M2c: cured.** What counts as used is the sum of the credit's own rows on papers this answer holds. By hand, outside sales 5,000.00 each time, every bill between the two out on both sides:
| Case | Shown: sales, costs | Said too low: sales, costs | Together |
|---|---|---|---|
| bill paid, 400.00 credited on both sides, waiting | 4,600.00, -400.00 | 400.00, 400.00 | 5,000.00, 0.00 |
| the 400.00 paid back | 4,600.00, -400.00 | 400.00, 400.00 | 5,000.00, 0.00 |
| 250.00 credited, used on a bill of 300.00 that is not linked | 4,750.00, 50.00 | 250.00, 250.00 | 5,000.00, 300.00: the cost of that bill |
| 200.00 used on the linked bill, 200.00 paid back | 4,600.00, -400.00 | 400.00, 200.00 on the bill and 200.00 on none | 5,000.00, 0.00 |
| the seller's credit of 150.00 that names no invoice, 60.00 paid out | 4,850.00, 0.00 | 150.00, none | 5,000.00, 0.00 |
| then 90.00 of it used on the invoice | 4,850.00, 0.00 | 90.00 on the invoice, 60.00 on none | 5,000.00, 0.00 |

Paid back, not linked, used in part, and the seller's side are tests through the app, on types made in Customize; half used and half paid back is by hand only. The control is red on both ways.

**2. A right asked once for each company and type: nobody sees more.** The rule is the one of `intercompany_pair_may`, part by part: the pair is declared, both types have a shape, both types and their lines may be read in their own company; and then every credit, use and type of use, in the same company as before. A right that is not there or has no answer counts as no. The seller is asked for the invoice, the buyer for the bill, never the other way round. The two controls for the rights stand on the new text. By the record 42 pairs went from 7.4 s to about 1 s; not verified.

**3. A kind left out alone.** What is built is right: the pair stays read, the kind is named to whoever may read it, and "a kind" to the others. The figures of the other kinds are not touched. But the real way for a kind to go is not this one: M5.

**4. Shoulds of the last read.** 1: "may be too high" in the sentence and the row, and in the limits. 3: done, with what is left in the limits. 7: all three through the app. 2, 4 and 5 stand in the limits in plain words, as the ruling asked.

**5. Anything else new.** No function, table or right; arguments, REVOKE and GRANT as they were, the snapshot has the new text. No leak found. RULE ZERO holds. The record is true, but for the row "a kind of papers whose design is gone": it says more than a real design can show (M5).
