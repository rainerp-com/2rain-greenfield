# CHARGE-SPEED-1: what a record comes to so far, worked out fast (money: read only)

Status: WORK IN PROGRESS (taken over 30 December; the code is frozen, its tests are running)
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
