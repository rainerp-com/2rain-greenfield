# BOOKS-MONTH-1 — A journal that repeats, a payment run, and a cash flow statement

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/BOOKS-MONTH-1` from `packet/BATCH-270` 50bda0f31. Critical by content: money, one migration, the posting kernel's plan. No new role, permission, ledger role, account kind or tax rule; no wider grant.

## Question for the owner (built without it)
**May a journal draft be made with nobody pressing?** ADR-0073 lets a daily run carry out only Generate charges, so no run makes a journal. Until a yes, a month whose day has come stands ready on the page with every line, and one press makes the draft. The database refuses a robot as the maker.

## What a person gets
One change kind, `declareMonthlyBooks`: a part, beside a record type, added or taken off. Reader 228 (227 on its branch). Without it no byte of a release moves and every address of it answers 404.
1. **A journal that repeats.** On a journal: "Repeat this journal", first and last month, day, amounts. "Journals that repeat" (with how many are ready) stands beside the journal drafts. "Make these drafts" makes one draft for each month; a person marks it ready and posts it as ever. "Change or stop" counts from a month on; what a change undoes is read month by month and needs a second yes.
2. **Pay several bills.** Beside a supplier payment type an owner built: open bills, those due first; tick; one page with the total of each supplier and what the books take; one yes. One payment for each supplier and currency, issued and used on its bills. No bank file, nothing is sent.
3. **Cash flow statement.** On the company's page: money in and out by kind, the accounts at the start and the end, and a check that ties the two.

## The figures the tests hold
| What happens | Result |
| --- | --- |
| Rent 2,000.00 on the 1st; two people press at one moment | one draft for each month; the second is told |
| A month is closed | "... is closed. The books are closed through ...": named, not made; reopened, it stands ready again |
| 80.00 becomes 95.50 from the third month, stopped from the fourth | 80, 80, 95.50, nothing after |
| Rent 2,000.00 January to December, stopped from June, then 2,100.00 from April to December | seven months are named, "stopped as it is set up", and nothing is kept before a second yes; the form itself opens with May |
| 2,200.00 agreed from September, then 2,100.00 from April | September to December are named with both sums; the page prints only the months each version still speaks for |
| The same increase; in April only the day is moved to the 5th, from September or from October | four months, or three, are named: 2,200.00 as set up, 2,000.00 with this change; it waits |
| Books start in June 2027, first month January 2025 | 29 months are named in one line; June stands ready |
| Bills 100.00, 50.00 (A) and 25.00 (B) | 150.00 and 25.00; two payments, two entries; bank -175.00, nothing owed |
| A's 50.00 is paid by somebody else before the yes | nothing is made; it is named; 100.00 and 25.00 need a new yes |
| One payment of the run is refused, or the day is closed | none is made; the supplier and the reason are named |
| 30.00 of an 80.00 bill is paid meanwhile | not paid at 80.00; ticked again it is paid 50.00 |
| 1,000.00; in 300.00; out 175.00 and 100.00; 400.00 and 300.00 between own accounts | movement 25.00, end 1,025.00 |
| Rent 100.00 paid with 80.00 and a loan of 20.00 in one entry | -80.00 under "Not sorted: one entry for several kinds", by entry number |
| A payment voided | taken off under suppliers, out |
| A bill of another company is sent with a run, or a payment day after today | refused in words; that bill stays open |

## How
- **Migration 0310** (0304 on its branch). Two tables: what was set up, in versions never changed, and one row for each (journal, month). The row and its draft are one transaction. Five functions for the runtime login; each asks the rights of the journal draft, or the gate of the other statements, again. `ledger_entry_planned` is 0273's text plus one kind of entry: a supplier payment, payable against cash and no other line. ADR-0093 and the kernel note say so.
- **The payment run is every step's own operation**, with the person's rights, its own review and its own confirmation, in `commitConfirmedSteps`. What the person reads is that very press in a rehearsal that is undone; the press compares a digest of every figure. Locks: suppliers' keys, bills and suppliers, a second read, the drafts, then the plan.
- **Cash flow:** money is accounts of kind cash and undeposited funds. An entry's net on them goes to the kind of its other lines when all stand on one side or are of one kind.
- **Reused:** the rule "a month is made once, by looking at what is stored" of repeating bills and its press; not its daily run. `calendar-recurrence.ts` was not needed: a month and a day are two lines, and the database works out the same day itself.

## Reviews
**Round 1, REVISE, repaired:** B1, a change before a stop or a later change undid it in silence (rows above). Also: months before the books start are not "Ready now"; an archived draft reads "Removed"; "Not sorted" says how many are listed; a payment day after today is refused in words; a wrong account in a change says "stop it and set up a new one"; "Not copied" uses labels and names nothing that is kept from this person; after ten years a change still counts; the run says that its payments leave one account; "Suppliers and costs owed".
**Round 2, REVISE, repaired:** B2, a change starting in the month of an agreed increase, or after it, asked nothing. The form now carries the version whose figures it showed; every month where another version stands is asked about. One journal, or a draft a repeat made of it, is set up a second time only with its own yes: `ledger_repeat_put` refuses it, also for two people at one moment. The full run is measured by a test.
**Round 3, ACCEPT, with four small points, done:** the second yes keeps the version the form showed (somebody else's 2,300.00 agreed meanwhile is asked about, not lowered); "while the other one runs" in the words of a second set-up; the figure and the status here; the control of two set-ups at one moment calls the database itself.

## Rights
Repeats: read the drafts and lines, and create both to set up or make. Payment run: create and issue the payment, apply it, read the bills. Cash flow: read the income statement. Who sees only their own records, or not one of the fields, is shown no page rather than a part. In the real sign-in the kind stands on the list "after its own review", and the pages are composed for the local demo only.

## Customer B (`company-rule-pins.json` moved; both texts printed and compared)
Its release, the prompt and the approver's text are the same bytes. New, additions only: two offers, one kind in the schemas, one line of words and the kind's name in the list of `changeSet`. Nothing went or changed.

## Controls (`test/evidence/BOOKS-MONTH-1.expected-red.json`)
22 of its own and the five `planned-*` of LEDGER-ENTRIES-1 (now on 0310): each red for the declared reason and green again. An earlier pass had shown four survivors: that worktree had loaded the code of another one.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
Green: 28 PostgreSQL files (this packet's four, one of them clicked in Chromium, and its neighbours), typecheck, build, boundaries, schema, app release, lint of the changed files, manifests of all controls. All 493 unit and architecture files were run, most of them on the code of round 2 or 3; what the last changes touch was run again. Red, and red on the base too: `customization-ai-draft-slice2` 3, `fixed-asset-depreciation` 8, `learn-tour` 6 (`taxStep`), `part-pairs` 95, `steps-that-stay` 3. Red here for want of Docker or of a user who is not root: `dependency-boundaries` 17 to 19, `repository-hygiene` 9, `test-lock-observability` 8 and 20. `compile-perf-combined` ran out of its 90 s beside other runs and is green alone. `link-set-later` lists the payment run as a new door that gives a confirmation (one yes for the whole run).

## Not verified
The full CI, Docker, the production image, a real sign-in, AI drafts by a real model (none called), and a review of more than one cash account in two currencies.

## Limits and decisions, one line each
- Monthly only. Fields and links an owner added to a journal are not copied; the form names them. "Reverse on" is not repeated, and it says so. Today does not announce a month that is ready; the journal list does. A follow-up.
- Whoever adds another door to `ledger_repeat_put` must bring the second yes of a change along: the page asks it, the database does not.
- A press pays at most 50 bills and 10 payments (measured by a test: 10 payments of 50 bills read in 2.9 s and paid in 2.8 s, of the 15 s allowed). A bill is paid whole: no part payment, no discount.
- A bill type without a due date is listed by its own date, and the page says so. The built-in vendor bill has no books and is not in the run.
- Undoing: a draft is archived with its lines, and its month is not made again; a payment is taken off its bills and voided, one at a time.
- A company's other money, on an account of another kind (a card, a clearing account), is not "money" in the statement; it stands under its account's name. No prior period, no indirect method. Money received less a card fee, and wages less deductions, are "Not sorted": honest, and often a large line.

## For the join
Renumber 0304 (the controls, five `planned-*` of LEDGER-ENTRIES-1 among them, name the file) and reader 227. `db/schema.snapshot.json` on the base was older than its migrations: make it anew. `ledger_repeat_put` has ten parameters. `merge-points-at.test.ts` lacked `changeHistories` on the base; added.

## Test it yourself
1. Local demo, Customize, "Monthly books": add "Journals that repeat". Approve, publish.
2. Open a journal with two lines, "Repeat this journal", from last month, a last month next year. Two months stand ready: make them, and press again: nothing new.
3. Make supplier bills and payments ("Builder"), add "Pay several bills", enter three bills of two suppliers, tick them, read the totals, confirm.
4. Add "Cash flow statement" and open the company: start, plus movement, is the end.
```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOOKS-MONTH-1","base":"50bda0f319dcf60290d2558b9bb4d6e80eda4960","head":"b81616e6b30e352884e479f670b79c1076dfa562","changedPaths":[".github/workflows/ci.yml","apps/api/src/composition-root.ts","apps/web/src/component-registry.ts","apps/web/src/monthly-books.ts","apps/web/src/surface-runtime.ts","db/migrations/0304_monthly_books.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","docs/decisions/ADR-0093-ledger-and-posting-rules.md","docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/BOOKS-MONTH-1.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/monthly-books.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/declare-monthly-books.ts","packages/customization/src/apply/shared.ts","packages/customization/src/change-kinds/declare-monthly-books.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-member.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/cash-flow-read.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/payment-run.ts","packages/postgres-provider/src/repeating-journals.ts","packages/postgres-provider/src/staff-review-kinds.ts","test/agent/build-eval-cases.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/BOOKS-MONTH-1.expected-red.json","test/evidence/LEDGER-ENTRIES-1.expected-red.json","test/fixtures/company-rule-pins.json","test/fixtures/g2/language-conformance/decisions/BOOKS-MONTH-1.json","test/helpers/block-pairs.ts","test/helpers/monthly-books-designs.ts","test/helpers/monthly-books-world.ts","test/helpers/part-pairs-parts.ts","test/helpers/part-pairs.json","test/helpers/reachability-producers.ts","test/helpers/staff-kind-fields.json","test/postgres/cash-flow.test.ts","test/postgres/count-books-costs.test.ts","test/postgres/monthly-books-clicks.test.ts","test/postgres/payment-run.test.ts","test/postgres/repeating-journals.test.ts","test/postgres/role-choices.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/declare-monthly-books-customize.test.ts","test/unit/learn-tour.test.ts","test/unit/line-host.test.ts","test/unit/link-set-later.test.ts","test/unit/merge-points-at.test.ts","test/unit/monthly-books.test.ts"],"symbols":[{"path":"packages/canonical-model/src/monthly-books.ts","name":"repeatMonths"},{"path":"packages/canonical-model/src/monthly-books.ts","name":"undoneMonths"},{"path":"packages/canonical-model/src/monthly-books.ts","name":"spokenVersions"},{"path":"packages/postgres-provider/src/repeating-journals.ts","name":"repeatingJournals"},{"path":"packages/postgres-provider/src/payment-run.ts","name":"paymentRun"},{"path":"packages/postgres-provider/src/cash-flow-read.ts","name":"cashFlowRead"}]}
```
