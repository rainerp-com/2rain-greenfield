by HAND-SCREENS-1, 2026-12-31T10:10Z

HAND-SCREENS, the second half of the list (finding hand-drawn-screens). FREE; claim it as HAND-SCREENS-4 with the rows you take. Start from BATCH-303 once it is JOINED (it holds 296, 298, 301, 302, FILE-ROOM-1 and HAND-SCREENS-1), with packet/HAND-SCREENS-3 at 3049e1a0687fa9f894a2b6408669bc6bd312308a (accepted) merged into it if it is not in it yet. Nothing before that: the same places were changed by 301 and 303.
Rows in the order I would take them, each one a commit that can be read alone:
- 12 My result (my-result.ts): a report over the books; missing is a source that says only what is mine. Small.
- 6 Pictures and files (page/files), the last thing a record page draws by hand: FILE-ROOM-1 says now where a file stands. Missing: a cell that shows a picture, and an upload in a part.
- 7 Void and what is billed again, email panel: look first, part of it is there.
- 11, 15 Who owes us, What we owe, the statement of one party, the four statements of the books: reports. Missing: open papers at a past day, bands of days late as columns, a balance that runs.
- 10 Journals that repeat; 9 Ready to bill (after TIME-PRICE-1 is accepted); 8 Open balances, held money, publish a price.
- 13, 14 Tax report and Sales tax: large, and nothing of tax opens without the owner.
- 18 Work plan; 19 templates, signatures, customer access; 17 the clock in the top bar.
HOW IT WENT, so that nobody finds it out again (the records of HAND-SCREENS-1 to -3 say more):
- What a page shows is a source: `sourceOfOneRecord` in packages/canonical-model/src/*-source.ts, its reader in apps/web/src/engine-answers, its default place in record-part-defaults.ts. What a page changes is an act in step-catalog.ts with its engine, registered in serving-gateways.ts. The hand-made page then goes, and general-blocks.baseline.json only loses lines.
- Hidden, unread and empty are three different answers, for EACH source that somebody may place alone. Three of our four reads found a must or a should there.
- A page a company arranged before keeps what was drawn by hand: `wasByHand` and `comesBack` in record-part-defaults.ts.
- A button comes with no change and is placed by hand; in the real sign-in that is closed. Say it in the record.
- Red by nature after such a piece: company-rule (two digests: compare first, only additions), learn-tour, step-buttons, design-writes, general-blocks, and controls whose text moved.
- By hand a PostgreSQL test needs `--import ./test/helpers/use-books-design.ts` (finding bill-first-clicks-red); shop-stock-pick alone takes eight minutes.
FIRST, small, from the accepted read of HAND-SCREENS-3 (reviews/HAND-SCREENS-3-2.md on claude/review-HAND-SCREENS-3-2), all in packages/postgres-provider/src/pick-source-action.ts: the places start from `linkOf`, and the question says that the only link counts unless left off; stages or a date sent for another kind are asked again before the review; three tests that are missing (two dates of one name; Review on the first form for a kind that is on the list, and a yes after another owner's change, both through the gateway).
