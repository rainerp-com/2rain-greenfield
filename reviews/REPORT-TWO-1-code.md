Verdict: ACCEPT
878bb123f937f7b7bd92c1ecfaf5054a6beaa86e

Read with git only, on top of batch 286 and MADE-COST-1, both left out. No test was run by this read.
Tests and speed are as the tests and the record state them. No musts.

**1. The eight rulings: all done as meant.**
Names, codes and IDs are told apart. Two records of one name stand as two rows and are never subtracted.
A place meets as a record, by name or by code. Empty meets empty only by ID or where the company says so. A
part of a side gives no difference. What has no mark stands in its own row with its share. Units are turned
only as the company wrote it.

**2. The function that tells more (0405): sound.**
- Compared with 0387 it has one more column and nothing else. Each mark asks the read right of its own
  kind, in this company, through the same check as the statements.
- Without the right it says "hidden", and the page "One that is not shown to you". That a mark exists is
  told only to who may already read that line, and it is needed: otherwise the line would seem unmarked.
- Security definer, search path, the gate asked first, PUBLIC revoked, one grant to the same login: as before.

**3. Figures, followed by hand.**
- Peat 500.00 - 300.00 = 200.00, 40.0 %. Oak 200.00 - 250.00 = -50.00, -25.0 %. Without a product
  50.00 - 182.04 = -132.04, -264.1 %. Total 750.00 - 732.04 = 17.96, 2.4 %: the income statement.
- A row on one side only is "Not there", never 0. A row without an answer to a figure makes the difference
  "Not known". The percent of 0 is not given; of a negative figure it goes by its size.
- Totals are added over all rows, before "only what differs", and their percent is worked out from them.
- "Differs by more than" compares the exact amounts. What is one-sided, unknown or in two units always stays.
- (b): both sides are parts of the same posted lines of the same days, so a journal taken back, a credit
  and a rounding line fall in the row of their mark or in "without". Closing a period or a year posts no
  line. Equal by reasoning in those cases; the test itself has a bank fee, a rounding and a stock difference.

**4. Opening a figure: sound.** It asks every right again and uses the same conditions and keys as the
figure. Its sum is over all its rows, not over the 50 shown. A figure that is kept does not open. Where a
side is only a part, the page says that not everything of it is shown.

**5. The two cures of main: yes, before the packet.** The files they change are the same on batch 286 as on
the commits they were made on, so both fit. Take with them the one-line type cure in
`test/postgres/time-sources.test.ts` (f11bef335); without it the type check of 3c41781a8 should fail.

**6. Load, rule zero, old reports.**
- The record gives 190 to 270 ms for 50,000 rows a side, and 1.5 to 1.7 s for the books on both sides (100,000
  lines read twice). 100,000 rows a side of a list were not measured. Each side is read once and grouped in
  the database, so about double is expected, and the time limit ends it with a sentence, never with a part.
- No page, type or field is named; the sources are the shared catalogue and the tests use made-up types.
- Without a second side a report takes the old way, with the same stored form and figures.

**Notes, none holds the packet.**
- a. A total with a currency on one side only (sold in CAD and USD, cost in CAD) says for the whole cell that
  they are not subtracted, though CAD stands on both. Nothing is wrong, but less is told than could be:
  subtract what stands on both and name the rest.
- b. Rows without a code are added into one row, which takes the first name among them. Every built-in type
  that has a code beside a name requires it, so no case was found today. Before a code may be left empty,
  let such a row say "without a code", or one record's name would stand on the sum of several.
- c. A report with ONE side does not tell somebody kept to their own records that they see a part. That is so
  for every such report on main, but the cure in 5 opens clocked time to it: worth one sentence, later.
- d. An old report over a list now shows a unit as the company wrote it ("Hours", not "HOURS"). The figures
  are the same; say it in the release note.
- e. Add to the books test when it is next touched: a journal taken back, a credit, a closed period.
- f. For the join: `link-set-later` ("only the listed doors mint a confirmation grant") is red because
  `own-equipment-step.ts` of MADE-COST-1 is not on its list. The join must read that file and enter it.
- g. Not run yet, says the record: the whole architecture suite, language coverage, hosted CI. Still due.
