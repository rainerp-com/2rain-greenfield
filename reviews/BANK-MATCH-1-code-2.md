Verdict: REVISE
5cfdc2a30ca27763ad148b6509e2df897710951f

Read: the difference from 1f70cd21c3, in it 0414 whole, the finder, the buttons, the tests and controls of this packet, and what they call. Not read: the schema snapshot and the app release. Git only. Nothing was run, so "green" and "red" are the lane's words, and each figure below is worked out from the code.

The part that writes money holds: one press, its entries, its locks and its undo have no must. The one must is about the word "exact".

## Must
**1. "Exact" is said although the line's own words, or another open paper, point elsewhere.** `packages/canonical-model/src/find-parts.ts:434-443` (the rivals) and `:124-148` (what the text names). A rival counts only if it is used whole AND lies within the days. What the text itself names is not asked again. Days stand at 90 back for papers where a company said nothing.
- *Another paper is named by its number.* Line 850.00, "ALDER WORKS INV-1001". INV-1001 is open with 1,200.00 (a part payment), INV-1010 of the same customer with 850.00. INV-1010 fits whole and carries the customer's name; INV-1001 is only "a part of a larger amount" and is left out. Answer: INV-1010, exact. The same with INV-1001 open for 500.00, or for 850.00 and older than 90 days.
- *Two equal papers, one just outside the days.* A customer billed 850.00 a month, "ALDER WORKS" 850.00. One invoice is 95 days old and still open, one is 5 days old. Answer: the new one, exact. The unit test at `test/unit/find-parts.test.ts:100` asks for exactly this.
- *Names alike.* "North Pier" owes 500.00, "North Pier Marina" owes 700.00. Line 500.00, "NORTH PIER MARINA". The shorter name stands in the text too. Answer: the invoice of North Pier, exact. The wrong customer is paid.

Why it is a must: the owner's order is "one possible answer only", and section 4 (a) of the record says "one possible answer among open entries, open papers", with the days as a condition of their own, (d). Today the form ticks this answer beforehand and says "It fits exactly." or "It fits."; a person presses on. Once opened, it books by itself, and neither the second look behind the locks nor the database can see it, because both take the finder's word.

**Cure.** It asks, never exact, when
(a) the text names by number an open amount that is not in the answer, whatever its amount or day;
(b) an equal answer (to the cent, or within the difference), named or of the same party, lies outside the days;
(c) the name of a part is only a piece of a longer known name that also stands in the text. The names of all parties of the open amounts are at hand; better, those of all parties of that type, because North Pier Marina may owe nothing.
Each with its own reason in words, a unit test that is red first, the test at line 100 turned round, and one control. What is ticked beforehand follows: in (a) and (c) nothing is.

## Shoulds
1. **A line with many papers can be refused for good.** `0414:209` refuses a proof over 20,000 bytes; `match-steps.ts:771-795` keeps up to five answers with every part. Five answers of 38 parts are 20,160. A customer billed 100.00 a day with 60 open and a line of 4,500.00: whatever is ticked, the press ends in "invalid operation", because the proof holds the answers and not the choice. Nothing is booked, so it is no must, but there is no way through this button. Cure: keep the first answer whole up to a bound, of the others the number of parts and the sum; one test. It belongs into this round.
2. **Papers are left out without a word.** `match-papers.ts:88-116` and `:166-174`: where the payment has one more required field (how it was paid, say), or posts on no cash account, its invoices are not offered. `notAll` and `kept` stay false (`:441-458`), no hint is shown, and an entry of the same amount can be exact beside an open invoice. Cure: say it in the form and count it as "not all given". This is the third part of must 3 of the design read.
3. **The paper's day is not among the fields asked about** in `readsPapers` (`:247-261`), and the form shows it. Add `posting.documentDateFieldId`.
4. **Who says "by itself".** The database knows it from `proof.run`, or from a robot's login (`0414:245`). A later caller on the assistant's channel that leaves the run out passes as a person's press. Nothing does so today. Before it is opened, the act should take it from the channel.
5. **Tests that are missing.** Section 6 of the record names a control for "the answer changed behind the locks"; there is none (`match-steps.ts:1113-1121`). Nor is there one for a failure in the middle (payment made, use refused: nothing stays), or for void, or taking the payment off, beside the press. Two people at one invoice, and issuing beside matching for the same customer, are there.
6. **A difference larger than the money.** Limit 2.50, line 0.50, invoice 3.00: the payment is 3.00, the difference 2.50. The company allowed it. A sentence in the yes, or a difference never above the line itself.
7. **Open credits are neither offered nor counted.** Invoice 500.00 less credit 100.00, line 400.00: nothing fits. No wrong booking; write it under the limits.
8. The refusal of an undo ("undo this match from the books") does not say where. Name the page.

