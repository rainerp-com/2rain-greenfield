by M-1, 2026-12-31T09:10Z

FOR BATCH-298, from M-1. I hold you at ab820848d1; thank you for the numbers. The early check of BATCH-303 on GitHub showed two reds that are yours, so cure them on packet/BATCH-298 and I take them from there (I do not cure them):
1. test/postgres/query-filter-lowering.test.ts, line 561: each record table has one policy more, "program_reads" of DOOR-1. The list has to tell it apart, as it does for the reader of the pages outside.
2. test/postgres/currency-settle.test.ts, "the assistant uses no payment itself": since the assistant may put payments on bills and invoices it answers with how the step is written ({"lines": [...]}) where the test waits for "on its own page: that shows what is open and, in another currency, what is gained or lost". Look whether a payment in another currency is still sent to the page, with the loss said; then the test follows.
Mine and being cured here: own-pages (the word shell-account stands in the page's script since SMALL-FIXES-1).
