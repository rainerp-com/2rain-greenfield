Verdict: REVISE
8f4e257c0c6d6482458e76fcaf46e21c341f4a02

Independent review, round 1, by reading. Range: the packet's own commits on packet/BATCH-257 at 287962af9; what came in by the merges was left out. The packet's own pure functions ran on an extracted copy (node 22.22.2) with my figures; no database, no test suite.

The core holds. One press works out the drafts twice, the second time under the locks of the order and its invoices, and makes nothing when the two differ. In 3.2 million steps of random histories on ONE invoice line (returns, credits without a quantity, proposed credits) never a cent more was proposed than the goods that came back were billed at. Two defects remain, both small to repair: what the person is told about a credit without a quantity, and that credit when the line is on two invoices.

## Blocking defects

**1. The sentence about a credit without a quantity sends a person to a wrong amount, and the page then says that nothing is left to credit.**
`return-credit-plan.ts`, `planReturnCredit`: `unstated` is printed for every line that is due, also when its amount was already taken off an earlier draft; and the note "... was credited before and is taken off" is switched off exactly then (`due.cents < due.full && !unstated.length`).
- The packet's own main example, row 2. 7 at 36.00; CN-1 gives 36.00 back without a quantity; 2 come back; the button drafts 2 for 36.00, issued as CN-2. Right so far: 72.00. One more comes back. The button offers 1 for 36.00, also right (108.00). Beside it stands: "CN-1 took back 36.00 without saying how many. If it was for these goods, void it and give it again with the quantity 1. ..."
- The person does what it says: voids CN-1 and gives 36.00 again with the quantity 1. Issue accepts it (3 back, 2 credited). `returnedCredits` now answers: 3 credited, nothing due. The customer got 72.00 for goods billed at 108.00, and the page says "3 of 3 that came back are on a credit note already" and "There is nothing left to credit".
- The same with one return only: confirm the draft (2 for 36.00), issue it, then void CN-1 as the review said. 36.00 credited for 72.00 of goods, "nothing left to credit". Giving it again "with the quantity 2" is refused, because CN-2 has the 2.
- On the first press the person is not told that the draft was lowered. With CN-1 of 10.00 the review shows 2 for CAD 62.00 and "If it was only a price reduction, credit the 2 by quantity". The draft beside it looks like exactly that; nowhere stands that 10.00 is taken off.
The ruling says "taken off once" and wants a way out that works. After the amount is taken off, the way out no longer works.
Fix: (a) say the way out only while the amount still lowers what is due; (b) when it lowers a draft, say so with the amount, and that the credit must not be voided once this draft is issued ("CAD 36.00 of CN-1 is taken off this draft. Either void CN-1 first, or issue this draft and leave CN-1 as it is."); (c) when the credits by quantity took less than those goods were billed at and nothing without a quantity explains it, never say only "nothing left to credit": name the difference ("2 are credited for 36.00; they were billed at 72.00"). A fee kept back reads the same and is right too.
Tests: row 2 on page and review; CN-1 voided after CN-2, both ways; 10.00 on the first press. One control that prints the way out again after the amount was taken off.

**2. A credit without a quantity on one invoice is neither taken off nor named when the goods are proposed on another invoice of the same line.**
`return-credit.ts`, `returnedCredits`: `taken` is counted per invoice line. `planReturnCredit` names only credits with `c.invoiceLineId === due.lineId`, and `typedCredits` leaves out every credit type with lines.
- Real output: a line on INV-1 (5 for 100.00) and INV-2 (5 for 100.00). CN-1 gave 40.00 back on INV-1 without a quantity, for 2 goods. The 2 come back. Proposed: 2 for 40.00 on INV-2, no word about CN-1. Issued, the customer has 80.00 for goods of 40.00. In 100,000 random cases of this kind the older credit was ignored every time.
- Reach: on this base two live invoices of one line are a fixture state, as the record says. With BILL-TAKEN-1, joined in the same batch 259, they are the ordinary case: every slip is its own invoice line. The rule is this packet's own (claims 4 and 5, "taken off the draft once") and its test of two invoices has no such credit, so the join would not turn red.
Fix: take the amounts without a quantity off across all invoice lines of the record's line, once, in `returnedCredits`; name each of them on whichever draft it lowers. What cannot be taken off one invoice's part goes on to the next.
Tests: the case above, the same with 60.00 (one part swallowed whole), and a random test over two and three invoice lines: proposed plus credited is never above what the goods were billed at plus what the amounts exceed. One control.

## Asked, and found right
- **Two presses, two returns, retry:** order row, then invoices in record order, READ COMMITTED, plan again, compare every invoice, line, quantity, cent and customer. A retry replays its receipt. Two Issues of one customer wait for each other at the customer key, also across invoices.
- **Open draft, removed draft put back, voided credit, sent out again, credit issued between review and confirm:** right in figures. A credit drafted before the goods leave again can still be issued after they left; same end as issuing first, and the page warns.
- **Cents:** 0.10 for 3 is 0.03, 0.04, 0.03; 24 for 100.00 is 12.50 and 4.17; a lowered quantity leaves the rest, a lowered amount stays kept back. The last part takes the rest.
- **The refusal:** a price reduction with a quantity, and goods never delivered, are refused with a way out that works (empty the quantity). A record type without part returns, or billed another way, is not touched. Emptying the quantity passes it, as the ruling wants; the amount is still held by 0241.
- **Rights and company:** button, page and press ask the right to press, the invoice, its lines and both amounts as the person's own read; every read is bound to the company; the press asks again. No migration, grant or permission.

