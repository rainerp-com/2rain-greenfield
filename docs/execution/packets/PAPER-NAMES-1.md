# PAPER-NAMES-1 — A printed paper shows the name of a linked record

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394
Lane 2026-12-26, `packet/PAPER-NAMES-1` from `packet/BATCH-276` 8ad8ed8eb. Critical: migration `0349_paper_names` (rights of a printed file). Reader rung `LINKED_NAME_SURFACE_READER` 257. Trades: a distributor's packing slip, a repair shop's work order. Design read: REVISE at 714973f11, answered below. Code read: ACCEPT at d3e0b756e, its difference ACCEPT at 4eb1be503; the two small points it asked for are built in after it. First written as 0346; renumbered when BATCH-276 took 0346 and 0347, and its closed list starts from the last text of 0347.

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
6. Who opens a paper, its bundle or its signatures is asked for every record and field on it. Without the right to the client the Signatures section tells neither paper, signer nor time. An exchange, which warned "is not signed" there, now says that there is a paper you may not open, so the page does not say whether it is signed (`signature_places_kept_back` gives the place alone).
7. A customer link names each such field to the approver by its own words ("Client · Name"), and each needs its disclosure right.
8. **An issued bill** (it drew a number at Issue) prints linked fields, and follows its own links and the second ones, as they stood at Issue, from the change documents. If that document is missing, the paper is refused in words. A quote, slip, order, work order, contract and a carried-in bill have no such moment and print today's words.
9. 200 lines with 200 parts: 6 reads of linked records, 2.5 s. A record's own table prints 300 lines (100 before); 301 are refused with the count.
10. An old paper opens after a design took the list away, for those who may read the type by the design it was made with; not where some role saw only a part of those records.
11. Templates without `via` keep their bytes, sources and reader. `via` is closed in the real sign-in, in the worker and in the database.

