YOUR ID: YEAR-SLIPS-1  (one paper for each row of a report)

A company adds this by choosing, in Customize, "a paper for each row" on a report of its own and a layout; it sees then a button that makes the papers; without it no report shows such a button.

BLOCKS-ROUND.md holds for you whole (its base does not); in BOOKS-PLAN.md "Rules for every piece" and the row YEAR-SLIPS-1. What is there: docs/execution/packets/BOOKS-CHECK-0.md on packet/BOOKS-CHECK-0, section YEAR-SLIPS-1: the figures are a report block already, the paper for each row is the missing block. Branch from origin/main b4d5630f7b. Provisional migration 0437, only if one is needed.

Build ONE general block: from any report with rows by a record (a supplier, a customer, a person, a made-up type), one paper for each row, drawn by the layout blocks that papers use today. The paper may take the row's figures, the fields of the row's record and the company's own. It never takes a value the maker may not see. Nothing in code names a slip, a form number, a year or a country.
- Figures and papers come from one reading: the sum of the papers equals the report's total, and the paper keeps the figures it was made with.
- Making them again after a change makes a second version that says so; it never silently replaces a paper already given out.
- A row below an amount the company sets can be left out, and the page says how many were.
- A field that is missing (an address, a number) is named before the papers are made.
- 2,000 rows work, without a limit of our own.
Done when: a made-up company pays 40 suppliers over two years; each payment counts in the year it was made; the sum of the papers equals the bank; the same block makes statements from a made-up type that has nothing to do with money.

First a design of at most 60 lines, commit line DESIGN READY YEAR-SLIPS-1; one read answers by a note. End with CODE FINAL YEAR-SLIPS-1. New functions and rights on top of the record, none taken as given. Open no pull request.
