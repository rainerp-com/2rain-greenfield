Verdict: REVISE
c48eef58841ef42fce99952627a4e141a8b47614

Design read of INTERCO-BILL-1, by reading only (`git show`, `diff`, `grep`); nothing was run. The branch already holds a first draft of the code (b0383774e, "not yet run on a database"). It was opened only to see how the design is meant; it is not a code review. File and line names below are of that commit.

The shape is right: an own press after the issue, a draft made by the bill's ordinary create, the person's present rights in both companies, one link, nothing posted. Four points block; each is a small cure. Everything else can be built now.

## Blocking, with the cure

**P1. "Once" does not hold after a draft was removed, and "make it again" does not work after a void.**
- a) The draft of 314.00 is removed in South, the bill is made again, and then somebody restores the first draft: an ordinary action, allowed on drafts. Two live bills of 314.00 stand for one invoice, and the first shows no link and no warning. The restore asks only `docgen_restore_raised` (module-runtime-interpreter.ts:13824), which knows nothing of `intercompany_bills`; the unique index holds one live link, not one live bill. Cure: in the database, a bill whose link was replaced cannot be restored while the later one stands, refused in words. Take the invoice's key there too, so that a restore and a new press at one moment cannot both pass.
- b) The design says a voided bill may be made again. The draft code asks `docgen_raised_over` (0362:175). That function finds archived records and stages reached by an ordinary move marked as cancelling; an open item has no ordinary moves (open-item.ts:1566), so a voided bill still counts as standing and the press answers "has its bill already". Cure: a bill is over when it is archived or in the type's own void state (`item.states.void`).
- Tests: remove, make again, restore the first: refused, one bill of 314.00. Issue, void, make again: a second draft, the old row kept. Two people at one moment: one bill.

**P2. Tax: it is still decided in three places.**
- a) Only a tax amount other than 0.00 is refused. An invoice where tax is set up and comes to 0.00 (exempt, or a rate of 0) goes through, and so does an invoice without tax where South is registered. Both are a treatment nobody has decided. Cure: refuse in words when the invoice carries any tax assessment, also of 0.00, or when either company has a sales tax registration that has not ended. INTERCO-STOCK-1 has the same rule: ask it in one shared function.
- b) The cells offered for copying leave out amounts and numbers, not tax. The line's tax code, the reason for an exemption, the taxes it exempts and the reason for another code are plain texts, so a design could copy the seller's treatment into the buyer's bill. Three other places already forbid at least the last one (`taxReasonFieldIds`: document-generation.ts:558, line-fill.ts, record-import.ts). Cure: no cell that `documentTaxes` names on either line type is offered or accepted, in Customize and in the compiler. The same for a cell that says a line's account: nothing of the seller's accounts is copied.

**P3. The preview must show the draft that stands, not the invoice it came from.** The review is built from the invoice's lines, after the bill was made and undone. What South's design fills in by itself, a starting value for a cell the invoice leaves empty for example, is written to the draft and never shown; the database compares only the amounts, supplier, currency and state. Cure: read the bill and its lines back inside the same transaction, show those, and bind the yes to them. Say in the same review what has already been credited or paid on the invoice: an invoice of 314.00 with 114.00 credited makes a bill of 314.00, and the person must know it before the yes. Test: one empty cell that starts from a linked record is shown.

**P4. Order of locks.** The design takes the invoice's key and row first and meets the published release and the buying company's row only later, inside the create. A publish holds the release and may then want the invoice table; the press holds the invoice and waits for the release: each waits for the other. ADR-0094 point 9 also puts the company before the header. Cure, before anything else in the transaction: the business write fence and policy epoch, then both company rows FOR SHARE, lower ID first (`ledger_company_live(least(..), true)`, as 0189 does), then the invoice's key, its row, and the bill. This also keeps both companies live until the end. Test: North bills South and South bills North at one moment; both finish.

