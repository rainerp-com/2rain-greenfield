# OWNER-PURCHASE-2 — An owner buys an order that arrives in parts, checks and pays the bills and uses a supplier's credit by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51171528792
Base `packet/OWNER-DISTRIBUTION-1` `6eb7d0592`; its review round `c12649b26` (which brings migration 0219) merged once before the final gates. This packet adds no migration, no permission or grant, no Critical-list file, no workflow dispatched. Shard 203 is provisional. Round 254 merged `packet/BATCH-253` `3fe4ec9f6` and `claude/older-controls-254` `a970f63e3`.

**Exists (each step tried on the signed-in staff pages first).** An order with a supply plan, received in parts, each arrival at its own cost; "On order" on Stock by item is what is still to come (BUILDER-SUPPLY-REMAINDER-1). A bill against one arrival clears exactly its receipt (`bill_issue_exact_review`, 0181: supplier, order line, item, unit, whole unbilled quantity, price); the draft's page compares it with the receipt (`saved-charge-differences.ts`). A payment applied in parts. An open-item engine that can already post a lined supplier or customer credit (`open-item-posting.ts` role table).
**Missing.** No way in Customize to design a credit note; nothing on the page about an arrival already billed, nor about goods received at another price than ordered; two refusals without a reason; goods back to a supplier (gap 1).
**Slice.** One generic form, "New credit note", for a supplier's bill or a customer's invoice, and the assistant's same choice; the page sentences; one clicked journey over the whole cycle; every gap listed.

## Review round 1 (ACCEPT; the three asked fixes, all done)

- **Credit on an invoice recognized over months.** The form took the whole credit off revenue at once and left the remaining months. The form and the assistant now leave such an invoice type out, the form says why, and the shared builder refuses it (so approval does too).
- **Only one type of bill was counted.** The bill page now looks at every type of bill whose lines link to the arrival. A type it cannot count is named, or, when the person may not list it, said to be left out; then nothing is said about what is left to bill. Whether the person may read a list is asked first, so no denied read is written.
- **Nobody pressed Issue on the second bill.** The journey now does, reads the refusal, finds the books unchanged and goes back to the bill; it also designs a second type of bill and reads that the arrival is already billed.
- Small notes taken: 4 and 5 (the refusal page's words), a full sentence in `credit-against-the-wrong-direction`, part-paid and paid bills tested. Left as they are: 6 (the words for an undo below zero), 7 (two unissued drafts do not mention each other), 8 (two reads per other bill line; now at most 100 lines over all types), 9 (gap 4).

## Claims

1. `owner-clicks-part-purchase`: an automated test, acting as the owner in a real browser, from a blank company and by clicking only, ordered 10 at CAD 2.50, received 4 at CAD 2.50, read 6 still to come, received 6 at CAD 3.25, drafted a bill for 5 at CAD 3 and read on its page both differences, corrected and issued it (CAD 10), drafted a second bill for the same arrival, read that it is already billed, pressed Issue and was refused, drafted a bill of another type for it and read the same, issued a bill for the second arrival (CAD 19.50), paid that CAD 12 and CAD 7.50, and used a CAD 5 supplier credit on the first bill. The same hosting steps come first as in the purchase (install, invitation, storage drafting on); home and the invitation are opened by address. Request log one for one; debts exactly the two hosting steps.
2. After each arrival Stock by item and Inventory value show quantity, what is to come, value and average cost; at the end the value page (CAD 29.50), account 1200 and the stored movements are equal, payable is CAD 5, received-not-billed is 0.
3. A credit note posts against the one account its author chose (Expense or Other expense for a supplier; Revenue or Discounts given for a customer), never cash or a stock account; approval rebuilds the whole change; the assistant's draft is the form's change, member for member.
4. A bill's page names the other issued bills for the same arrival, of every type of bill, only from lists and records the person may read. What stays unbilled is said only when every type was counted. Nothing is posted from these sentences: the database's own check still decides.

## Gaps (none built; each needs an engine block, a migration or an owner ruling)

1. **Send goods back to a supplier at the cost they came in at.** A stock return can only mirror an issue (`document-posting-schema.ts`: every `return` names an `issueOperation`), and a received arrival is final. "Take stock · Moving average cost" would take them at the average (CAD 2.95, not 2.50) and book cost of sales, so the journey does not do it. **This part of the brief is not delivered.** Block: a return binding for a priced receipt that mirrors its movement, retires its received-not-billed credit or needs the bill voided first, and reopens the order line (posting kernel, migration).
2. **A price difference cannot be issued.** A bill at another price than the receipt is refused; the draft can only be corrected. Block: the variance account, reserved for the owner (ADR-0093 §3). The page says no account has been chosen.
3. **Part of an arrival cannot be billed**, nor one arrival on two bills: 0181 takes the whole unbilled quantity. Block: partial relief in the issue check (migration).
4. **A credit is not tied to goods, a bill line or tax.** Its amount is typed; it lowers an expense, not the stock's cost. For returned stock that is the wrong account: it is for an agreed reduction. Block: gap 1, then a credit that clears the return.
5. **The order page does not show received or left per line**; only the per-item total is shown. Same block as OWNER-DISTRIBUTION-1 gap 3.
6. **Pickers show only a line's own words**, so two arrivals with the same description cannot be told apart on a bill line; the journey words them differently (STAFF-PICKERS-1's topic).
7. A bill is typed by hand; no "bill this arrival" step fills it. On Edit a saved line's figures can change but its links (order line, arrival, product) are fixed, so a bill made for the wrong arrival is left unissued and typed again.
8. The differences show for a bill with one line, or for the selected line of several. The refused Issue page links back to the bill rather than repeating them: comparisons are read only inside a page's own read snapshot.
9. The credit's pages say "Review payment" and "Payment available"; Customize still says "Supplier payment" sections for payments only.

