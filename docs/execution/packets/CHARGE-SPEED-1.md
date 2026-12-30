# CHARGE-SPEED-1: what a record comes to so far, worked out fast (money: read only)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Packet class: Critical (money, read only; the shared read of one record by its ID is touched)

New functions of the database, logins, rights, tables, migrations: **none**. Nothing opens.
Which blocks make this: none new. Every list, page and paper that shows a charge reads the same engine, on any record type; a company sets up nothing.

## What was slow, and what changed
- One record of three lines asked 51 to 67 questions, a page of 20 stopped at its 2 seconds with 17 rows on "Open this record".
- **PostgreSQL compiled each statement first (JIT)**: off for this read alone, by a setting that ends with its transaction.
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
- **131 PostgreSQL files** that make or read charges: green. Those that ran before the last change of `datesCorrected` were not all run again.
- Unit files that load the changed code: green, two after a cure: the guard on change documents asked for a read that returns a constant (the query was changed, not the test), and one needs `ICU_TIMEZONE_FILES_DIR`. Types of both parts and eslint: clean.
- Controls, red and restored: `cs1-keys-of-its-own-row`, `cs1-invoices-of-its-own-record` (without it a page asked for a credit of 70.00 that belonged to another order).
- The made-up record type of RULE ZERO: orders, lines and pumps of the tests, which no code names.

## Not checked
- Four architecture tests that need a real Docker (`docker ps`) are red here, and on the old code too (one of `repository-hygiene`, three of `dependency-boundaries`). `test-lock-observability` was not run. No browser test, no run on GitHub.
- Generate itself was not timed.

## Decisions
- A page on a machine that is too slow: the first record is always worked out; of the others those that are not ready say "Open this record". Before, the first few were whole, one after the other.
- The new suite number postgres-866 is provisional.

## Test it yourself
1. Open a list of orders with several lines each that shows "Charge so far": every row has its amount.
2. Open one of them: the same amount. Press "Generate charges": the draft and what is billed come to it.
