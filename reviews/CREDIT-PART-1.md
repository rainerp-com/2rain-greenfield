Verdict: REVISE
54e7ccbdd0d132ab1d920c4cb75bb9ddf1f5a495

Read only: nothing was run. Scope: the packet's own commits and the hand changes in its merges (only ci.yml, package.json lists and reachability producers). One blocking defect. The rest of the money path holds up by reading.

## Blocking

**B1. An invoice already credited with a typed credit note can be credited in full a second time, and nothing says so.**
- Where: `db/migrations/0231_open_item_credit_lines.sql:62-76`. `prior` walks only `credits->'creditors'`, that is, types that declare `credits`. A typed "New credit note" against Revenue or Discounts (OWNER-PURCHASE-2), and every credit made before this packet, is not looked at. `creditUse` (`apps/web/src/surface-runtime.ts:9330`) does not mention it either.
- Scenario: invoice CAD 100 (lines 35 and 65). A typed credit of CAD 100 against Revenue is issued and used on it, so it owes 0. Later someone issues a line credit for 35 + 65. 0231 finds no earlier credit and posts Revenue 100 / Receivable 100 again. The review says only "The invoice owes nothing now, so the whole credit stays the customer's: refund it or use it on another invoice." The refund block then pays CAD 100 out: 200 credited on a 100 invoice that was never paid.
- It contradicts the brief ("never more than was billed less what was already credited"), the form's own sentence (`apps/web/src/component-registry.ts:3044`: "less what earlier credits took") and, for a reader, claim 2's title "Never too much". The record does not list the gap.
- Fix expected: read the invoice's live applications whose source is another posted customer credit note (not a payment, a deposit or other money received). Name each in the Issue review with its number and amount, before Confirm, under the person's own read rights; if one exists that they may not see, say that without its details. A typed credit names no line and may have been meant for another invoice, so a warning is enough; a refusal is right only when the line credits plus these exceed the invoice's total, and then the words must say how to go on. Make the review and the post use the same fact, so a typed credit applied between Review and Confirm is not missed. Correct the form's sentence and claim 2. Add a PostgreSQL case (typed credit used, then line credit) and one control that removes the check. A typed credit that was never used on the invoice cannot be tied to it: say so in the record.

## Fix in the same round (not blocking)

1. **"The invoice owes nothing now" can be false** (`surface-runtime.ts:9326-9331`). The sentence is shown whenever the invoice is not among the choices. It is also left out when its label is the same as another's, or when its number or balance is not readable by this person. The credit is then posted, the invoice is not lowered and the person is told it is paid. Show this sentence only when the balance was read as zero; otherwise use the `apart` words.
2. **Billing the same work again is not explained.** A credited line does not become billable again: the claim on the order line, slip line or hours is released only by voiding the invoice. That is a safe default, but neither the page nor the record says it. Say it in both.
3. **Wrong words** (`open-item-capability-executor.ts:136`, raised at 0231:120). When the invoice's entry has several accounts for the role, the credit is refused with "The invoice has no entry in the books". The refusal is right, the reason is not. Give it its own sentence.
4. **An account retired since the invoice** passes the review and is refused only at Confirm (`ledger.accountInactive`). Refuse it at the review, naming the account.
5. **Cases claimed but not tested.** Add the cheap ones, list the others: void a credit, credit the same line again, then void that and the invoice; a credit larger than a part-paid invoice still owes; closed books and another currency; an invoice with a deposit already applied; two people pressing the held deposit at once.

## Tests and controls
- All seven controls remove the protection they name, and each `original` occurs once (counted). `credit-above-what-is-left` and `credit-forgets-an-earlier-credit` change the same line, 0231:107, in different ways; that is fine. No control exists for the lock, as the record says.
- I found no older test or control weakened. The `.sort()` in `three-in-one-together` was already ruled. The rental and distribution journeys no longer press the separate Release and Void buttons; the record relies on `staff-held-money` for those. I did not check that in detail: confirm it in one line.
- **Time:** sandbox figures are `credit-invoice-lines` 287 s, `held-money-one-step` 362 s, `three-in-one-fleet` 385 s, `-together` 329 s, `-distribution` 300 s, `-repair` 278 s (several beside other runs). GitHub runners are often slower, so these can pass 300 s there. Split the two new files to under 200 s each; do not raise a limit. The headers of the grown journeys (230 to 270 s) are now below their measurements.

## Holds up by reading
- Two people at once, the same line twice, a draft beside an issued credit, a voided credit: customer lock first, then the records in id order, then the sum. Amounts are typed per line in one scale, so there is no quantity rounding here.
- The credit takes the accounts of the invoice's own entry, in its company and currency, also after the account map changed. Voiding a credit mirrors its own entry. An invoice with a live credit cannot be voided, also in a race.
- Tax is refused by the form, by the drafter and by the compiler, in either order. No owner ruling was taken.
- Deposit press: one transaction without partial commits; another customer's or currency's document, or more than is held or owed, is refused; a second press adds nothing.
- Each step of a combined press runs the ordinary operation with its own permission decision, confirmation, grant and receipt. I found no right gained.
- 0231 against the last definitions after batch 253: the two older functions are renamed and called, so no clause is lost. No grant is widened, the search path is pinned, nothing is SECURITY DEFINER.

## Join notes
- **Migration number.** BATCH-254 already uses 0231 to 0236 (seen on `packet/RETURN-PART-2`, which starts from it), and BILL-TAKEN-1 and MONEY-TO-BANK-1 also ship a 0231. ROUND-254 says others take 0247 and up: renumber there. This migration wraps by renaming, so any later redefinition of `open_item_post_facts` or `open_item_post_plan` must land before it, or it silently replaces the wrapper and the credit limit with it. Compare the final definitions after the join.
- **BILL-TAKEN-1:** same files `open-item-capability-executor.ts`, `surface-runtime.ts`, `component-registry.ts`, `linked-document-draft.ts`. Its refusal says "Void that bill"; a credit does not free a slip line either. When Unit and quantity join, limit the credited quantity as well as the amount.
- **HOURS-TO-BILL-1:** also takes reader rung 145, so one must move. Credited hours stay billed. "Invoiced from this record" (`record-invoiced-read.ts`) leaves out void invoices but does not look at credits, so it still shows the full amount after a credit: say so or subtract it.
- **MONEY-TO-BANK-1:** its rebuild in `matchesLinkedDocument` reads the change set by position (`[item, posting, application, , invoice]`) and infers "bank" from the account role. This packet's line credits put two more links into the credit note's list and rebuild it through `byLine` (`linked-document-draft.ts:2321`). Keep both branches and re-run both rebuild tests. It adds `cashAccount` to the Issue arguments next to this packet's joined prepare; no combined press may drop it. It also edits `semantic-operation-gateway.ts`.
- **RETURN-PART-2** (its branch holds only BATCH-254 so far): after a return of billed goods, offer a credit draft with Invoice, Invoice line and amounts filled in. Offering posts nothing. It must show B1's warning, and must not promise that the goods can be billed again if they are sent again.

## Not verified
No test, control or migration was run. Statements, ageing and the customer's balance were judged only from the credit being an ordinary open item, not by a figure on a page. GitHub timings.
