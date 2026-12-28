Verdict: ACCEPT
f0e16f8bf026a9f2df7d037a64479daa25dfcb4d

Read: the merges `ad90eb3a46` and `f0e16f8bf0`, the test commit `b9e980d1db`, and the two sides against their base `9e079f1bc`. Git only; no test was run. No fault that blocks.

## What was checked
- **Nothing lost.** Every file both sides changed was counted line by line (`ci.yml` by its shard numbers). In the product code only `component-registry.ts` and `surface-runtime.ts` hold text that is neither side's, 5 places. `workflows.ts` differs from its side only in the reader number. Every other product file is one side's, or both sides' lines whole.
- **A drawing stays view-only.** For a drawn view the server loads no edit form and no row buttons (`surface-runtime.ts:3372`), and the page draws no table, no "Display" and no "Edit rows" (`component-registry.ts:10117-10124`, `:10416`, `:10436`). The frame, its walls, `drawings.ts` and the page's content policy are unchanged by the join. The table beside it keeps every tool and stays the table. `drawing-beside-screens.test.ts` asks all this of a type no code names, also with `typing=on` and one open row in the address.
- **Rights before showing.** The order a person groups by goes through the same check as any sort (`list-declaration.ts:344`), also for the rows a drawing gets. Row buttons ask the right first (`page-look.ts:412-454`).
- **Texts escaped** in every hand-joined line. The company's style link and the drawing's style sheet both stand.
- **Reader number.** The screens have 277 to 282, a workflow that proposes has 283; every number is in the table of readers once. No old 277 is left for the workflow.
- **Sandbox.** The screens start a checking process again when it does not say it has started. All three worker files say so, those for company code too.
- **Grants: no difference** from the list in the batch's record, "told to the owner". `0394_workflow_proposals.sql` is byte for byte the file from before the join, and no other SQL file changed. The worker: SELECT on six columns of `workflow_proposals`, on `workflow_waits` and `workflow_record_waits`, EXECUTE on 6 functions. The application: EXECUTE on 11. PUBLIC: nothing.
- **Tests.** No test file and no unit test entry of either side is missing; shards 1 to 847 each stand in `ci.yml` once. 75 to 70 messages is right: the catalogue holds 70, the five of the Approvals page went with it.
- **Rule zero.** Nothing in the join knows a page or a type.

## Take along
- A person groups the table and goes back to the drawing: the address keeps `group`, so the drawing gets its rows in that order, and the drawn view neither says so nor offers a reset. Either drop `group`, `column` and `typing` from the drawing's own address, or leave it.
- A drawing's frame and its page for a wall do not follow the company's colour (the record says so).

## Not checked
The golden pages and the four changed pins in `company-rule-pins.json` were not derived again; that is for GitHub's full run. The screens' own code was read only where it meets this batch.
