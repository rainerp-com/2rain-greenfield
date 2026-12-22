# DEPOSIT-HOLD-1 — Hold a customer's money against a record

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)

## What exists, what is missing, the slice

- A customer receipt is a receivable credit: Dr undeposited funds / Cr receivable (`linked-document-draft.ts`, `draftCustomerReceipt`). Its unapplied balance is the customer's credit.
- The core caps every application at the smaller balance, for one company, customer and currency (`open-item-capability-executor.ts`, `#apply`). Apply and unapply write **no journal**.
- A refund is a receivable debit crediting cash. Its own issue takes its whole amount from one posted credit in one step (`openItem.issueApply/v2`, `customer-credit-refund.ts`).
- The journal writer admits only `receivable` and `payable` control legs from open items (`0210_posting_rule_step.sql`), so no existing path can post the control role `customer_deposits`. `other_current_liability` is ratified (ADR-0093), is not a control role, was already an admitted counter and is in the starter chart (2500).
- Missing: a way to move received money to a liability for a named record, and back.
- **Built:** the refund block takes one more choice, "Hold it for a <record type>". A hold is the refund's document with a required "Held for" link, crediting `other_current_liability` instead of cash. No new posting path, migration, reader rung, permission or grant.
- **Not built, the alternative:** the receipt itself posts Dr funds / Cr `customer_deposits`, and applying it to an invoice posts Dr deposits / Cr receivable. That is one step for staff on a protected account. But applications would write journals, the writer would admit another control role, and statements and ageing would have to leave deposits out: a migration and an ADR-0093 ruling.

## Claims

1. **Set up:** in Customize the owner picks a posted customer credit, the record type it is held for, names and a number prefix. The AI drafter drafts the same change (`customerCreditHold`) through the same builder, preview and review. No new AI exception.
2. **Take:** issue a receipt, then issue a hold from it. The books show Dr receivable / Cr the liability. A hold cannot exceed what the receipt has left.
3. **Give back or use:** on the receipt open "Show held amounts" and release, then void the hold. The credit can then be refunded or applied to an invoice, in parts. Any rest can be held again.
4. **The record page** shows each hold and the sum still held, and says to release it before closing or cancelling. It equals the liability account at every step of the test.
5. A receipt used in several ways (held, invoiced, refunded) now shows its applied amounts. Before, the page refused to list them once two application types were used.

## Controls (`test/evidence/DEPOSIT-HOLD-1.expected-red.json`)

`held-money-is-not-income`, `hold-needs-received-money`, `hold-draws-on-posted-credit`, `record-counts-live-holds-only` (unit); `held-more-than-received`, `held-from-another-customer`, `funded-hold-not-voided` (PostgreSQL).
Another company's credit in the same combined issue is refused by the unchanged engine and tested in `open-item-issue-apply.test.ts` ("another company"); no new control.

## Gates

@@GATES@@

## Test it yourself

1. Customize, on a record page: "New customer refund". Under "What to do with the credit" choose "Hold it for a ...". Preview, save, send for review, approve.
2. Books: have one active account of kind Other current liability. With two, choose one in the account map; until then a hold is refused by name.
3. Issue a CAD 300 customer receipt. Create a hold for CAD 300, choose the customer and the record, issue it and pick the receipt. The record page says CAD 300.00 is still held.
4. On the receipt: "Show held amounts", Release, confirm. On the hold: Void. The record says nothing is held. Apply CAD 80.05 to an invoice and refund or hold the rest.

Or run `node --import tsx --test test/postgres/staff-held-money.test.ts` (sandbox recipe in the brief).

## Decisions

- Account: `other_current_liability`, because `customer_deposits` cannot post without a migration. A person can still post to it by manual journal; the control role would prevent that.
- No tax or income choice was made: a hold is untaxed like the receipt, and income arises only from the invoice.
- `staff-refund-draft.test.ts`: the "exposed the change" pattern skipped nothing real but matched the label "Dispatch orders". It now excludes only "dispatch" and ignores case.
- Edits near other topics: the receipt's payment form (`surface-runtime.ts`, `surface-contract.ts`) and `open-item-role.ts` (the posted-credit rule now covers holds).

## Follow-ups

- Release and void are two confirmations. Between them the books still show the liability and the hold is open; the record says "Released, not voided yet". One combined step needs a new binding.
- The record shows held and given back. What was later applied or returned is shown on the receipt, not split per record: Customize refuses totals over posted money documents.
- Closing or cancelling a record with held money warns on its page; it is not refused.
- A hold may name a record of a different customer; the money stays its own customer's.
- An owner-by-clicking journey, and a supplier-side mirror (money we leave with others).
