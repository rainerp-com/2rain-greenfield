# CHARGE-SPEED-1: what a record comes to so far, worked out fast (money: read only). Last round, tests only: every amount worked out by hand was right, so the program is unchanged

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Packet class: Critical (money, read only; the shared read of one record by its ID is touched)

New functions of the database, logins, rights, tables, migrations: **none**. Nothing opens.
Which blocks make this: none new. Every list, page and paper that shows a charge reads the same engine, on any record type; a company sets up nothing.

## What was slow, and what changed
- One record of three lines asked 51 to 67 questions, a page of 20 stopped at its 2 seconds with 17 rows on "Open this record".
- **PostgreSQL compiled each statement first (JIT)**: off by a setting that ends with its transaction, so other reads of the same page view have it too. Speed only, no figure.
- **Each record asked for itself**: the records of a page and their lines are now rows of one page (`charge-page.ts`), so records, names, stages, drafts, credits, invoices and stored charges are asked in sets (`pageSetRead`). Each row is handed its own keys alone.
- **Rows drifted apart**, so one thing was asked several times: a row that is behind now goes first, and those further on wait and ask together (30 December; `charge-fast.test.ts` was red without it).
- **Code and database waited for each other**: the next group of up to 25 lines asks while the one before is worked out (30 December).
- No limit is raised, no reason dropped, nothing remembered beyond the one read. Generate judges by itself; its reads have the same statements in sets.

## Before and after
A cloud machine of 4 cores, PostgreSQL 16, 20 orders of 3 lines, the same database for both; each measured twice, by turns.

| | before | after |
|---|---|---|
| one record of three lines | 800 to 1,100 ms, 51 to 63 questions | 190 to 260 ms, 40 to 44 questions |
| a page of 20 | stopped at its 2 s, 17 of 20 "Open this record", 162 questions | whole in 1.93 to 1.98 s, about 100 questions |

- **The margin of the page is thin here.** Of six pages with the real limit five were whole; the first after the start said "Open this record" on 4 rows. This machine is about a quarter slower than the one of 29 December (one record on the old code: 800 against 610 to 680 ms); the code as it was paused took 2.1 to 2.3 s here and 1.66 to 1.84 s there. The new code was not measured there.
- **What is left is in the database**: the live answer of the bookings (`booking_live_answer`, about 0.7 s of the page) and the price plan read anew for each line (`billing_projection`, about 0.4 s). Both need a migration, so neither is touched. That is the next step if the page must be safely inside.

## Checked
- **Old beside new, on one database**: 80 answers (20 orders, each plain, due, finished, any stage) letter by letter the same. And, by a check that is not in the tree, the old code was asked beside the new on every charge read in the new test and ten existing files: 396 single answers and 472 rows of pages (agreed prices, moved dates, credits, pauses, charges let go, drafts): no difference. The page rows are mostly of the new test and `ready-to-bill`.
- **`charge-speed.test.ts`** (new): ten orders of every kind (out, drafted, agreed price, hand-over put right, invoice made by hand, credited, down, cancelled, not handed over, nine lines, no line) on one page, each by itself, and with nothing asked together: the same text, four ways. Nine lines ask no more questions than three. It holds no time: it says it.
- **Amounts by hand (last round, 30 December)**, beside each order: total, billed and unbilled of all ten orders and the ten more of the page of 20 (2,700.00, 5,300.00, 5,400.00, 900.00, 8,100.00, 0.00, and the called-off one in words), four ways. The 70.00 typed by hand is told on its own order alone. The page's time put out at 17 or more points within a page: the first order is whole, any other is whole or says "Open this record", never a part.
- **`charge-speed-kinds.test.ts`** (new, same suite 866), each page also one by one and with nothing asked together: one of three units back (3,800.00), rooms by the calendar month (450.00; with a unit 1,800.00), a pump and a hose let as one line (once 1,500.00, not twice), a taxed invoice (3,000.00 billed, not the 3,420.00 on the paper), a page in USD (120.00, 320.00), an order in USD under CAD prices (words, no amount), a second company with its own price (660.00, 990.00).
- **Who sees only their own records**: Customize refuses this for a role on any type that is priced or booked, so no company can have such a page; the test holds that refusal. Behind it, the test puts the rule into the release's list of queries as if it were there: their own orders have their amounts, the others have no amount.
- **131 PostgreSQL files** that make or read charges: green. Those that ran before the last change of `datesCorrected` were not all run again.
- Unit files that load the changed code: green, two after a cure: the guard on change documents asked for a read that returns a constant (the query was changed, not the test), and one needs `ICU_TIMEZONE_FILES_DIR`. Types of both parts and eslint: clean.
- Controls, red and restored: `cs1-keys-of-its-own-row`, `cs1-invoices-of-its-own-record` (without it a page asked for a credit of 70.00 that belonged to another order; run again, one more test is red by it), and new `cs1-no-part-of-an-order` and `cs1-own-records-on-a-page` (its other reads refuse the amount too, so there only the words differ).
- The made-up record type of RULE ZERO: orders, lines and pumps of the tests, which no code names.

## Not checked
- **Found, not changed**: asked with the ID of another company's order, a page of orders with lines says 0.00 for it, names nothing of it, and does not say "not found" (a record without lines is refused). The code before this packet reads the lines by company in the same way. No page asks so: its records come from a list of one company. The test holds that no amount and no name is told.
- "A package" is read as two booked things on one line with one price: there is no package price in the program. "A part return" is some units of an order back, the others out. A booked line itself comes back whole.
- A credit over invoices of two orders, minimum days, extended time and lost units are still on no page of these tests.
- Four architecture tests that need a real Docker (`docker ps`) are red here, and on the old code too (one of `repository-hygiene`, three of `dependency-boundaries`). `test-lock-observability` was not run. No browser test, no run on GitHub.
- Generate itself was not timed.

## Decisions
- A page on a machine that is too slow: the first record is always worked out; of the others those that are not ready say "Open this record". Before, the first few were whole, one after the other.
- The suite number postgres-866 is provisional; both new files stand in it.

## Test it yourself
1. Open a list of orders with several lines each that shows "Charge so far": every row has its amount.
2. Open one of them: the same amount. Press "Generate charges": the draft and what is billed come to it.
