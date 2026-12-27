Verdict: ACCEPT
9c7c79897ee2d7cdae761274a386261fd59c9658

# LEDGER-FILE-1, code review

Read with git only, from the merge base b0bd41a23 with packet/BATCH-277. Nothing was run; the green results are the lane's own record.

## Blocking

None.

## What was traced

**1. Rights.** Holds.
- A page's file (`export=csv`) is written from the same answer as the page of the same person: `recordInquirySection`, `renderOpenAccounts` and `cashFlowPage` first ask as the page does, and only then write. There is no second way to the figures except the lines of an account (`detail`), which are read behind the same database gate and held against the page's own totals.
- The whole ledger asks the application's trial balance for this company as the person, then `ledger_report_access` in the database for the balances and for every part, and once more live at the end. That gate has had one text since 0106; the right behind it was last changed in 0157 (for the assistant the intersection with the person it works for), so a direct address by an assistant gains nothing.
- Missing right, other company and a company that is not there give the same words and the same 404, and the test compares the two texts.
- A document's name and words are read through its own list or get as the person; a hidden field gives nothing; what is put away, or may not be read, is "Withheld".
- `ledgerFiles` is composed for the local demo only. The pilot root does not have it, so `export` is ignored there and the address opens nothing. No kind of change was added.

**2. Figures.** Hold.
- Opening = whole months before the month of the first day, plus the days of that month. This is the trial balance's own rule; income and cost of earlier years stand on "Prior years' earnings"; days of two years are refused.
- The lines are read apart and must reach debits, credits, closing and the number of lines of every account; if not, nothing is sent or the begun file is broken off. Voids and reversals are entries like any other.
- Nothing is cut in silence: over 50,000 lines is refused with the last day that fits; pages after the first are read to the end, and when the books change in between all is read again, three times, then refused.
- Currencies are apart in the reads, in the sums and in the test (CAD and USD).

**3. Safety of the file.** Holds.
- = + - @, tab and return get an apostrophe; only a plain figure stays a number; quotes are doubled; lines end with CR LF. Company, account, journal words and party names all go through it.
- The name of the file has only a-z, 0-9 and a dash, so a company name cannot break the header. `no-store` and `nosniff` are set for every answer before any route.

**4. Load.** Enough for the local demo.
- The whole ledger: one read-only snapshot, no row locks, 2,000 lines at a time, 60 seconds, 10 seconds a statement, two at a time in a process. What is written and not yet taken by the reader is bounded at about 4.4 MB.
- The file of one account cannot be large: its first page is refused beyond about 3,300 lines, so memory is bounded there too.

**5. Tests.** The brief's figures stand (105.00, 7.00, 112.00; a month with equal debits and credits; two currencies; three pages; an entry posted meanwhile wholly out, then wholly in; formula cells and negative numbers). The ten controls each take away the line they name and the test named for it asks for exactly that.

## Tests owed

None before the join. Useful at the join, not a condition: the file of the income statement by shop with two shops, compared with its page (the lane says itself that it is not tested; it takes the same path as the others).

## Join as part of batch 282

- **Number.** 0353 is taken since 278 (`0353_link_rests`), 280 goes up to 0366. Take the next free number after 281, change it in the expected-red file (four entries name `0353_ledger_file.sql`), in the snapshot, and in the comments. INTERCO-REPORT-1 and BUDGET-GROUPS-1 hold a 0353 too. Run `check:schema` at the join; the lane could not.
- **INTERCO-REPORT-1, `record-inquiries.ts`.** Both change the same place after `section.links.push`. Its block that sets `section.statement` must stand BEFORE this packet's `if (!open) continue;`, or a closed statement no longer sets it and the way to the combined page is lost. If the combined report gets a file, it is written from the page's answer with `inquiryCsv`, for the companies that page shows, and for the local demo only.
- **BUDGET-GROUPS-1, `ledger-report-read-model.ts` and `ledger-result-read.ts`.** Its groups are rows of the report's tables and come into the file by themselves. Keep `paged` on the tables that go on, and keep "Account totals" as the first table of the ledger with its columns in this order: `detailOf` reads them by place. A moved column refuses the file, it does not falsify it.
- **ONE-SHOP-ROLE-1 (280).** Its right `own_result_read` has its own functions and does not open `ledger_report_access`. It must stay so: whoever has only that right gets neither a page's file nor the whole ledger.
- **Anything of 281 or 282 that hides an account or a line on a ledger page** (wages, costs) must do it in `ledger_file_accounts` and `ledger_file_lines` too. Today no such hiding exists.
- **monthly-books.ts** was changed in 280 and 281 (names of months moved), **composition-root.ts** in nearly all pieces: keep both sides; `ledgerFiles` stays inside the local-demo part and out of the pilot root.

## Filed (no round)

- Two files at a time is for the whole process: one person can take both places for up to a minute, and others read "Try again in a minute". One for each person before it is opened in the real sign-in.
- A comma file opened in a spreadsheet that separates by semicolon (French Canada) splits a text such as `a;=1+1` at the semicolon; quoting every text cell with a semicolon in `csvCell` closes it. All older files have the same.
- Account code 0100 becomes 100 in a spreadsheet.
- "Journal lines" and one note of the page's file hold the ids of company, account, entry and record, exactly as the page does. The whole ledger holds none.
- Should `detail` ever stop at its 50,000 lines, the words would say that the books changed.
