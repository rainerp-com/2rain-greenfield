# QUERY-FIGURES-1: a company's own query reads a figure that no list shows

Status: CODE FINAL
CI tier: pull request
Branch `packet/QUERY-FIGURES-1` from `c110f6b0bc` (BATCH-296). No migration, function, right, login, table, page, setting or package. Nothing is opened.
**RULE ZERO. Which blocks make this?** A company's own query (sandbox code that only reads) and the shared catalogue of sources and figures. No engine, type or trade is named; proven on a made-up engine of kilns.

## In plain words
A company could write a query on clocked hours, have it approved and see it go live. Then every reading of it ended in an error of the program, until some list of the company happened to show the same hours. Now it answers from the first moment.

## How
`enginesInUse` says which rows and figures of the engines a release uses, and each engine's reader looks for what it is asked among these. It counted lists, pages, workflows, rules, reports and buttons, but not company queries. Now it counts what each query's plan reads: figures, and whole sources too, which had the same gap. An idle query has no plan and counts nothing. A design without a query is not walked.
Nobody may read more by it: the rights are asked at each read, as before. As with a workflow, the assistant now knows a source that a query reads; to whoever may not read it, it names the source and says that it is kept from them, and tells no row and no figure. Found by the read: live queries over open documents and due reminders were told "no rows" in silence; that ends with it.

## Controls (`test/evidence/QUERY-FIGURES-1.expected-red.json`, 2), run red and restored here
`qf1-figure-not-in-use`, `qf1-rows-not-in-use`.

## Gates (this sandbox: PostgreSQL 16, Node 22.22.2)
- Unit: `company-query-design`, `company-query`, `company-query-screen`: 32, none failed.
- PostgreSQL: `workflow-company-query` 5. **On the real case:** `blocks-proof-shop` of packet/BLOCKS-PROOF-1 with this cure put in and its "TODAY WRONG" part taken out: 4, none failed; the query answers 1,180.00 and 50.00 without a list.
- eslint, prettier, both type checks, `regen-shared`: clean. Not run: the whole suites.

## For the joiner
Where BLOCKS-PROOF-1 is in the batch, `test/postgres/blocks-proof-shop.test.ts` goes red, because it asserts the fault. Take out the part from "TODAY WRONG" to `await w.ship([HOURS_LIST]);`, then the import `HOURS_LIST` and the unused `w`.
