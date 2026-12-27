# CODE-READ-1 — a company's own query: code that looks up data and gives rows to every block

Status: BUILDING
CI tier: pending full
Branch `packet/CODE-READ-1` from `packet/BATCH-281` 8bd1e88282. Decision: ADR-0096. No new role, permission, grant or migration.
**RULE ZERO, the test.** Which blocks make this? The logic block (`saveLogicBlock`), widened to say what it reads; its rows are one more entry of `engine-sources.ts`. Can a company build the same in Customize without us? Yes: in the calculation form or with the assistant. No page is made here.

## What exists
- The block, its limits and its check: `canonical-model/src/logic-block.ts` (200 rows, 128 KB in, 64 KB out). The isolate, without any host call, run twice and compared: `logic-block-isolate-worker.ts`, `logic-block-runtime.ts:evaluateCompiledLogicBlock`. Examples at drafting, approval and release: `logic-block-verification.ts`, `releaseLogicBlockIssues`.
- Reading as a person: `SemanticQueryGateway.invoke` (rights, own records only, hidden fields, companies), a whole set in one statement or a refusal (`outputMode: 'export'`), one snapshot (`withReadSnapshot`). Reports: `invokeGrouped`.
- The catalogue: SMART-LIST-1 `bbedd49c96`, merged at d3781a8c24. BOOKS-REPORT-1 reads it in reports.

## Blocks that exist near this one
| Block | What happens | Why |
|---|---|---|
| Logic block | widened (`looksUp`) | same code, examples, sandbox, form, versions and approval; only where its input comes from is new |
| Company rule | left | answers yes or no at a press; it may use the contract later |
| Workflow body | left | CODE-FLOW-1 calls the same reading function |
| Report, list, record part | left, they read the result | a query is a source to them, not another kind of report |
| `removeCompanyRule` | widened | it also takes a query off; no second member |

## The contract: read BEFOREHAND, no host call (`canonical-model/src/company-code.ts`)
`looksUp` names each read: a record type's list (its lines are a list too), the columns, what narrows it, and the input it fills. Order, always: take a place, open a snapshot, read as the reader, close it, run the program with no connection held, check, hand on. Chosen over a host call `read` because (a) the sandbox keeps NO exit; (b) an approver reads the full list of what is read; (c) the same input gives the same output, so the run-twice check and the examples stay true; (d) no connection or lock is held while tenant code runs. Price: a read cannot depend on what the program found.
Other inputs are QUESTIONS with a starting value, the company's own day among them; a record is always asked. The answer is one list of typed columns and an envelope: complete, the instant, the company and its day, the reader, what it rested on, the program's digest. The file's head holds who the reader is and the seven promises. One run answers for one company; several: one run each, all or none.

## Security read of 25a459cc7: REVISE, `origin/claude/review-CODE-READ-1` 1736297c6. Every cure is taken as written
| Point | What is built | Slice |
|---|---|---|
| 1 own records only | the query stops, unless the read says `onlyOwn`, which is then said above every use; `role-reads.ts` rules on `looksUp` | 3 |
| 2 all that is named counts | columns, narrowing, order, links, for all rows or one: one closed reason, one sentence | 2, 3 |
| 3 who the reader is | table in the contract; the reading function refuses everybody but a person who asks | 2, 3 |
| 4 real rows, examples | ten rows of the person who looks, stored nowhere; the model is told "10 rows came"; a record's ID anywhere in a query is refused | 1, 4, 5 |
| 5 no connection while it runs | `prepare` before the block's snapshot; SMART-LIST-1 builds that step | 2, 3 |
| 6 limits | measured, in the contract; places by turns, one ceiling of 576 MB over calculations, rules and queries; one run a question a page | 1, 2 |
| 7 query on a query | refused; what it rests on is worked out by the platform; one walk of the design for all queries; a broken one goes idle alone | 1, 2 |
| 8 money and stock | `uses` beside `looksUp` refused; the platform writes what a record is called and what a row is; twice the same refused | 1, 2 |
| 9 the process without logins | ADR-0096 has the condition; all kinds run through one `runCompanyCode`; not on the signed-in server | 2 |
| 9a to 9g | answer kinds, handed rows, values, handles, envelope, kept answers, a limit is an answer | 1 |

## Doors that change
`logic-block.ts` (`looksUp`), `company-query.ts` (new: the declaration as a source), `company-query-run.ts` (new: read, run, check), the isolate's limits by kind, `saveLogicBlock` apply, approver's words, form, assistant's guidance, `removeCompanyRule`. Stays closed in the real sign-in: `saveLogicBlock` is in `STAFF_KINDS_NEVER_OPENED`. A design without `looksUp` keeps its bytes.

## Slices
1. contract(COMPANY-CODE), then its second text after the read. 2. The declaration as a source, the design checks, running and checking (pure, with a reading door handed in). 3. Reading through the gateway; roles; PostgreSQL proof on a made-up type, two trades. 4. Customize: form, words, taking off, ten real rows. 5. Assistant. 6. Engines' sources and reports as reads; SMART-LIST-1's `conditions` as what narrows a read; the source in lists.

## Figures by hand
Three loaders, idle 25, 12 and 40 days; two refused requests: 2 rows (40 and 25). A person who may not see one shop: 1 row, and nothing says there was another. Rows over the limit: refused in words.

## Open, for others
1. SMART-LIST-1: the step `prepare`, and a source that declares questions with starting values. Until then a query with a question that starts empty cannot stand in a list, and says so. 2. The process without logins (slice 3 of COMPANY-RULES-1): `runCompanyCode` is its one place. Until it exists no customer's program runs on the signed-in server.
