# CHARGE-SPEED-1: what a record comes to so far, worked out fast (money: read only)

Status: STOP (paused by the owner's order of 29 December; unfinished)
CI tier: pull request
Which blocks: none new; every list, page and paper that shows a charge reads the same engine. No migration, no grant.

- **Measured** (cloud machine, 4 cores, PostgreSQL 16, 20 orders of 3 lines; before, then now): one record 610 to 680 ms, now 142 to 158; a page of 20 stopped at 2.3 s with 16 of 20 "Open this record", now 1.66 to 1.84 s with none; statements of one record 51, now 40.
- **Where the time went**: PostgreSQL compiled the statements first (JIT): `billing_quote_terms_for` 350 ms, now 25; `booking_owner_page` 167, now 46. And each record of a page asked everything for itself.
- **Written**: JIT off for this read alone; the records of a page and their lines are rows of one page (`charge-page.ts`: nested rows, `pageSetRead`, `readEach`, `pageWait`), so gets, names, stages, drafts, credits, void lines and stored charges are asked in sets; `PAGE_MS` is not raised.
- **Checked**: 80 single answers (20 records, each plain, due, finished, any stage) equal the old code's to the byte: open, returned, drafted, issued, one agreed price. Types of `tsconfig.types-postgres.json` clean before the merge of the note. `generate-next-prices-lines` was green on the OLD code only.
- **Not tested**: every test file on the new code; the cells of the page of 20 against the single ones; moved dates, credits, pauses, cancelled records; Generate, which shares the changed reads of `billing-credited.ts`, `billing-corrected.ts`, `billing-generate.ts`; statements against the number of lines; `price-of-time.ts`, which uses `readPageRows` too; eslint; the types of the rest. Nothing is known to be red.
- **Seen, not cured**: rows drift apart, so a page asks the bookings 12 times where 4 would do, the prices 6 times where 2 would; the page's margin is thin. About 0.65 s of it is work in code.
- **Next**: (1) cure the drift; (2) `test/postgres/charge-speed.test.ts` on a made-up type: old way (`askingAlone`) beside new, letter by letter, for all kinds the brief names, a page of 20 with its time, statements for 3 and 6 lines; (3) controls: a row of another record, company or right in a set; (4) the gates and the charge, several-units, hire-corrections, price-of-time tests; (5) delete the two tools below.
- **Tools, to delete before CODE FINAL**: `test/zz-scratch-build.ts` makes the 20 orders and keeps the database open (`OUT=<file>`); `test/zz-scratch-probe.ts` measures it (`WORLD=<file> PGPORT_X=<port>`, `DUMP=<file>` writes the answers, `TRACE=0` names who asks).
