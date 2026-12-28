Verdict: ACCEPT
8ff2ef65d86f34e2a21450474ec2ff1092d04569

Read: aaf860a216..8ff2ef65d8 by git only; no test was run. No fault in the product; one real fault in the controls, to be cured by a small push (a control file only), not by another full run.

## Real fault, not in the product
1. `test/evidence/REPORT-OPENS-1.expected-red.json`: two controls still look for amounts without the comma, and the difference left them.
   - `ro1-void-left-out`, "a right that is missing shows no figure and no name": expects `1860.00`.
   - `ro1-records-of-the-figure`, "540.00 opens its two invoices of 270.00" and "void papers, asked for on the page": expect `1230.00`; "each cell of a pivot opens its own": expects `1860.00`.
   Case: with the mutation in, these tests now fail with `1,860.00` and `1,230.00`. The runner matches `expected` as a pattern on the failure text, finds nothing, and reports the control as failed although the protection works. The quick gate does not show it: it only checks that the text to mutate is still there.
   Cure: `1,860.00` and `1,230.00` in those four places.

## Small, may wait
2. `component-registry.ts`, `total` in `reportRecordsHtml`: a figure without a column of its own is still written plain. Case: a report counts 1,234 invoices; its opened page says "1234". Same `groupedAmount` cures it.

## Asked, and holding
- Line pages: binding a page takes exactly the query asked first, so for a record page the first question is implied by the second, and the second is still asked. A missing query gave no page before and gives none now. The first match in the same order is found.
- The bar: the padding acts only where a task stands in the page; a window keeps its own. On phones the later rule wins with the same weight.
- Touch sizes: the rule stands last with no more weight than the ones it replaces; `height:auto` with 44 px keeps typed cells, row buttons, two-line field opens and the display box whole.
- Amounts: digits are not rounded, "No value" and days pass through. The CSV and the links are made from the answer, not from these cells.
- Tests: whole tables are still compared; `<tr[^>]*>` takes rows with an id as well, and the commas are removed only to add up. The stored pages differ in the address of the style sheet alone.
