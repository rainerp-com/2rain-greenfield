# RUNNING-CHARGE — what a record has been charged so far

As built by RUNNING-CHARGE-2 (2026-12-22). It replaces the design written for RUNNING-CHARGE-1, which never reached main.

## The figure

`charge so far = billed + not yet billed`, before tax, as of the review instant.

- **Billed**: the charge lines that stand on an invoice, drafts included (`liveCoverage`).
- **Not yet billed**: every line Generate charges would still draft (`chargeSetOf`). One press drafts one closed period, so the reader follows the next presses too: `coverageAfter` gives the coverage a press would leave, and the same review runs against it until nothing is due (at most 60 periods; past that the row says so).

Generate and the reader call one function, `reviewChargeBinding` (`billing-generate.ts`). There is no second formula. Several price rules on one record type are added up as one Generate drafts them; if one rule cannot be billed, the row shows the reason and no figure.

## Where it is read

`charge-so-far.ts` reads a page of at most 25 records in one read-only snapshot, so both parts are of one moment. `billing_quote_terms_page` reads the page's prices with one check of the plan and grants; `billing_charges_page` reads what is already charged without Generate's lock. Inside a page each row's reads are made once (`charge-page.ts`); outside one, every read is made as before.

## Who sees it

A person who may read every price rule's quote, the invoice type and its lines, in that company. Otherwise the column and the panel are absent, never zero.

## Where it shows

- The record page of any record type a price rule drafts charges for. Nothing to switch on.
- A saved view with `chargeSoFar: true` (`saveListView`): one unsorted money column, surface reader rung 144.

## Not in the figure

The part of a period still running. Generate does not bill it, so it is not shown.