## The design read, answered
- **B1:** 51 stored numbers are no longer offered on any type, through a link or as an own field; a template that prints one already still opens. Found by the pages' `reference`, and by the shipped types' own `..._id` names, because 9 are declared nowhere (an item's preferred supplier).
- **B2:** the first link goes through the same history. **B3:** `document_sources_held` (0301) stated again with `linkedNames`.
- **Build in:** own table to 300 lines; an unprintable letter named by place, line and character, only to who may read it; a tick counts in 0349; a missing Issue document; a removed choice in words; both labels of one field; more than eight second links in groups; an address prints (it was refused at first).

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
- The six types with a shared name stand in SQL and in `SHARED_NAME_FIELDS`; no test compares the two. A mark for names held only in another company is enough for the gateway and not for the database: such a paper is refused, not shown.
- After a later design took the linked list away, a customer still reads the paper but can no longer sign it. An imported template may still print a stored number as an own field. A whole number of a linked record can be chosen ("Asked line · Quantity"). An old paper whose list is gone is judged by the roles of its own design.
- A type all companies share cannot link to one company's record: the compiler refuses it (unit test), so that case cannot arise.
- From the read: a rename written before an Issue and committed after it counts as earlier; labels and choices print with today's words on an old bill; "On credit hold" can be chosen and the approver reads it; the drafter's new sentence stands in the middle of the older one.

## Controls (`test/evidence/PAPER-NAMES-1.expected-red.json`, 11)
Red for the declared reason and restored: `paper-names-` other-company, place-unsaid (3 tests), shared-right, opened-unasked, unaccounted, whole-shared-record, amounts-printed, closed-for-staff, undisclosed, signature-told, signature-hidden-field. B2 (old words of the first link) was seen red with a control that was not kept.
Run again because they moved to 0349, red and restored: `sh-open-in-database` (with BATCH-276's repair) and `role-choices-paper-asks-every-source` (it still changed 0301, whose text 0349 states again; it would have survived).
Older ones that follow restated text to 0349 or to moved lines: BATCH-266, BATCH-268 (2), BATCH-271, BUDGET-CHARTS-1, DOC-GRANTS-1, DOCS-1 (3), DRAFTER-COVERAGE-S1, JOB-GAPS-276, MADE-PLAN-1, PAPERS-LINKED-1 (5), PARTS-BY-SECTION-1, SELL-HOME-1, SIGNED-MOVE-1 (5), SMALL-GAPS-275, X14-CUSTOMER-LINKS-S1. `validate` only. Edited older tests: `document-template-draft` (own stored-number fields became an invoice date and a line number, by the ruling of B1), `line-host`, `g16-linked-reads-s2`, `company-rule-pins`.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
Every red was looked at; what could not run here is named.
- **Unit:** all parts at 4eb1be503 but part 2 (1146, 1220, 1694, 1450 tests); then, with BATCH-276 424e902443 in, part 2, every test file changed since and every one that reads a changed file: 130 files, 2,823, 0 red. The parts were not all run again after that join. `bill-at-cap-drafts` alone, 1 (it counts what it gets done in 45 s).
- **Compiler** 241, 1 skipped. **Integration** 481 of 485, 2 skipped; the 2 of `document-pdf` ran into the renderer's time limit on the busy machine and are green alone (6). **Walkthroughs** 9 files; three hit the 90 s limit of one compile the same way and are green alone (56, 58, 90). **Compile budget** 5, 0 red.
- **Architecture:** it found one red of this packet: `linked-names` said itself what an always-true filter is; the predicate kernel is asked now. That file is green since; the other files were run before that repair, 45 files, `preflight` 11 and `record-claim-fidelity` once more at the end. Not possible here: `dependency-boundaries` (real Docker) and two of `test-lock-observability` (they need a user that is not root).
- **PostgreSQL,** each file by itself: `paper-names` 18, `-issued` 3, `-clicks` 1 (browser), `linked-paper` 12, `-signed` 6, `-clicks` 1, `batch-273-signed` 6, `contract-draft` 4, `-sign-browser` 1, `-signatures` 28, `customer-link-browser` 1, `-days` 10, `-decisions` 30, `-uploads` 1, `-views` 1 (513 s, 509 s on the batch without this packet; its limit is 600), `customer-statements` 11, `document-attachments` 24, `-email-kinds` 8, `-email-reminders` 9, `-emails` 13, `-templates` 9, `role-choices-files` 9, `shared-names` 9, `-owner-built` 4, `-role` 1, `signature-slot-rollback` 1, `-consent-floor` 10 (26 minutes here against its own limit of 25: cut off twice, green with the limit raised outside the branch), `signed-move` 10, `-approval` 4, `staff-closed-go-live-notice` 1, `staff-finished-goods-closed` 1, `staff-open-kinds` 1, `staff-owner-document-grants` 1. `paper-names`, `-issued` and the control `whole-shared-record` again after the kernel repair; `contract-*`, `batch-273-signed`, `customer-statements` and `customer-link-*` (but `-views`) ran at 4eb1be503, the rest with the join in.
- `migrations` 7, 3 red, the same 3 on the batch without this packet: the content of the schema picture is equal, but this machine sorts the two `attest_booking_approval` the other way round. The picture keeps the committed order.
- Types, ESLint and Prettier of the changed files, boundaries (1,833 files), app release, language coverage, `regen-shared --check`, `expected-red validate` (7,973): green. packet/BATCH-276 a474daf65d merges without a conflict (looked at, not joined).
- **Not run:** full CI, the older controls (text checked), other PostgreSQL files and browser specs.

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH; PAPER_NAMES_SHOW=/tmp/show node --import tsx --test test/postgres/paper-names-clicks.test.ts` (four minutes): the pages and both PDFs stand in /tmp/show.
2. By clicking: build Client, Slip with lines, a link from the slip to the client and from its lines to an item. Customize, Document templates, Slip: choose "Client · Name", and in the line table "Part · SKU". Approve, make live, open a slip, Files, Generate PDF.
3. Take the right to read clients from a role and press Generate PDF: it names the places and makes nothing; press again and they are empty.
