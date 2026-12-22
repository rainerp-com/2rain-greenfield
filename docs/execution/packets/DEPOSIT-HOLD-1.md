# DEPOSIT-HOLD-1 — Hold a customer's money against a record

Status: IN PROGRESS (first slice pushed; gates not yet complete)

## What exists, what is missing, the slice (20 lines)

- A customer receipt is a receivable credit: Dr undeposited funds / Cr receivable (`linked-document-draft.ts`, `draftCustomerReceipt`). Its unapplied balance is the customer's credit.
- The core's apply caps every move at the smaller balance, for one company, customer and currency (`open-item-capability-executor.ts`, `#apply`). Apply and unapply write **no journal**.
- A refund is a receivable debit crediting cash. Its own issue takes its whole amount from one posted credit in one step (`openItem.issueApply/v2`, `customer-credit-refund.ts`).
- The writer admits only `receivable` and `payable` control legs from open items (`0210_posting_rule_step.sql`). `customer_deposits` is a control role, so no existing path can post it. `other_current_liability` is ratified, not a control role, already admitted as a counter, and in the starter chart (2500).
- Missing: a way to move a receipt's money to a liability for a named record, and back.
- **Slice built:** the refund block takes one more choice, "hold it for a <record type>". The hold is the refund's document with a required "Held for" link, crediting `other_current_liability` instead of cash. No new posting path, migration, permission or grant.
- Release: release the applied amount on the receipt, then void the hold (exact mirror). The credit is free again to refund or apply, all or part. Any remainder can be held again.
- **Alternative, not built:** the receipt itself posts Dr funds / Cr `customer_deposits` and applying it to an invoice posts Dr deposits / Cr receivable. One step for staff and a protected control account, but applications would write journals, the ledger writer would admit a new control role, and statements and ageing must leave deposits out. That needs a migration and an ADR-0093 ruling.
