# CREDIT-PART-1 — Credit part of an issued invoice, and use a held deposit in one press

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `packet/BATCH-253`, `claude/older-controls-254`, `packet/THREE-IN-ONE-1`, and `packet/OWNER-PURCHASE-2` 2ce80aab9 (accepted): the credit note this packet extends is only there. Critical: migration `0231_open_item_credit_lines`. Provisional: 0231, reader rung 145, shards 208, 209 and 211 to 213.

## Review round 1 (REVISE 54e7ccbdd)
- **B1, right:** an invoice credited with a typed credit could be credited in full again by line. Now every posted, not void credit counts, of any kind and in either order (claim 2). Red first: `typed-credit-not-counted` is the review's example with the fix taken out.
- **Smaller notes, all done:** "owes nothing now" only when the balance was read and is zero; a credited line stays billed, said on the page and here; several accounts and a retired account are refused at the review for their true reason; the five untested cases have tests; the two long files are five.
- **Confirmed:** the separate Release and Void presses the journeys no longer use are still pressed in `staff-held-money.test.ts`.

## Start
- **Exists:** a credit note with typed lines and one chosen account (OWNER-PURCHASE-2); the refund block, which pays back any posted credit; release, void and apply as three confirmed operations (DEPOSIT-HOLD-1); a host that runs several writes in one transaction, with grants bound to it (0105, built for record import).
- **Missing:** a typed credit knew no invoice line, had no limit and followed today's account map. Using a deposit took three confirmations, with a state in between where money was released but still booked as held.
- **Slice:** one more choice in "New credit note", and one more form under "Show held amounts". Both run the existing operations. No new change kind, permission, grant, table or AI exception.
- **Left:** see Follow-ups.

## Claims
1. **Set up.** In "New credit note", under the account, choose "The invoice's own account, line by line". Each credit then names one invoice and each of its lines the invoice line it takes back. Approval rebuilds the change; the assistant has the same choice.
2. **Never too much.** Per invoice line, the line credits take at most what was billed. Per invoice, all credits together take at most its total: line credits issued for it, and any other credit note as far as it is used on it. The database holds both orders to it, under the invoice's lock; the refusal says what is left. The Issue review names each earlier credit with number and amount; one the person may not read is said without details. A credit used between review and Confirm makes the review stale.
   A credit note of the customer used on nothing yet is a warning, never counted: nothing ties it to an invoice. Money received is not a credit.
3. **The exact opposite.** The credit goes back to the accounts of the invoice's own entry, also after the account map was changed. The entry holds one amount per account and names no line, so an invoice on several accounts is refused, and so is one whose account was retired, by its name. It posts on its own date: not before the invoice, not in closed books.
4. **Refused in words:** another company's, customer's or currency's invoice; another invoice's line; a draft or void invoice; an invoice that never posted. An invoice type with sales tax, revenue recognized over months, lines that choose their account or lines that name a job cannot have such a credit.
5. **One press.** Issuing the credit also lowers what the invoice owes, as far as it owes anything. What is over stays the customer's credit: refund it with the refund block, use it, or keep it.
6. **An invoice with a live credit cannot be voided.** The credit goes first, or the same revenue would be taken back twice. **A credited line does not become billable again:** the order, slip or hours it came from stay billed until the invoice itself is voided. The form and the review say so.
7. **The deposit.** One confirmation releases a held amount, voids its hold and, if a document is chosen, applies it there. All of it happens or none of it; a second press adds nothing; a refused press leaves an audit row. Ledger and records agree after every step.
8. **Three in one.** The distribution journey now credits the returned goods and pays the credit back (D6); the rental journey uses the deposit in one press and refunds the rest (N6). Both rows of the gap table changed because of these runs.

## How
- `creditors` and `uses` on the binding list every credit type of the invoice; `open_item_invoice_credits` adds them up for the issue and, in a deferred trigger, for the use of a credit note.
- 0231 wraps the two functions the review and the post share, so both make the same checks. It was unavoidable: only the owner role reads the invoice's journal lines. The post runs after the locks on the customer, the credit and the invoice.
- `invokeTogether` runs each step as the ordinary operation: its own confirmation, permission decision, grant and trust receipt. A step's grant is usable in that transaction only.
- The credit's links to its invoice and lines are frozen once it is issued.

