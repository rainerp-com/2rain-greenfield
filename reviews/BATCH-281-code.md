Verdict: ACCEPT
758b5dce0c4eb727a9a15f3307798b1504fe245e

Join review, the code half (everything outside `db/`). Read with git alone; no test was run here, so nothing below stands on a run of mine. The migrations are the other reviewer's.

## Blocking
None.

## Compared
**1. Where texts met.** Every first-parent merge from 1b6feca14's side to 758b5dce0, with `git show --remerge-diff`, all of `apps/` and `packages/`; and by script, for every piece and for batch 280, each line its side added that is not in the final tree. Every such line that I followed has its replacement; nothing of a side is lost in product code.
- **Conflicts settled by hand:** caf975f96, e05813b26, d7aa69275, b9cabd3a5, 250351239, 2c6064714, 43333b9a4, 07af7bbc8, 469a6d091, f61e6e482, a322adea8, 34ecbd3d1, f8bdb0a1b, the four TASKS merges, 08611f6a6 (279), ef0d3b110 and d1284d7be (280), 35da529c5 (ROLE-SHARED-1), 5316c1f4f (ROLE-SEND-1), 758b5dce0 (BLOCKS-ONLY-1, two records only). a322adea8 left a broken import in `document-editor.ts`; the next merge, f8bdb0a1b, mends it.
- **Role ticks:** `ROLE_TICK_PARTS` has makePapers, ownResult, prepareMonth and sendPapers, each with its own yes; `sendPapers` waits for `makePapers` too. The form, the worker's draft and the words of a loss all read it. `addParties` is offered nowhere.
- **`module-runtime-interpreter.ts`:** `rulesRead` is gone and only `ASK_RULE_READS` asks. The approved amount is asked in the change of a field, a link, the archive state, a step and an insert, also in a line that moves (278, 279) and in stage bills. The one new raw UPDATE since 277 moves a reservation and no amount.
- **`document-attachments.ts`:** taken-off files, cancelled asks, the 90-day link, papers by tick and sends by tick all stand.
- **Billing:** the fee that goes with its time (FEE-AT-28-1) stands beside the stopped charge and the reached price of 278 and 279. It is asked after the time, also for the lines of a record.
- **Gateways:** the routed gateway passes on all four new calls (records behind a report, line accounts twice, the press by a tick).

**2. Rights.** Each tick brings its own grants; no tick reads another.
- `prepareMonth` opens only the presses on its list and the company's own page, only for the company the press names. A press made inside another one, by an import, the assistant or an automation does not carry it, and a ceiling of a workflow stops it. It stays a DENY that only the operation gateway may act on.
- What a tick opens for a rule of a line is its own kind of question. A workflow needs it on both sides, and fields hidden from the role are taken out before the rule reads.
- Records behind a report figure: the report's whole authorization and narrowing first, then the right to read one record; else "hidden", without a count. Each record is then opened by the person's own read.
- Approvals tell "changed since" only where the amount itself may be read. The refusal of an approved amount names a figure only to who may read it. "What names this record" asks each list first and tells nothing of a closed one. An import finds linked records by the person's own reads.
- `own-result-doors`, with "own result" alone, opens no report by papers and nothing behind its figures.

**3. Cost of a change.** 278's cure (a85b140bd) stands whole: `linkReferencePaths` is made once for all links. No joined compile, apply, target or role code walks the whole design per part, tick, link or button. `idleRoleRights` walks queries and operations once per role.

**4. RULE ZERO.** I worked out what `general-blocks.test.ts` compares, from the text of 758b5dce0: headings, addresses and change kinds equal its list both ways. It sees the joined tree. Against 280 the batch adds two headings, six addresses and one change kind (`declareFileImport`).

**5. Tests, controls, shared lists.**
- No test file is deleted, no skip or todo is new. The checks that went have a stronger one or a reason: `role-choices-role` asks each box for its own yes; the State scene of `report-opens` is replaced by a unit check that State cannot be hidden.
- Controls: 8,394 pairs of text read. Every one with its file in `apps`, `packages`, `db`, `test` or `scripts` finds its text exactly once, and none changes nothing. Only `BATCH-262` has one fewer, from 279's STAGE-BILLS-1 (45cdd79a7). The controls that moved (ROLE-PDF-1, ROLE-SEND-1, PAPERS-LINKED-1, LINK-SET-LATER-S3) take away the same guard in its new text.
- Shards: 833 in the files' tags, `ci.yml`, `package.json` and `run-matrix.sh`, none lost or doubled. Six new tables, all by tenant. Company B's `prompt` and `diff` did not move; `targets`, `schema` and `words` did, as the pieces say. Readers: pages 261 and 262, operations 268, 270 to 273.

**6. Real sign-in.** `takeOffFiles`, `roleMonthPrepare` and `roleSends` wait for a named ruling each. `declareFileImport` waits for its own review. The fee with its time and line accounts are closed parts. No list opens anything by itself.

## Filed
1. **The record is not finished:** `@@TASKS@@` and `@@NUMBERS@@` stand in it. ROLE-SEND-1's own record still says BUILDING, with controls and gates RUNNING, though its lane is joined.
2. **RULE ZERO, not named in "Debt to replace" (words only):**
   - the page **"Import ... from a file"** (`file-import-page.ts`: matching of columns, check, result, "Brought in before"). The record names only the small panel "Brought in from a file". HAND-MADE-SCREENS.md takes the page for the general block that IMPORT-BOOKS-1 widens; say that;
   - the **list of records behind a figure** on a report page (REPORT-OPENS-1, `data-report-records`);
   - smaller, on pages that stand: "Several numbers" on a line (NUMBERS-MANY-1), "Choose the account first" (BILL-ACCOUNT-1), the amount of now on an approval (APPROVED-AMOUNT-1);
   - "Not yours to open" (CLOSED-WORDS-1) is the platform's refusal page, not a screen.
3. **The list of BLOCKS-ONLY-1:** the two new headings and six new addresses stand among the old ones, not under `general`, which is empty; the list was taken from this tree. Say in one line which are general.
4. **The import's offers** (`fileImportOffers`) read the paper templates again for each of a company's own types, only to fill the form and the assistant's list, not in compile. One read would do.
5. **Comments:** the one of BILL-AT-CAP-1 in `pricing-window-words.ts` stands above FEE-AT-28-1's constant since the join; two in `surface-runtime.ts` (before `paperOf` and before `notYours`) stand above another function too.
6. **For the owner's list, as the record files it:** a role that sees items by the tick alone cannot change a link whose rule reads the item. Too much is refused, nothing is told or saved.
7. The branch has two newer commits (794d3900f, 6902ef33b), tests and helpers only by their file list; not read here.
