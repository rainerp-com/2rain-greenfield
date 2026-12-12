VERDICT: FIX
(The Fable reviewer returned this as its final report rather than writing the log; the orchestrator transcribed it.)
Range reviewed: 3ca361045..36234249f, the S2A slice on S1. Ran: form-fill-sheet unit 39/39, file-read-core architecture 4/4, and all 25 unit controls (exact kills, restored). The 3 PostgreSQL controls and the 6/6 PostgreSQL gate were read, not run.

Blocking:
1. The built app cannot start. packages/runtime/src/file-read.ts:24, postgres-provider/src/document-content.ts:19 and file-read-store.ts:27 import file-table.mjs by relative path. tsc emits no dist/.../file-table.mjs, and production-resolve.mjs redirects only .ts targets. The compiled file-read.js fails with ERR_MODULE_NOT_FOUND; composition-root.ts:56 imports it, so `pnpm build && pnpm start` dies. Fix: import through a package export, or copy the .mjs in the build. Add a production-start test that loads the compiled file-read.js.
2. A CSV thousands separator is read as a decimal point, with confidence "sure". file-table.mjs:394-401 and :416-426: "1,200" fills a quantity as 1.200, unflagged. Fix: treat a column as European only on unambiguous evidence, never when the sniffed separator is ','; ambiguous stays text. Add a test and a control.
3. The 120,000-character cap on provider text is not enforced. file-read.ts:606-608 and :622-624: skipped-sheet lines and sheet headers are unbudgeted, and sheet names are unbounded (file-table.mjs:783). A 1,000,000-character sheet name gives a 1,000,057-character text part. Fix: refuse sheet names over 31 characters as damaged, and make the cap a hard bound on the joined text. Add a test and a control.

Same round:
4. Row and column caps skip error cells and formulas with no saved value (file-table.mjs:909-911, :204-209). 20,000 #N/A rows pass. Clamp <col min> (:930-932).
5. A few-KB file expands to tens of MB in the web process: document-content.ts:335 SHEET_OUTPUT_MAX is 64 MiB, and there is no per-cell cap in cellValue (file-table.mjs:1013-1024). Cap a cell at 32,767 characters and lower the output cap to a few MiB, refused by name.

Low:
6. The tenant test at form-fill-sheet.test.ts:443 uses assert.rejects with no validator and random ids. Pin D0404 / FILL_STAGE_GONE.
7. A duplicated cell reference silently takes the last value (file-table.mjs:912-914). Refuse it as damaged.
8. &#0; and lone-surrogate references are accepted (file-table.mjs:452-459). Refuse them.
9. Record accuracy: the design note is cited but not on this branch; "no-network worker" is by construction only; the package.json:50 test:postgres aggregate stops at 76.

Holds: formulas are never evaluated, macros are refused, DTDs and unknown entities are refused, ZIP limits are checked before inflating, non-UTF-8 is refused by name, XLSX numbers and dates are exact, and the model's value is never used for a spreadsheet.

## Orchestrator ruling (2026-12-11)
FIX, one round. Items 1-8 each get a test and an expected-red control. Item 9 is a record correction. Then one confirm read.
The in-house Excel reader, instead of the design's pinned dependency, is accepted as a recorded decision.
Sequencing: the S1 seam-fix lane merges S1 into this branch. The S2A fix round starts after that lane ends. It is not launched now (usage line); the next orchestrator charters FILL-FROM-FILE-1-S2A-FIX.
