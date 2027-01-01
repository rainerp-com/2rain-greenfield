# PAYMENT-LINE-CLOCK-1

When somebody is clocked in on one of the lines of a payment, that payment stays on the paper. Nothing in a batch comes off until the clock stops. Another line, a credit note or a second company can still go on. The person taking off the payment learns no name from the refusal.

Status: IN PROGRESS
CI tier: pull request
Base: BATCH-313 at 71568058e0. Critical review for money and rights.

## Reachability and scope

Customize permits time entries on a company record type the owner made. Turning it into an application of money removes generic updates but keeps the page, read and update permissions that make it a block host. A receipt application and its time entries compiled together in the synthetic fixture. Taking a payment off a paper archived the application directly. It did not pass through the clock check on an ordinary archive.

The application binding picks the line table and record type. Tenant, environment, the source's company and the exact line IDs constrain the read and locks. An ambiguous source stops. The update also matches the source. Live amounts and both ends are checked in that company. The record key includes the company, so two companies can have different lines with the same ID. Two record types can do so too.

## The decision before commit

Time entry takes a shared lock on the record before starting a clock. The application rows are locked for update in sorted order before the archive. While those locks are held, the ordinary settlement writer checks the release and the consumed grant. Migration 0541 keeps that check for every unapply even if no second currency is set up. The existing grant records the request's source and all its application IDs. The release supplies the exact application type. The existing lookup checks the source, archive and transaction that wrote each row. The rows must belong to a single company.

The writer then uses the private clock check from 0525 for that company, type and list. A refusal rolls back the whole operation. In home money the writer returns before any currency calculation. Applying money without a currency setup keeps the earlier path. No stored grant, release format, function signature, login or permission changes. No new tax or currency treatment.

## Evidence

The PostgreSQL open-items fixture uses a home-currency company, two lines, a credit of another type and a payment in a second company with matching line IDs. It checks the stored amounts at both ends after refusal, the unrelated lines and retry after clock-out. The two controls remove the private clock check or the company condition on the line read.

The earlier funded-hold control now removes the refusal that explains the amount already applied as well as the state, applied field and ledger checks. The explanation alone was stopping the attempted void after the other checks were removed. The proof still requires the funded refusal and a full balance owed afterwards.

Local checks cover compilation of the combined synthetic design, both exact function edits, all 540 migration files, formatting and lint. At e785307354 the open-items file passed in 53128849010 and both new control jobs passed in 53128852399. The widened funded-hold control requires its own run.
