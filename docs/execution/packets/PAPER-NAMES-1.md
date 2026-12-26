# PAPER-NAMES-1 — A printed paper shows the name of a linked record

Status: BUILDING
CI tier: pending full
Lane 2026-12-26, `packet/PAPER-NAMES-1` from `packet/BATCH-276` 8ad8ed8eb. Critical: migration `0348_paper_names` (rights of a printed file). Reader rung `LINKED_NAME_SURFACE_READER` 256. Trades: a distributor's packing slip, a repair shop's work order. Design read: REVISE at 714973f11, answered below.

**The shipped order, shipment and invoice print no linked names** (orchestrator's ruling): they keep the customer and the item as a stored number, not as a link, and orders, slips and invoices are to be built from blocks. No second way was built for them. The slip and the work order are shown on types built from blocks.

## Start
- **Existed:** the template block with its form, drafter, import, approver's text, PDF and customer link; the question before a paper with parts left out; the check of who opens a kept paper; the change documents (0006, order by 0298); the number a bill draws at Issue (0076).
- **Missing:** a printed field was always the record's own, or its own line's.
- **Slice:** a header field, and a column of any table, may carry `via`: one or two links, each with the list it is read by.

## Claims
1. A slip with 3 of "Filter 10 inch", F-10, for Maple Farm, 12 Hill Road, out of an order for 6, prints 3 and not 6. A work order prints the machine's serial number and its site. Both clicked in a browser: designed, approved, live, made.
2. The choices are called as lists and forms call them ("Client · Name", "Asked line · Part · SKU"). Form, drafter, import and compiler offer and refuse the same.
3. **Rights.** Each link and each field is read by the maker's own list rights: names only, a tick, own records. A place they may not read is named in the question without a name or a number, stays "-" after a second press, and that paper is for use inside the company (it cannot be sent or signed).
4. Never through a link: money, any number with decimals, an item's prices and costs, a confidential field, another record's stored number, a list about one company of a record all share ("stock by item" tells the whole item). A field a role does not see, or a type it sees only its own records of, and a paper that prints it are refused together by the design.
5. A made paper keeps its bytes. The linked records are never compared again: renamed while the customer's link is open, the same paper is read and signed.
6. Who opens a paper, its bundle or its signatures is asked for every record and field on it. Without the right to the client the Signatures section tells neither paper, signer nor time.
7. A customer link names each such field to the approver by its own words ("Client · Name"), and each needs its disclosure right.
8. **An issued bill** (it drew a number at Issue) prints linked fields, and follows its own links and the second ones, as they stood at Issue, from the change documents. If that document is missing, the paper is refused in words. A quote, slip, order, work order, contract and a carried-in bill have no such moment and print today's words.
9. 200 lines with 200 parts: 6 reads of linked records, 2.5 s. A record's own table prints 300 lines (100 before); 301 are refused with the count.
10. An old paper opens after a design took the list away, for those who may read the type by the design it was made with; not where some role saw only a part of those records.
11. Templates without `via` keep their bytes, sources and reader. `via` is closed in the real sign-in, in the worker and in the database.

## The design read, answered
- **B1:** 51 stored numbers are no longer offered on any type, through a link or as an own field; a template that prints one already still opens. Found by the pages' `reference`, and by the shipped types' own `..._id` names, because 9 are declared nowhere (an item's preferred supplier).
- **B2:** the first link goes through the same history. **B3:** `document_sources_held` (0301) stated again with `linkedNames`.
- **Build in:** own table to 300 lines; an unprintable letter named by place, line and character, only to who may read it; a tick counts in 0348; a missing Issue document; a removed choice in words; both labels of one field; more than eight second links in groups; an address prints (it was refused at first).

## Decisions
- `recordIds` in a list request (at most 100) narrows what the person may read already; it opens nothing.
- An empty link and a hidden one both print "-"; only the question tells the maker which.
- Archived, as a merge leaves it: the link still names that record, so its name prints, as on the page.
- A table needs one column of its own.
- No Customize change makes "Set link" yet, so the test of B2 writes what that operation writes.
- Customer B's pins: targets, prompt, schema and words move, compared text by text; `diff`, the release and customer A do not. New: `names` in the offers, one line of links and one sentence in the prompt. Gone: the 51 stored numbers. The prompt's template part goes from 38,698 to 35,544 characters on the shipped application.

## Not built, listed
- A third link; amounts of linked records; choosing the printed label in the form; opening `via` in the real sign-in.
- The email of a paper with an empty place is refused by PAPERS-LINKED-1's rule for parts left out; not tested again here.

## Filed
- From the read: a rename written before an Issue and committed after it counts as earlier; labels and choices print with today's words on an old bill; "On credit hold" can be chosen and the approver reads it; the drafter's new sentence stands in the middle of the older one.

## Controls (`test/evidence/PAPER-NAMES-1.expected-red.json`, 9)
@@CONTROLS@@
Older ones that follow restated text to 0348 or to moved lines: BATCH-266, BATCH-268 (2), BATCH-271, BUDGET-CHARTS-1, DOC-GRANTS-1, DOCS-1 (3), DRAFTER-COVERAGE-S1, JOB-GAPS-276, MADE-PLAN-1, PAPERS-LINKED-1 (5), PARTS-BY-SECTION-1, SELL-HOME-1, SIGNED-MOVE-1 (5), SMALL-GAPS-275, X14-CUSTOMER-LINKS-S1. `validate` only.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
@@GATES@@

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH; PAPER_NAMES_SHOW=/tmp/show node --import tsx --test test/postgres/paper-names-clicks.test.ts` (four minutes): the pages and both PDFs stand in /tmp/show.
2. By clicking: build Client, Slip with lines, a link from the slip to the client and from its lines to an item. Customize, Document templates, Slip: choose "Client · Name", and in the line table "Part · SKU". Approve, make live, open a slip, Files, Generate PDF.
3. Take the right to read clients from a role and press Generate PDF: it names the places and makes nothing; press again and they are empty.
