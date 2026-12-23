Verdict: ACCEPT
fee80ae4141ad2a382a184315da9586a0d9c33f9

Round 2. Read only what changed since d9c409f12, by reading; nothing was run. The tip 2a549f7fb changes one line of the record. Both blockers of round 1 are closed at the cause.

## B1, a stored total gave the hidden rate away: closed
- `agreed-prices.ts` now reads `totals` of a stored formula. A sheet of 3 hours, 255.00, is withheld on the sheet and on the statement made from it, for each of the three missing reads.
- Copies are followed too: a button that makes a record (header and lines) and a step that opens one. Only targets the owner added; an invoice keeps its prices visible.
- What an owner's own calculation writes is not followed. The form and the approver's text now say so plainly, as the ruling allows.
- My own example (lines that each read a customer) cannot be built, says the lane; its test reaches the same key another way. The cause was the same.

## B2, an amount typed in CAD came back as USD: closed
- `returnedAmountProblem` (`label-key.ts`) compares each added decimal or money field with this company's releases that were really live, and refuses by name. It covers fields, new record types and line tables. Asked at the draft, again at approval and when a review is prepared, so a change drafted before the CAD field was live is caught as well. The PostgreSQL test does exactly that, with 85.00.

## Does the new refusal stop anything that is right today?
Nothing that keeps its meaning. By case:
- Same name, same currency: comes back as typed, as before (tested). A currency kept in the same field of the record: the same.
- A field that is live, a new name, a change that adds no decimal or money field, a platform upgrade, a rollback: not refused.
- Another number of decimals: gets a fresh identity first, as before, so it is not refused.
- Another company or environment: not looked at.
Newly refused, although nothing wrong would have come back: a field that was live but on which nobody typed an amount, and a plain number put right to Money (the form itself advises Money). Both are loud, before anything changes, and another name works. The words "held amounts in CAD" are then slightly untrue. That is within the ruling.

## Not blocking
- N1. A **quantity** is not compared (`measureOf` answers nothing for it). It is stored as `numeric(18,scale)`, as money is, so "Rate" typed as 85.00 h, rolled back and added as Money CAD should return as CAD 85.00, and kg should return as hours. It is not one currency read as another, so outside the ruling, but the same hole: add the quantity with its unit to `measureOf`. I did not check whether another part refuses it.
- N2. If the currency field itself came back under a fresh identity, the sentence reads "amounts in the currency each record names ... come back as amounts in the currency each record names". The refusal is right, the words do not help.
- N3. An owner's field that a button fills with the rate is withheld on every record of that type, also where somebody typed it. A person without the price list reads can then no longer see or enter it there. The approver is told; the record should say it too.
- The rest of round 1 is answered: the sentence on a changed rate is now true, with one test for each job (85.00 and 90.00); the assistant is told to use money; N1, N4, N5, N6 and N7 stand in the record as open.

## Controls
18; each `original` occurs once in its file. The six new ones remove what they name: total, button copy, old currency in the rule, at the draft, at approval, and money read through a link. The question asked when a review is prepared (`customization-service.ts`, `#prepareRequest`) has no control and no test of its own.

## Join notes
Shards 302 and 303 are provisional. The architecture check on CI artifacts is red until the integrator repacks the shards (the record says how). LOOKUP-KEEP-1 must add its copies to `workedOut`.

## Not verified
Any run. The lane reports the controls red and `returned-amounts` 1/1 and `customer-own-rate` 3/3 green. Import with a rate column, printed papers, and an older server on such a release stay open, as the record says.