10. **A credit cannot reduce the months still to be recognized** from this form: it needs the "credits this invoice" link on the credit (`creditsInvoiceRelationId`, which exists for a posting drafted by itself). An invoice type that starts to be recognized over months after its credit type was made keeps that credit type.

## Controls (`OWNER-PURCHASE-2.expected-red.json`)

`billed-more-than-received-silent`, `credit-against-unchosen-account`, `credit-against-the-wrong-direction` (unit), `same-arrival-billed-twice-silent`, `part-purchase-request-beside-browser` (journey). Added in round 1: `credit-on-a-recognized-invoice`, `credit-form-offers-a-recognized-invoice`, `other-bill-type-not-counted` (unit and contract). The refused second Issue has no control of its own: 0181 refuses it twice over (closed receipt, then quantity), so removing one check changes nothing. "Goods sent back at the wrong cost" has no control because the step does not exist (gap 1); the journey asserts that a received arrival offers none and that no third stock movement was stored.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2; on the merge with batch 253)

- PostgreSQL: `owner-clicks-part-purchase` 1/1 (911 s beside other runs), `staff-receipt-payable` 1/1, `staff-stored-charge` 2/2, `staff-supplier-settlement` 1/1, `bank-receipt-ai-provider` 1/1, `staff-fresh-inflow` 3/3. One earlier journey run stopped at the new refused Issue: the refusal page was a bare fragment without an icon, so the browser asked for one that does not exist; it is now a whole page.
- Controls: all eight red and restored in this round. The two journey ones took a full journey each way.
- Unit files that touch these forms, the assistant's choices and the clicked helpers 201/201; contract `surface-runtime-contract`, integration `surface-data-binding`, `learn-tour` and `bill-differences` 281/281 on the final code. The whole unit suite was not run again.
- Architecture: every file run; `record-claim-fidelity` by itself (11/11). Six reds, the same six as before this round: four need a real docker (`docker ps failed`), two a lease the root user cannot write.
- `tsc --noEmit` (5120 MB) 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK.
- **Not verified:** full CI and hosted runners; the other clicked journeys (purchase, sale, distribution) after the merge; a customer credit clicked end to end; a recognized invoice on the live form (tested on the builder, the assistant and the rendered form); a type of bill the person may not list, through PostgreSQL (unit test only); a real model drafting a credit note; the database volume peak in CI (`LINEAGE_INSTALL_VOLUME` is used; not measured).

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-part-purchase.test.ts` (about 15 minutes): `ok 1` and the two hosting debts.
2. By hand: open a record, More, Customize, "New credit note"; choose a bill type and Expense; the preview says "Issuing a credit debits payables and credits Expense". Publish it, issue a credit, press Show open balances and use it on a bill.
3. Draft a second bill for an arrival that is already billed: its page says "Already billed on SB-000001: 4 EA of this receipt line. 0 EA left to bill." Press Issue: "Bill remains a draft".

## Decisions

- The credit note widens the settlement change (an account in place of cash, lines in place of one amount) instead of adding a change kind; the form is its own section so payments are unchanged.
- Two accounts per direction are offered, and none is preselected.
- Tax: a credit calculates none, as the bills it lowers; the form says so. No tax ruling is made.
- Existing tests edited because a form or choice was added beside the ones they count: `surface-runtime-contract` (3 to 4 and 4 to 5 forms, with new checks on the added one), `learn-tour` (one more submit button), `bank-receipt-selection` (finds the receipt choice among several). `staff-receipt-payable` gained three checks.
- Other refusals in `surface-runtime.ts` are still bare fragments; only this packet's page was made whole.
- Edits outside the topic: settlement drafting and its form (payments), `plain-refusals.ts` (one database refusal gets a sentence), the assistant's choice list. OWNER-DEPOSIT-1, AI-NEW-RECORD-1 and PRICE-FORMS-2 edit the same large files elsewhere.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "OWNER-PURCHASE-2", "base": "a970f63e3ff8cfeed98984dc830af63d17d9bdf6", "head": "a38408605cc2cc4e51307db4afd98354fa359710", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/app-server.ts", "apps/web/src/component-registry.ts", "apps/web/src/plain-refusals.ts", "apps/web/src/saved-charge-differences.ts", "apps/web/src/surface-runtime.ts", "apps/web/test/surface-runtime-contract.test.ts", "package.json", "packages/canonical-model/src/record-members.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/staff-charge-sources.ts", "packages/postgres-provider/src/staff-field-preview.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/OWNER-PURCHASE-2.expected-red.json", "test/helpers/owner-clicks-part-purchase.ts", "test/helpers/owner-clicks.ts", "test/helpers/reachability-producers.ts", "test/postgres/owner-clicks-part-purchase.test.ts", "test/postgres/staff-receipt-payable.test.ts", "test/unit/bank-receipt-selection.test.ts", "test/unit/bill-differences.test.ts", "test/unit/credit-note-draft.test.ts", "test/unit/learn-tour.test.ts"], "symbols": [{"path": "packages/canonical-model/src/record-members.ts", "name": "STAFF_CREDIT_ROLES"}, {"path": "packages/customization/src/linked-document-draft.ts", "name": "draftSettlement"}, {"path": "apps/web/src/saved-charge-differences.ts", "name": "savedChargeDifferences"}, {"path": "packages/postgres-provider/src/staff-charge-sources.ts", "name": "billTypesOfReceiptLine"}]}
```
