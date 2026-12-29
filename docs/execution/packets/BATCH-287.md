# BATCH-287 — three finished pieces: names, hidden costs, income and costs when paid

Status: BUILT (gates green in lane; the full run is GitHub's)
CI tier: pull request
Branch `packet/BATCH-287` from `packet/BATCH-286` 540246786; 286 at 0d9effdda, its reds cured, is merged (main 5d5a975dd is in it). Join read: ACCEPT at fa97730fc (`claude/review-BATCH-287-join`), its four points are done. Integrator lane: no new feature. Critical: rights, costs, money, one migration. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens what exists (its own record says how); the join adds no page, block or right.
**Grants, exactly two** (the owner's yes of 28 December 2026): `north_star_internal.ledger_cash_lines` and `ledger_cash_steps`, both only read, to `north_star_module_runtime` alone, PUBLIC nothing (`when-paid-ways.test.ts`).
## Pieces, and what each means for the owner
| Piece | Taken at | Migration, reader | In plain words |
|---|---|---|---|
| OWN-NAMES-1 | `831fc2ab9` | none | Somebody whose role sees only their own records is no longer told the name or stage of somebody else's in a refusal. They read that something they cannot see stands in the way. |
| COST-FOLLOW-1 | `2728ffd23` | none | A cost, or a price agreed with one customer, stays hidden wherever a step, a button or a form copies it. Who may not see it reads "not shown to you" there too. |
| CASH-BASIS-1 | `5c0960e02` | 0404, page 292 | A ready report tells income and costs by when they were paid, and a second one why that differs from the books. A company changes, copies and takes off both. |
## The 27 new steps of batch 286, each read before it got its reason (`design-writes.test.ts`)
The review counted 28: these and the section `recordCodes`. **One copies amounts, `fillLines`, and it is followed.** No other copies a cost or an agreed price.
| Step | What it writes, into which field |
|---|---|
| `fillLines` | FOLLOWED: it presses a line fill; quantities and amounts of the fill are on the list (`lineFills`) |
| `clockInNamed` | on the list: the typed words and the link of the work a clock starts on (`timeClock.named`) |
| `mergeDuplicate` | archives one record; its stock moves at its own cost in the stock engine; no field is filled |
| `turnBack` | the opposite entry in the ledger; no field of a record |
| `moveMoney` | a journal of two lines: accounts, amount, day and words that the person types |
| `writeOff` | a credit note: the typed reason, day and account, and what is left to pay of the invoice (what was charged, never what it cost) |
| `changeLink` | the chosen link; what follows from it are starting values, which `resolvedValues` tells apart |
| `approveRequest` | the change that was asked for and typed; the steps of an action it lets through are on the list |
| `countLine` | opens the form: the scanned thing and one more of it; what the form fills in is on the list |
| `fillInTime` | the answer, kept with the clocked time, never on the record |
| `putBreakBack` | the break of a clocked time counts again; no field |
| `approveHours` | the approval of a period; no field |
| `takeHoursBack` | takes that approval back; no field |
| `markSent` | the engine's own row: day, way, to whom, as typed |
| `takeBackSent` | the reason, in the same row |
| `dateLot` | the day of a lot, in the stock engine |
| `allowExpiredLot` | a yes for a lot: how many and why, as typed |
| `addCode` | the typed code, a row of its own |
| `makeCode` | a random code, a row of its own |
| `takeOffCode` | marks that row as taken off |
| `moveCode` | that row off, one on the other record |
| `emailPaper` | sends the paper; no field |
| `sendBackRequest` | a no with its reason, on the request |
| `customerAccess` | nothing: it leads to the sign-in |
| `openLabels` | nothing: it opens a paper |
| `goTo` | nothing: it opens a page |
| `openCamera` | nothing: it opens a window |

`recordCodes` and `declareRecordCodes`: which types take codes. `declareClockAsks`: what a clock asks; its answers stay with the time. **Small 1 of the read is not done:** the parts that write have 4,750 leaves, 513 of them name a field; ruling on each is more than an hour. What 286 added to the language was read leaf by leaf instead: nothing in it writes into a field.
## The join, by meaning
- **OWN-NAMES-1:** the four statements of SOURCES-MORE-1 are on its list. `approval-read`, `paper-read`, `time-read` go through `typedRecords`, which puts "only their own" into each; `standing-open-read` reads papers and journals that post, a type no role can be kept to its own of. **Its small point is cured here:** a type all companies share is asked in every company, as its page asks (`ownRecordsAsOpened`, `role-reads.ts`); test in `own-names`, red without it.
- **CASH-BASIS-1 with BOOKS-GAPS-1.** A journal taken back and money between own accounts came out right as they were. A write-off did not: it showed as income with an equal cost. Now such a settlement does not count on either paper (`ledger_cash_settled`, known by the mark `isWriteOff` goes by). By hand: 100.00 billed, 40.00 paid, 60.00 written off: 40.00 of income, no cost; with 5.00 tax the same; taken back and paid in June: 60.00 in June. In the 300 drawn cases, open and all settled, with journals taken back and an ordinary credit note beside it.
- **Meeting point, who may not see costs:** the income statement goes by the right to the statements alone: it shows the sum of what was sold at cost, also to who may not read bills. The cash report does the same, no wider: names of papers and suppliers are "Not shown to you"; without the statements neither tells a figure (`when-paid-real`).
- **After the join read, new since then:** `new-document-names` (part of `lint`) refused COST-FOLLOW-1's list for naming the tax code. How a line is taxed is read in one place now (`document-tax-schema.ts`: `taxFieldOf`, `taxedBy`), used by `design-writes.ts`, `linked-step.ts` and `open-item.ts`; the meaning is the same. A test database has 512 MB of room instead of 256, by the orchestrator's order (`test/helpers/postgres.ts`); no limit of the program or of a test moved.
- **Files whose text is neither side's, read them first:** `0404_when_paid.sql` (point 2), `role-reads.ts`, `module-runtime-interpreter.ts` (two calls), `books-sources.ts` (one label), `ai-draft-kinds.ts` (both sentences of the report), the four of the line before. `company-rule-pins.json`: the old four digests come back when this piece's own lines are taken out.
 **Limit:** an invoice that also bears money for somebody else (no income, no tax), written off: the books lose that part, the profit when paid never says it. An invoice with sales tax cannot be written off by the button today.
## Controls for GitHub
New: `b287-written-off-counts`, `b287-shared-record-named-to-a-stranger`. Of the pieces: the 7 of CASH-BASIS-1; `added-line-tells-no-cost`, `filled-cost-stays-withheld-on-an-invoice`, `ext-agreed-price-copied-by-a-button`, `jg-cost-price-followed-onto-lines`, `start-tells-the-cost-in-a-total`; `own-names-namer-asks-the-type-alone`, `own-names-agreed-tells-the-stage`, `be-booking-named-to-a-stranger`, `facts-many-counted-for-a-stranger`, `going-out-figures-only-to-readers`, `sh-other-company-named`. The 7 of CASH-BASIS-1, both `b287-*` and the two new ones of COST-FOLLOW-1 were red and restored here; the others were not run here. Two of CASH-BASIS-1 declare one new case more.
## What ran, and what did not
- Types (both), production build, `eslint .`, prettier, `new-document-names`, `regen-shared --check`, expected-red validate, application release: clean. Architecture: green but for tests that need a real Docker or a user who is not root (`dependency-boundaries` 17 to 19, `repository-hygiene` 10, `test-lock-observability` 8 and 20).
- PostgreSQL, 0 failed: the 4 `when-paid-*`, the 4 `books-gaps-*`, 11 ledger files, 7 report files, 3 of grants, 4 tax and cost files, and 39 neighbours of the pieces. Unit and integration: the 91 files that touch them. Before 286's cures came in: most of these; after: the `when-paid` cases and real presses, `own-names`, `added-line-costs`, `job-gaps-276`, `open-accounts`, tax, types, build, lint. **Not verified:** the rest of the suite and the browser files (GitHub's); the other controls above. By 286's own times unit part 1 is estimated at 1,913 s, over the 1,900 s aimed for. `source-rights-everywhere` took 739 s beside others (limit 1,200 s for each of its two tests).
## Test it yourself
1. Customize, a list, add a report, "Ready to start from": "Income and costs when paid"; say when goods count, save. Issue an invoice of 100.00 and record 40.00 paid: Income says 40.00. 2. On the invoice press "Write off what is left": the report stays at 40.00 of income and shows no cost.
3. Sign in as somebody whose role sees only their own jobs and finish one that waits for another person's: it says something you cannot see stands in the way, and no name. 4. Sign in without the right to supplier bills, open a record to which an action added a line at cost: the amount reads "not shown to you".
- **Limits of single tests, looked at in full run 52495818653 of batch 286:** `owner-clicks-shop-stock` stood at 95 percent of its own time and went over in the next run (cured in 286; here it also has a job of its own). Four stood at 85 to 87 percent and have more: `batch-277-starter` 1,500 s, `workflow-consumer` and `record-parts-made-up` 1,200 s, `combined-business-publish-set-2` 600 s. These are waits for the set-up of a whole company; no limit of the program or of a speed test moved.
- **CI-ONCE-4 at `868d04e4d` rides along** (checks only; read twice, ACCEPT, `claude/review-CI-ONCE-4-code-2`): a red job is repeated by itself, a slow download has another road, and a push can be asked beforehand what it would run. It changes the checks, so this batch's own first run is whole.
- **The job that repeats single files may take 60 minutes on a small run, was 45:** batch 286's repeat of five files (about 25 minutes of tests) was stopped on a machine half as fast, with nothing red. How many files it may take (1,500 s) stays.