## Asked for, and right as designed
- **A failure in South never touches the invoice.** It was issued before, in a press of its own; the draft is all or nothing and the invoice row is only read. Right, and better than making the bill inside the issue: nobody in South can stop North from billing.
- **Issue pressed twice, two at a time:** the invoice's key, then the live link. The second person sees the bill that stands.
- **Invoice voided before or after the bill is issued, credited, corrected:** named on both pages with the way out; nothing is undone by itself. A corrected invoice is a new one and makes its own bill; the old draft says "remove it".
- **Figures:** line for line, never a sum worked out again, so no cent can be lost; a bill type that calculates its own line amounts is not offered. The due date is copied as a date, and a date on the draft goes before South's own days to pay. By hand: 200.00 + 114.00 = 314.00 on both sides; after a credit of 114.00 in the shop only, 200.00 against 314.00, so 114.00 is named.
- **Nothing is posted in South without a person's yes there**; the account of each line is chosen on the draft, as on every bill.
- **Rights:** nobody gets a right. Who may not read the invoice whole, or not make and read the bill, gets the same nothing as for an address that does not exist. The refusals in words come after that check. Naming a company's record needs the right to set the pair's accounts. No robot can name or make (a trigger), no door for the assistant beyond proposing the change in Customize, and the kind is on the list the real sign-in does not open.
- **No such bill type, or another design:** all companies of one owner share one published design. A bill type that asks for something the invoice does not say is refused by the name of the field, in Customize and in the compiler. Without the part nothing changes.
- **The STOP on the pair's accounts is right.** An invoice books on receivable and a bill on payable (0238:46), and 0226 refuses the pair's accounts on a paper. No posting rule may be made here.

## Not blocking, recommended
- **Who is told.** Today only somebody who may read both companies and happens to open one of the two pages. Add to "Our own companies" a list of the pairs that do not match, from the same reads and rights, and show the same panel where the bill is issued. A person who holds only South is told nothing: question 1 below.

## The lane may build at once
The part in Customize with its refusals (with P2b), naming the records, the two tables, the link and its check, the button, the comparison and its words, all tests with 314.00. P1 to P4 change the press, the review and one restore; no page or table has to be thrown away.

## Questions for the owner
1. A person who holds only South has a bill whose invoice North has withdrawn or credited. May the bill say so, without any figure or name beyond the supplier and the number already on it? Recommended: yes, because a supplier would say the same. Until then it says nothing and he can pay a bill that is no longer owed.
2. The pair's accounts. Recommended: no new posting rule now. "All companies together" can take out what the two linked papers still owe each other by reading the link: nothing is posted, and what does not agree gets its own line. Income against cost, and goods still in stock at a price above cost, wait for the accountant.
3. For the accountant: how sales tax between the owner's own companies is treated. Until then no bill is made where tax is set up, which for a registered company means every invoice.

## Filed (no round)
- A company without any books yet has no currency to compare with, so any currency passes.
- South may have typed the same bill by hand already; the review could name a live bill of that supplier with the same reference.
- A draft whose supplier was changed in South still counts as the bill of this invoice; the comparison does not name it.
- A customer merged into another loses the name "is South" until somebody says it again; it fails closed.

## Join notes
- INTERCO-REPORT-1: its record says invoices and bills of this piece book on the pair's accounts and are taken out. They are not: they stand on receivable and payable and count twice in "Together". Its page says so correctly; correct the record, and read `intercompany_bills` there if question 2 is answered as recommended.
- INTERCO-STOCK-1 does use the pair's accounts. Goods moved there at cost and also invoiced here are owed twice; it says so in its record, and both reviews should say it on the page.
- BILL-ACCOUNT-1, ASSET-LINES-1: the account of a line is never among the copied cells; one test on the joined tree.
- STAGE-BILLS-1: whatever restates `docgen_restore_raised` or adds another way to bring a bill back must keep P1a.
- Migration 0362 is also taken by INTERCO-STOCK-1 and STAGE-BILLS-1; the operation reader (268 in the draft) is provisional too.
