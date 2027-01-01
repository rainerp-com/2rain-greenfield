# SETTLEMENT-COMPANY-1

The exchange difference for a payment belongs to that company's papers. Taking it back can only use the date of the entry for those same papers.

Status: IN PROGRESS
CI tier: pull request
Base: PAYMENT-LINE-CLOCK-1 at e785307354. Critical review for money and rights.

## What could happen

The application table permits a matching record ID in another company. The settlement writer checked fresh rows and then looked up all rows with those IDs again to work out the shares. A second company's row could enter the calculation. The balance check also looked up a record without its company.

The settlement table has a stricter key. Within a tenant and environment only one settlement can exist for an application type and ID. The previous update already checked the company and source ID, so a different company's settlement alone could not complete a reversal. The earlier date lookup still included that row.

## Change

Migration 0542 keeps the fresh application rows in grant order and uses their stored amounts. It requires one company, one row for every distinct requested ID and the correct source and archive state. Both balances are read in that company. A reversal checks the application, both typed ends, the amount, currency and any entry's company before using its date. A preview checks all three types. The deferred check binds the settlement to the invocation's company and compares the sorted application IDs including repetitions.

This keeps 0541's clock check and the existing home-money path. There are no new login rights, exchange rules, tax choices or automatic actions. The private balance reader now requires a company. The existing settlement key and all historical records stay in place.

## Evidence

The currency settlement test exercises the dynamic storage reader with colliding line IDs inside a transaction that rolls back. A real three-bill payment supplies the date and the committed grant. The proof changes a copy of that grant so one line replaces another, then takes just one actual payment line back. Controls isolate the source, the company, a repeated ID, another company's balance and date, and the deferred comparison.

Local checks cover migration loading and the predecessor edits including prior control substitutions. PostgreSQL, controls, snapshots and independent review remain separate.
