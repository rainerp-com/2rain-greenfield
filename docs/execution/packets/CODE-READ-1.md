# CODE-READ-1 — a company's own query: code that looks up data and gives rows to every block

Status: BUILDING
CI tier: pending full
Branch `packet/CODE-READ-1` from `packet/BATCH-281` 8bd1e88282. Decision: ADR-0096. No new role, permission, grant or migration.
**RULE ZERO, the test.** Which blocks make this? The logic block (`saveLogicBlock`), widened to say what it reads; its rows are one more entry of `engine-sources.ts`. Can a company build the same in Customize without us? Yes: in the calculation form or with the assistant. No page is made here.

## What exists
- The block, its limits and its check: `canonical-model/src/logic-block.ts` (200 rows, 128 KB in, 64 KB out). The isolate, without any host call, run twice and compared: `logic-block-isolate-worker.ts`, `logic-block-runtime.ts:evaluateCompiledLogicBlock`. Examples at drafting, approval and release: `logic-block-verification.ts`, `releaseLogicBlockIssues`.
- Reading as a person: `SemanticQueryGateway.invoke` (rights, own records only, hidden fields, companies), a whole set in one statement or a refusal (`outputMode: 'export'`), one snapshot (`withReadSnapshot`). Reports: `invokeGrouped`.
- The catalogue: SMART-LIST-1 `bbedd49c96`, merged here. BOOKS-REPORT-1 reads it in reports.

## Blocks that exist near this one
| Block | What happens | Why |
|---|---|---|
| Logic block | widened (`looksUp`) | same code, examples, sandbox, form, versions and approval; only where its input comes from is new |
| Company rule | left | answers yes or no at a press; it may use the contract later |
| Workflow body | left | CODE-FLOW-1 calls the same reading function |
| Report, list, record part | left, they read the result | a query is a source to them, not another kind of report |
| `removeCompanyRule` | widened | it also takes a query off; no second member |

## The contract: read BEFOREHAND, no host call
`looksUp` names each read: a record type's list (its lines are a list too), a source, or the figures of a report; the columns, what narrows it, and the input it fills. The platform reads them all as the person looking, in one snapshot, closes it, and only then runs the program on plain values. Chosen over a host call `read` because (a) the sandbox keeps NO exit; (b) an approver reads the full list of what is read, and code cannot choose another; (c) the same input gives the same output, so the run-twice check and the examples stay true; (d) no program runs while a connection or lock is held. Price: a read cannot depend on what the program found; a second read may be narrowed by a question, not by a result.
The other inputs are QUESTIONS (day, choice, record, number, text, yes or no) with a starting value, today included: the company's own day, handed in. The result is one list: typed columns (day, text, yes or no, count, quantity with unit, money with currency, record) and the column of the record a row stands for.
One run answers for one company. Several companies: one run for each that the person may read, each with its own day; every row carries its company.

## Threats, and what stops each
| Threat | What stops it |
|---|---|
| Reads more than the person may | every read goes through the gateway as that person; names-only answers are refused; nothing is read by SQL here |
| A hidden field leaks through a figure, a count or an error | a read with a hidden field stops the query BEFORE the program runs: "rests on something not shown to you"; no value, count or name |
| Rows the person may not see are hinted at | they never reach the program; the answer says nothing of them |
| The program makes up a record ID or one of another company | each ID it gives must be among the IDs it was handed, of the declared type; else the whole answer is refused |
| Code calls out, reads the clock, keeps state | the sandbox as it is: no host function, no clock, a fresh isolate, two equal runs |
| Endless, huge, too many rows | limits on rows, bytes, memory, instructions and time; a refusal in words, never a part |
| Text of the program's poses as the platform's | control and direction characters refused in results; readers escape text; the guest's error text is never shown |
| Two reads disagree | one snapshot for all reads of a run |
| One company's answer is given to another person | nothing is kept between two runs |
| Approver sees other code than runs | the stored program must be what the shown code compiles to (exists) |

## Doors that change
`logic-block.ts` (`looksUp`), `company-query.ts` (new: the declaration as a source), `company-query-run.ts` (new: read, run, check), the isolate's limits by kind, `saveLogicBlock` apply, approver's words, form, assistant's guidance, `removeCompanyRule`. Stays closed in the real sign-in: `saveLogicBlock` is in `STAFF_KINDS_NEVER_OPENED`. A design without `looksUp` keeps its bytes.

## Slices
1. contract(COMPANY-CODE). 2. Source declaration, checks, running (pure, with a reader handed in). 3. Reading through the gateway; PostgreSQL proof. 4. Customize: form, words, taking off, ten real rows. 5. Assistant. 6. Sources of engines and figures of reports as reads; `conditions` of SMART-LIST-1 as what narrows a read.

## Figures by hand
Three loaders, idle 25, 12 and 40 days; two refused requests: 2 rows (40 and 25). A person who may not see one shop: 1 row, and nothing says there was another. Rows over the limit: refused in words.

## Asked of the orchestrator (nothing waits)
1. SMART-LIST-1's `EngineReadAt` needs `asPerson`, the gateway's reads for the person and snapshot at hand: its readers "ask for no right", and a query has to be read through the gateway. 2. A source should be able to declare questions with starting values; until then a query stands in a list with its starting values. 3. The SECURITY read of this design: slices 3 to 6 wait for it.
