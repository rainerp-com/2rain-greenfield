YOUR ID: EXCEL-OUT-1
EVERY LIST, REPORT AND DOWNLOAD AS A REAL EXCEL FILE. No design needed.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

STANDS TODAY: our own writer packages/runtime/src/xlsx-writer.ts, used by nobody; every download is CSV (apps/web/src/surface-runtime.ts: list, report, a press, tax report; the link in component-registry.ts). No package is needed and none is added.
BUILD: wherever something can be downloaded as CSV it can also be had as Excel, through the one writer and one place in the code.
- Numbers are numbers with their decimals, dates are dates (company's zone), yes/no and choices in the words of the page, IDs and codes with leading zeros stay text; money with its currency; a report's groups and totals in place, the title, day and filter said on top or on a second sheet.
- A text that begins with = + - or @ never becomes a formula. The same for CSV if it is not so yet.
- The same rows, rights and marks as the page; no hidden column; an export is written down where exports are.
- As many rows as CSV allows today; say the limit in words. Measure time and memory for the largest.
PROOF: read each file back with our own reader (packages/runtime/src/file-table.mjs) and compare types and values, made-up type included; one download by click. Say in the record how a person can check it in Excel itself, which you cannot.
