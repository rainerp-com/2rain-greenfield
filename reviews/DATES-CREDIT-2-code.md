Verdict: ACCEPT
0bcd9ac079bc2de3a7d7e454ef7c425e7a95801d

Read: `git diff 177168e14a..0bcd9ac079` with the code around it. Nothing was run; what ran is by the record. No musts.

## 1. The conditions, as the order lists them
- **Today first:** yes. f3540880e2 holds only tests and lists of tests. Later only expected sentences and rows changed, and tests were
  added. No expected amount on a bill changed.
- **Named, and holds back none:** yes. What is too much is only said; it never reaches what is drafted. The other line's 900.00 is billed by
  hand and in the day's run. The control that makes it a refusal turns all six cases red.
- **Once in the list:** yes. One credit for two lines or rules is one row, and goes when it is issued. Two different credits drafted for one
  record are still two rows, each with its own link. That is right.
- **The same to the cent:** yes. The change reaches only the sentence, "there is something to do" and the links. The charge is worked out as
  before, and the sentence now takes the same cursor and the same choice of kept prices as that charge.
Two by hand (500.00 a day, 900.00 for 28 days, 800.00 agreed since):
- **Hand-over really on the 29th day, credit of 100.00 issued.** Out 29 June, back 1 July: three started days, 1,500.00, so 800.00 for the
  period. 900.00 is billed and 100.00 credited: 800.00 stands. Nothing is owed, nothing is billed, the customer ends at **800.00**. The old
  sentence would have made it 900.00.
- **Return put right, 40.00 credited.** 900.00 and 800.00 make 1,700.00. 860.00 stands, the next charge bills 800.00, and 40.00 is left by
  hand, unless the credit was goodwill, which the sentence says. The customer ends at **1,700.00**.
## 2. Is something really owed now not said?
I found no such case. The sentence and the charge now choose their prices alike, so a sum is unsaid only where the charge bills it itself or
nobody owes it. If the price agreed since is higher, more is said than before. If the price cannot be worked out, that is still said.
One thing is seen in one place less, though nothing is owed: with the credit issued, the record leaves the day's list while its old draft of
900.00 still waits. It cannot be billed as it stands, and "Ready to bill" says so of such a draft. The next press takes it off.
## 3. Rights, and joining two records
- **Less is told: right.** Who may not read the invoices should not learn amounts and numbers from Generate. They still learn that something is
  to be done and whom to ask. The right to the invoice and to its lines are both asked.
- **It is not complete (small, older).** By reading, three texts of Generate can still name such amounts to that person: time charged again
  after a credit (`chargedAgain`), a credit beside down time (`creditedBeside`), and the refusal "It was never handed over. ... is billed".
- **One older note can be wrong (small).** After a press made as a step of another action, the plain text for every sentence is "More is billed
  than the time costs so far", also where something is still to be billed by hand. The new `BY_HAND_UNSEEN` belongs there.
- **Joining is refused at once: right.** Money is owed to the customer on the record that goes; the reason given is true, and issuing the
  credit clears it. No bill comes of it.
## 4. The rest
- **Two at once:** the bill is checked under the lock as before. The sentence is read beside it, so in a rare moment it can be a moment old; the
  bill cannot. Unchanged by this packet.
- **A repeated press:** the draft comes off once and nothing is billed again; the sentence stays until the credit is issued. Tested.
- **Controls:** four, each for its own harm: old prices, holding back, the credit twice, the missing right. The three quotes in
  `billing-generate.ts` each stand there once. The one for the right goes red on the invoice; the lines are held by the same test.
- **Rule zero:** kept. No type, page or list is named in the code; the made-up types are in the tests only.

Not read: the shard lists in `ci.yml`; the words in a browser. Not tested, by the record: a rule billed by agreed dates in such a case; by reading it is right.
