Verdict: ACCEPT
5345c15e1d9ba6ee2cf96fc294183755cf4cbfb8

Read: d07ddd0491..5345c15e1d, only what the merges settled by hand and the batch's own commits. WHOLE (c7242cad01), DATES-CREDIT-2 (0bcd9ac079), BUILT-IN-OUT-1 (2db8f127c3) and main b4d5630f7b have their own accepted reads. Git reads only; I ran no test. GitHub's full run was still going when I looked: this accept does not replace it.

## Musts
None.

## What I checked
- **RULE ZERO:** nothing new knows a type, a trade or a page by name. The cost cures read what the design itself says.
- **Migrations:** 0408, 0409 and 0412 are byte for byte the accepted texts; 0410 and 0411 differ only in comments. The record's list of functions written whole again is complete, checked against the SQL. No migration of batch 288 or older writes any of these names, so nobody's lines were lost. The numbers follow main, which ends at 0407. The schema snapshot is the one I read for the list.
- **Settled by hand:** I made each merge again and compared. In `outside-door.ts` both sides stand: lines, links, addresses and "whose", and the parts of a page. Only a name differs. In `billing-quote.ts` both sides stand too. No line of a program was lost in any of the merges.
- **Price of a cancelled record, or one never out:** it says 0 and that nothing was added by a least amount, in all three places where that answer is given. No billed amount changes by it.
- **Costs:** a picture field that holds a cost, or once held one, is no longer offered. A number a finish counts as a cost is kept back as well, with what is copied from it and after the rule is off. What goes into the amount of a customer's bill may be shown; the amount of a supplier's bill may not.
- **Generate without the right to the invoices:** the three sentences name no amount and no invoice number, in the refusal, the review and the prepared bills. Each right alone is tested, invoices and lines. The note kept after a press is judged again for each later reader. The credit of unused time still works with the full words, but every one of them is held back from who may not read the invoices.
- **`own-pages-speed`:** the new rule is honest. The old yardstick was a slow list that is now fast. The fixed limits (1,000 and 1,500 ms) are stricter than the 2,668 ms the page was allowed before, and the counted statements (157 and 285) still catch extra reading. Measured 202 to 246 ms, so there is room on a slower machine.
- **Controls:** all 8,849 texts stand exactly once. The four new ones name the right reason. All 26 new database test files are in a suite that CI runs.

## Say this right when the owner is asked (no new push needed for it)
The last line of the list is out of date. It says batches 286, 287 and 288 and the application without orders of its own come "with" this batch and ask their own yes. All of them are already on main (pull requests 390 and 392). Tell the owner:
> "Batches 286, 287 and 288, and the application without orders of its own, are already in. This yes is only for the pages for people outside, the price of agreed time before a hand-over, the company's own pages, and what Generate says without the right to the invoices."

Correct the record with the next commit that touches it.

## Shoulds (after landing, none holds it up)
1. **One older refusal still names an amount.** When a record was billed before its price rules were changed, Generate says "CAD … for … to …" also to who may not read the invoices (`refuseChargedBefore` in `billing-generate.ts`). It was so before this batch, and the record does not claim otherwise. But the comment at `invoicesSeen` says no refusal does. Give it a sentence without the amount too, with a test like the three others.
2. **The company's own pages are closed as well,** and the list does not say so: the kind (`declareFirstPage`) also waits for its own full review. One line for the list: "The company's own pages and its first page: built, but no signed-in person can draft one yet."

## The owner's list
**Rights: true and complete** against 0408 to 0412: 4 logins and roles, 6 tables, 20 functions, the triggers, 2 jobs, 1 passkey kind, and what is taken away. All four sentences I asked for are in. Only the last line, above, is out of date.

What the owner says yes to:
1. Preparing pages for people outside the company. Nothing opens with this yes.
2. Two database logins without a password, one for visitors and one for customers. Nothing uses them.
3. Two helper roles that cannot sign in: one reads records for these pages, one ends connections that stay open too long.
4. Later, one owner can open the pages of one company with a passkey, and any owner can close them at once.
5. The pages close by themselves when that owner leaves or loses a right they need, or when the company is archived.
6. Two new background jobs: ending long connections, and making small copies of pictures.
7. Some database tools that our programs do not need are taken away from everybody but the installer.

What stays impossible: today no stranger and no customer sees anything, for there is no password, no program and no address, and no customer can be let in. Each of those steps asks its own yes. Batches 286, 287 and 288 are already in and are no part of this yes.
