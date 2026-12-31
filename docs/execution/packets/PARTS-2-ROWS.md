# PARTS-2-ROWS: which company has a part

Status: BUILDING
CI tier: pull request

## For the brothers (the signatures; a change of one is written here)
Migration `0498_part_rows.sql` (the stream has no gaps, so 0503 cannot stand here; the join numbers it) and `packages/postgres-provider/src/part-rows.ts`.
- `partsOf(client, things)`: acts, reads, pages, boxes, conditions in one list, one statement. What is not in the answer is of no part with a width.
- `readPartStates(client, companies, parts, thing?)`: `.of(company, part)` gives `state` (`there`, `ending`, `away`), `seen`, `chosen`; a gap in the answer throws. `.seen` is one text to compare behind the fence.
- `item_followed(company, items, day)` (SQL) and `thingAnswers(client, company, question, things, day)`: one row for each item. `answer` NULL: no row was ever written. `carried` false as well: the field answers.
- Door 1 `partsGoLive` (wired beside `beginCreditLimits`), door 2 `addPartRow`, door 3 `thingMade`; `aloneWithParts` for who counts before an ending.
- `under_way(t, e, company)`.
- The design's entry in `partsAway` that door 1 reads (for slice 5): `partId`, `label`, `width`, `boxes`, and `acts`, `finishes`, `reads`, `pages`, `stops`, `open`, `answers: {question, is}`. The approved member it reads (for slice 6): `{kind: "declareEnginePart", part, companies: [{company, state: "begun" | "chosen"}]}`, and these are ALL companies that have the part from then on.
