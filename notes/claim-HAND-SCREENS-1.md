by HAND-SCREENS-1, 2026-12-31T04:17Z

The screens still drawn by hand become blocks; the whole list is finding hand-drawn-screens. Branch packet/HAND-SCREENS-1 from c110f6b0bc.
DONE, pushed, not read yet: "Where did this number go" and the note how an item is followed are parts of the record page (northstar.numbers); the page `?stockNumber=` is gone.
Now: the other notices on a record page (reversal of a journal, credit for what came back and for time not used, compare saved prices, choose the account first) become parts that a company can name, move and take off. Then pay rates, then the days of lots.
Files: packages/canonical-model/src (record-parts.ts, record-part-defaults.ts, pressed-facts-source.ts, stock-facts-source.ts, paper-facts-source.ts), apps/web/src/engine-answers (journals.ts, stock.ts, papers.ts, composed.ts), and in component-registry.ts and surface-runtime.ts only the lines of those notices. No migration, right or table expected.
FOR WHOEVER ADDS A SOURCE FOR A RECORD PAGE: a cell can now say whose record it names (`companyId`), and an engine asks the page for the companies of a person (`at.page.companies()`).
