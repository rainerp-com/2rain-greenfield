# RUNNING-CHARGE — what a record has been charged so far

As built by RUNNING-CHARGE-2 (2026-12-22). It replaces the design written for RUNNING-CHARGE-1, which never reached main.

## The figure

`charge so far = billed + not yet billed`, before tax, as of the review instant.

- **Billed**: the charge lines that stand on an invoice, drafts included (`liveCoverage`).
- **Not yet billed**: every line Generate charges would still draft (`chargeSetOf`). One press drafts one closed period, so the reader follows the next presses too: `coverageAfter` gives the coverage a press would leave, and the same review runs against it until nothing is due (at most 60 periods a record; past that the row says so).

Generate and the reader call one function, `reviewChargeBinding` (`billing-generate.ts`). There is no second formula. Several price rules on one record type are added up as one Generate drafts them; if one rule cannot be billed, the row shows the reason and no figure.

## Where it is read

`charge-so-far.ts` reads a page of at most 25 records in one read-only snapshot, so both parts are of one moment. `billing_quote_terms_page` reads the page's prices with one check of the plan and grants; `billing_charges_page` reads what is already charged without Generate's lock. Inside a page each row's reads are made once (`charge-page.ts`); outside one, every read is made as before.

## Who sees it

A person who may make every read the figure rests on, in that company: each price rule's quote, the billed record, a parent it takes values from and the bookings it bills by; the invoice type and its lines. All are asked before any is made, so looking records no denied read. Otherwise the column and the panel are absent, never zero.

## Where it shows

- The record page of any record type a price rule drafts charges for. Nothing to switch on.
- A saved view with `chargeSoFar: true` (`saveListView`): one unsorted money column, surface reader rung 144.

## How much work one page may do

Every row's first 3 unbilled periods, then 120 more for the page, one row at a time in the page's order. A row that finds none left says "Open this record to see its charge"; it never shows the part worked out by then. A record's own page can always follow its 60. Between two periods the server serves other requests.

## Not in the figure

The part of a period still running. Generate does not bill it, so it is not shown. A price rule billed once, when the service ends, says that beside 0.00 until then.