## Not blocking, one line each
- The draft credit's name and "... was credited on INV-1 before" are shown to a person who may read invoices but not credit notes (`about` names the invoice only).
- "Quantity back" has no lower limit in the design (not tried on a form): -5 on one credit raises what the refusal allows on the next. No money is proposed for it (cents come out 0), but refuse it.
- "were sent again and are with the customer on the same bill" is also said when more is out than was billed; then it is not true (see the first join note).
- `typedCredits` reads every use of every credit note of the customer and only then keeps five, on each page and a second time under the locks. Limit it in the query, and leave the notes out of the locked reading.
- When the reading fails, or for a person without the right, the page falls back to "Nothing was credited: credit the customer separately", also when a credit was issued.
- Cents are counted with two decimals whatever the currency (100 yen for 3 gives 33.33); not refused before the draft.

## Claims wider than their tests
- "at 40.00 less 10%", "discount included": every PostgreSQL case and the clicked journey type the net amount (252, 36). No priced line with a discount is billed and credited. By reading it is the same amount field that 0241 limits. One case is owed.
- The check at Issue itself (under the locks) has no test of its own: the control mutates the shared helper, so the review's check alone turns it red. Removing only the call in `#issue` stays green. Two drafts on two invoices of one line, both reviewed, then both confirmed, is the case only that call stops.
- "Two people press at once" is started together, not in a forced order.
- Claim 8, nobody sees a figure on the PAGE: only the press is asked after the right is taken away, not `offers`.
- The 19 neighbour files that did not run again: what changed since is only this packet's arithmetic and sentences, one drafting sentence, and the merges. Without the box the new code returns at once (`returnCreditBindings` is empty). Low risk; the full CI must answer it.

## Controls
All 5,487 `original` texts of the evidence folder counted at the tip: once each (two files were not in my copy). The 14 new ones remove what they name; for `-issued-beyond-the-return` see above.

## Join notes for BATCH-259
- **BILL-TAKEN-1, figures, by hand and most important:** `returnedCredits` compares everything that is out with everything that is billed. With `taken` lines goods may be out and not billed yet: 7 billed, 3 more out on a second slip, 2 of the 7 back. Real output: nothing due, "2 that came back were sent again and are with the customer on the same bill". BILL-TAKEN-1 in the same moment asks for exactly that credit of 2 before it bills the 3. So each names the other and neither helps. For a `taken` line count per slip line: what came back of the slip line the claim names (its second source), less what is credited; `out` plays no part. Needs its own test and control.
- **BILL-TAKEN-1, one Quantity:** `returnCreditMembers` names `credits.quantityFieldId` and adds no "Quantity back"; `quantityOf` and `returnedQuantityProblem` read that field; `creditProblem` then checks it; `returnCreditTerms` and the search for the bill in `readBindings` must admit `lines.kind === 'taken'` (both ask for `relation` today, so the box would silently not appear), as must `offeredOn`.
- **BILL-TAKEN-1, the refusal against its claim 14:** there a credit by quantity for goods still out is allowed and told; here it is refused ("only 0 came back"), and an empty quantity frees nothing there. One must give way: a ruling is needed before the join.
- **BILL-TAKEN-1, the sentence:** `amountCreditSentence(credits, back, creditable)` replaces `creditWithoutQuantityWords`; keep defect 1's rule about WHEN it is said. The review's question "How many came back?" comes from there.
- **BILL-TAKEN-1, the executor:** keep the call after `#lockCreditedInvoice` in `#issue` and the one in the review; its origin lock comes after both. Text conflicts with it: `line-position.ts`, `surface-composition.ts`, `document-generation.ts`, `apply/document-generation.ts`, `open-item-capability-executor.ts`, `line-stock-position-read.ts`, `charge-so-far.ts`, `line-stock.ts`, `document-posting-engines.ts`.
- **Reader:** 157 is `DOCGEN_LINE_LINK_SURFACE_READER` on BATCH-258 (73b99c129). `document-generation.ts` and `reader-rungs.ts` merge without a conflict; both names then stand in `SURFACE_READER_RUNGS`, and `rungTable` throws at load, so 157 itself is loud. SILENT is any other free number up to 162: 158, 159 and 160 are free among the surface readers, and an older runtime (162) would accept the release. Take the next free after the promised 165. BILL-TAKEN-1's surface 156 is of the silent kind.
- **BATCH-258, text conflicts:** `app-server.ts`, `component-registry.ts`, `record-additions.ts` (its `goodsBack` box beside `returnCredit`: keep both, also in `ADDITION_BOXES`, `carried` and `savedRecordAdditions`), `ai-draft.ts`, `ai-draft-kinds.ts`, `index.ts`, `learn-tour.test.ts`, `package.json`, `reachability-producers.ts`, `ci.yml`. Shards 214, 216, 221, 230, 250 and 251 are filled there too: look at their time.
- **MERGE-RECORDS-1:** the press locks order, invoices, then reads the customer FOR SHARE; a merge takes the customer first. A deadlock is retried and the customer is compared again, so no wrong record; a two-connection test is owed there.

## Not verified
Anything on a database: the locks in a forced order, the clicked journey, the controls red, the gates' counts. BILL-TAKEN-1 was read at 641c4e07e only where the two meet. The merges' other files were not reviewed. No real model drafted the box.