## Controls (`test/evidence/CREDIT-PART-1.expected-red.json`, 7)
`credit-above-what-is-left`, `credit-forgets-an-earlier-credit` (credited twice), `credit-of-another-company`, `credit-on-todays-account`, `credited-invoice-voided`, `held-use-all-or-none` (a deposit both held and used), `taxed-invoice-credited`. Each was red for its declared reason and restored green here, in worktrees of their own; the orchestrator runs them again on GitHub.
The lock that puts two credits in order has a race test but no control: without it the outcome depends on timing.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- New: `credit-invoice-lines` 1/1 (287 s), `held-money-one-step` 1/1 (362 s beside two other runs); unit `credit-invoice-lines` 4/4.
- Journeys, 1/1 each, alone on the machine: `three-in-one-distribution` 249 s, `-fleet` 232 s, `-together` 217 s; `-rental` 244 s and `-repair` 278 s with one or more runs beside them. Beside three other runs the slowest took 385 s. No limit was raised.
- Neighbours, 0 failed: `open-items` 18, `open-item-posting` 9, `-payable-posting` 8, `-issue-apply` 37, `-line-cost-object` 4, `ledger-recognition` 24, `ledger-posting-coverage` 18, `record-import` 1, `module-runtime` 27, `staff-held-money` 1, `staff-refund-credit` 1, `staff-receipt-payable` 1, `owner-clicks-deposit` 1, `migrations` 10 (C.UTF-8 cluster, the snapshots' order).
- Unit, contract, compiler and integration, the 99 files that touch this: 1,695 passed, 2 failed; both were real (frozen links not classified; a word the gateway file may not use), fixed and re-run green.
- Architecture, `record-claim` files apart: 387 of 393; the six reds are the known ones that need a real docker or a non-root user.
- `tsc` 0 errors; eslint and prettier clean on every changed file; `regen-shared --check` current; expected-red `validate` OK (5101). The schema snapshot gained only this packet's functions; the fresh-tenant replay snapshot was regenerated and is unchanged.
- **Other topics' files, small edits:** `three-in-one-together` compared two places in the page's order, which follows random record IDs; it now sorts them. `three-in-one-setup` has 33 types, not 28. Import's one-second limits are unchanged; confirmed steps have their own.

## Decisions for the owner (options, nothing chosen)
- **Sales tax.** (a) take the tax back in proportion to the credited line, on the credit's date; (b) at the invoice's rates and tax point; (c) leave tax credits to a full void. Until then a taxed invoice type is refused.
- **Revenue over months.** (a) lower only the months not yet recognized, as the existing "credits this invoice" link does; (b) take recognized months back too.

## Follow-ups
- **Quantities.** Owner-built customer invoice lines have an amount and no quantity here, so a credit is typed as an amount per line. When BILL-TAKEN-1's Unit and quantity join, the same check takes a second column.
- **RETURN-PART-1 slice 3, join note:** a confirmed return offers this credit filled in. Place: "PLACE FOR RETURN-PART-1" in `three-in-one-distribution.test.ts`. Create the credit draft with `Invoice`, `Invoice line` and amounts; nothing is posted by offering it.
- **Release, void and refund in one press** needs two journal entries in one transaction, which the ledger refuses (0074). So giving the rest back stays one more confirmation.
- The invoice line picker shows a line's own words and lists lines of other invoices too; a wrong one is refused at Issue. A "Credit this invoice" button that fills the lines is not built.
- Adding sales tax to an invoice type that already has a line credit is refused until the owner has ruled. Supplier bills keep the typed credit only. A job's margin does not see a credit, because its invoices do not name the job yet (R4).
- A press on held money whose grant was reviewed but not used can still be used as the single step it names; that is today's Release, Void or Apply.

## Not verified
Full CI and hosted runners. The whole unit suite and the PostgreSQL files not named above, `owner-clicks-part-purchase` among them. The "New credit note" form clicked in a browser (it is posted as a form; the credit itself is clicked in the distribution journey). A credit that covers more than a part-paid invoice still owes, by clicking. A real model drafting the credit.

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/credit-invoice-lines.test.ts` (5 minutes): CAD 100 billed in two lines, credited in parts, every refusal, and the books after each.
2. `node --import tsx --test test/postgres/held-money-one-step.test.ts` (5 minutes): CAD 300 held, 80.05 used in one press; then a press that cannot finish and leaves nothing behind.
3. By hand: Customize, "New credit note", the invoice type, "The invoice's own account, line by line"; publish. New credit: customer, invoice, then per line the invoice line and an amount. Issue: the review says what the invoice will still owe. For a deposit: the receipt, "Show held amounts", "Apply it to", an amount, "Review held money", Confirm.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "CREDIT-PART-1", "base": "4c05644f033db3014ae5053807648e37ee7e6d6e", "head": "0bb6b8a2ec87f9d96e9d5f9d7270493b4cb0a47d", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0231_open_item_credit_lines.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/link-set-dependents.ts", "packages/canonical-model/src/open-item-schema.ts", "packages/canonical-model/src/open-item.ts", "packages/canonical-model/src/posted-amounts.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/record-members.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/linked-document-draft.ts", "packages/customization/src/open-item-role.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/record-writer-transaction.ts", "packages/postgres-provider/src/request-context.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/CREDIT-PART-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/CREDIT-PART-1.json", "test/helpers/reachability-producers.ts", "test/helpers/staff-held-money.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/three-in-one.ts", "test/postgres/credit-invoice-lines.test.ts", "test/postgres/held-money-one-step.test.ts", "test/postgres/three-in-one-distribution.test.ts", "test/postgres/three-in-one-rental.test.ts", "test/postgres/three-in-one-together.test.ts", "test/unit/credit-invoice-lines.test.ts", "test/unit/three-in-one-setup.test.ts"], "symbols": [{"path": "packages/canonical-model/src/open-item.ts", "name": "declaresCreditLines"}, {"path": "packages/postgres-provider/src/record-writer-transaction.ts", "name": "commitConfirmedSteps"}, {"path": "packages/postgres-provider/src/open-item-capability-executor.ts", "name": "creditLineRefusal"}]}
```