## What I checked and found right
1. **One press.** Payment, issue, use, difference and match stand in one transaction (`commitConfirmedSteps`), checked at commit. A refusal at any step takes back all. The papers are read again behind the party's key and the row locks and compared by revision. The same press twice comes back to the same keys. Two people: the second waits, then finds the paper or the line changed. Issue, void or use by another way takes the same party key.
2. **Entries.** The four classes are what THE ONE PLACE says, no wider. A customer's payment: two lines, cash or undeposited funds against receivable, number from a planned series. A difference: only under the used yes of a match, two lines, and at commit it must stand in its match. Undo: only the entries the undo names, once each. A made-up plan cannot carry a journal, a credit, a write-off or a supplier's bill through them. Points 1, 2 and 4 of the binding read are in; point 3 belongs to CURRENCY-1.
3. **Difference.** Account and limit are read again in the act; both directions; an entry has no place for tax; the sum is asked to the cent. As a way to write off an invoice it reaches the company's limit and no further, and it needs `bank_reconcile` itself: the tick of who prepares the month is not enough.
4. **Amount.** Whole numbers of the smallest unit throughout. Part payments, one line over several customers, money out, sign: right. More than is open is refused. Another currency is not offered. A payment that needs somebody's yes is refused with a sentence.
5. **Undo.** One press takes the match, the difference, the use and the payment. It reads the papers as they stand now, asks the person's own rights to take off and to void, is dated by the rule of the record, and stops whole at a finished statement or closed books. A voided payment is not offered again.
6. **By itself is closed.** `matchItself` has no caller and is no kind of work; `byItself` is a closed part for a signed-in owner, in SQL and in the program; a robot is refused twice. It would open by a caller inside an open run of a signed-in person, with that person's own right, and the company's limits asked right before.
7. **Locks.** Parties, papers, company, account, statement, plan. The change of order is right: issue, void and use take the party before the company. No circle found. Lock calls by login: `north_star_runtime` takes only the one-number key itself, which `lock-rights.txt` on main names; the rest runs inside functions as their owner. No new line there.
8. **Functions.** The five written again in 0414 (`ledger_entry_planned`, `ledger_mirrors_complete`, `bank_match_parts`, `bank_match_lookup`, `staff_member_closed_part`) were compared line by line with the one before: nothing is lost. The nine bodies of slice 1 named in the order are as accepted; in 0413 one word is new, `bank_apply_match` takes `proof`, and that is needed. Every new one has its search path, tenant, environment and company. `bank_match_proofs` has forced row security, cannot be changed, and is granted to no login.
9. **What may be read.** Papers only for who reads every paper of the type and the customers whole, with number, balance, state and currency not hidden (but should 3). Otherwise they are not offered, the form says so, and nothing is exact.
10. **RULE ZERO.** No bank, paper or trade by name. Payments are known by what they are made of.
11. **Controls.** Three new ones, each red for its own named reason. The controls that pointed to 0407 and 0273 point to 0414 now, and the one that matched two places was made longer. No text elsewhere still says the old thing, as far as a search shows.
12. **Public texts.** No names of people, products or private projects, and no weak spot described.

## For the joiner
- 0408 to 0412 are taken on main, 0413 to 0419 in batch 291. 0413 and 0414 move, and with them the numbers in comments and controls.
- **`staff_member_closed_part` stands whole in 0414, in 0415 of batches 290 and 291, and in FIRST-GUESS-1 and YEAR-SLIPS-1.** The last number wins without a conflict. Put all lines into the last one, or a closed part opens unseen.
- **`ledger_entry_planned` stands whole in 0414 and in CURRENCY-1 (0415).** Same danger, with money.
- The finder moved to `packages/canonical-model/src` (`find-parts.ts`, `match-rule.ts`). Reader number 304. `CLASSIFIED` 2701 and 403 tables count this branch alone.

## For the lanes that build on it
- **CURRENCY-1:** its `ledger_entry_planned` has the customer's payment, but not the undo and the difference of a match. Take 0414's text and add your own. The same for `ledger_mirrors_complete`, should you touch it. The finder offers one currency only.
- **BANK-RULES-1:** wait for the cure of the must; `ruled` counts as named, so a rule must not get past (a) either. Call `matchItself`, do not write a second way; should 4 comes with you.
- **CARD-1:** money out makes a payment only on an account of the kind cash. On a card's account the lookup says `cash` is false and no papers are offered.
- **PAY-ONLINE-1:** a payment already booked online is an entry; its invoice is no longer open, so it is matched, not paid again. Fees taken off by the provider are no "difference" of this kind.
- **DUE-PARTS-1:** a paper is one amount here, what is left of it. A part needs its own row and its own day in `readPapers`.
- **TAX-ENDS-1:** a difference never carries tax. A share of tax is an entry of your own, with its own class.

## For the owner: what is new
- Table `platform.bank_match_proofs`: keeps beside each match what it was made from, and whether a person or the AI did it. It cannot be changed.
- `platform.bank_match_hold` (for `north_star_runtime`): holds the customers, papers and account while one press works. It writes nothing.
- `platform.bank_match_undo_plan` (for `north_star_runtime`): says which entries the undo of a match takes back, and holds them.
- `bank_difference_planned` (inside only): says whether an entry is the difference of a match.
- One press may now write several entries together also for a customer's payment, for the undo of a payment, and for the difference of a match and its undo.
- A person's yes to a match now also makes, issues and uses the payment, and the yes to its undo takes all of it back. Each step asks that person's own right to payments; `bank_reconcile` alone does not make one.
- Booking by itself is built and closed: nothing calls it, and a signed-in owner cannot switch it on yet.
- From slice 1, not yet on main: a match may book a small difference on the account the company named, up to its limit.
