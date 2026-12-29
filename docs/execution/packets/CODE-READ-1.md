# CODE-READ-1 — a company's own query: code that looks up data and gives rows to every block

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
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

## Security read of the design (25a459cc7: REVISE, `claude/review-CODE-READ-1` 1736297c6)
Nine points and 9a to 9g, every cure taken as written: own records only, all that is named counts, who the reader is, real rows and examples, no connection while it runs, limits and places, no query on a query, no price or act from a value, not on the signed-in server.

## Code review of 4b80e5a7d (REVISE, `claude/review-CODE-READ-1-code` 5894208d8), round 1
| Point | Cure | Proof |
|---|---|---|
| 1 a part read as the whole | the mark (whose program, as at, "only from the records that are your own") goes with the rows into every list, tab page, tile, card, first page and CSV heading | Ben's list has it, Ana's not (`-own`); page, tile, card, file (`-screen`) |
| 2 a hidden currency, unit or name beside a readable column | one function, `engineRestsOf`, for the plan and for the question about rights | two engines' columns, `notShown` (PostgreSQL); control `-handed-on` |
| 3 a query could stop an upgrade or a release | `givesWay` in `company-code.ts`, the ONE place: CODE-SCREEN-1 adds its parts to `GIVES_WAY_PARTS` and drops its own two lines; Customize says "Idle" | an upgrade that takes the field away; a failing example (`-design`) |
| Filed 1, 3, 6; half of 5 | the list's 5 s begin after the query's answer; the composition says yes; the comment; a link that only narrows is looked at per record | an engine of 5.2 s (red without it); `-who` |
| 9a, 9b | their own tests | `company-code.test.ts` |

Round 2: ACCEPT at 6bf116ab4 (`claude/review-CODE-READ-1-delta` 4a9c716c6). Its small points are done: a program with `uses` never gives way; a query's name has no quotation mark or line break; "Recent documents" and "Due this week" keep the mark, also when they are empty.

## Doors that changed
`logic-block.ts` (`looksUp`), `company-code.ts` (contract), `company-query.ts` (a query against a design; its source), `company-query-run.ts` (place, read, run, check), `company-query-read.ts` and `company-query-engines.ts` (the reads), `company-query-source.ts` (`prepare`), `logic-block-runtime.ts` (`runCompanyCode`, limits by kind, one ceiling), `role-reads.ts`, `saveLogicBlock` and `removeCompanyRule`, approver's words, form, assistant. A design without `looksUp` keeps its bytes. `saveLogicBlock` stays in `STAFF_KINDS_NEVER_OPENED`.

## Slices
1. contract(COMPANY-CODE), then its second text after the read. 2. The declaration as a source, the design checks, running and checking (pure, with a reading door handed in). 3. Reading through the gateway; roles; PostgreSQL proof on a made-up type, two trades. 4. Customize: form, words, taking off, ten real rows. 5. Assistant. 6. Engines' sources and figures as reads; the query's rows in ordinary lists (`prepare`). All built. NOT built, refused in words: a report as a read, and `conditions` as what narrows one (below).

## Figures by hand
Three loaders, idle 25, 12 and 40 days; two refused requests: 2 rows (40 and 25). A person who may not see one shop: 1 row, and nothing says there was another. Rows over the limit: refused in words.

## Controls (`test/evidence/CODE-READ-1.expected-red.json`)
`company-query-hidden-field`, `-own-records` (PostgreSQL); `-handed-on`, `-robot-answered`, `-beside-logins`, `-forged-record`, `-record-id-travels`, `-sets-a-price` (unit). All eight run red for the reason they name and restored, on 3823d77c25.

## Gates (lane)
On 3823d77c25, and the typecheck and all that touches the two lines changed after it on 8b9395f56a: full typecheck clean; eslint and prettier clean on what I touched; `regen-shared --check` current. PostgreSQL 4 files, 12 of 12 (`company-query`, `-own`, `-clicks`, `logic-block-customize`). Unit, 55 files near what I changed: 1,039 of 1,041. `surface-data-binding` (integration) 174 of 174. Architecture, all 49 files: 448 of 453.
Red, none of them from this packet:
- On SMART-LIST-1's 2ddd588d78 as well: the assistant's first step is 16,518 B, limit 16,384 (16,596 there; my line became shorter); `staff-review-kinds` for `saveListView` (their adda9f3c04 cures it); `test:unit:core:N` starts PostgreSQL through `role-papers.test.ts` and takes a shared lock; the lease test cannot fail as root.
- From their contract, seen here: two refusal codes without a sentence; five language kinds without a decision; 19 older controls that name migration 0372 where 0378 now stands.

**Not verified:** CI. The 14 architecture tests that need a real Docker or the matrix lock (left out here by name). A real model writing a query: only a scripted one. The signed-in server: closed there.

**At the join** with SMART-LIST-1 (6bef623dac was tried at 4b80e5a7db, not pushed: `company-query.test.ts` 9 of 9, the scoped typecheck clean; not tried again since): `personOf` has moved, so `company-query-engines.ts` takes it from `engine-read-common.js` and my copy goes; `line-host.test.ts` as theirs; my mark stands beside their "Worked out for" and `note`; the derived files by `regen-shared`; two digests of `company-rule-pins.json` (`schema`, `words`) are pinned again.

## Test it yourself
```
node --import tsx --test test/unit/company-code.test.ts test/unit/company-query*.test.ts
PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/company-query.test.ts
```
In plain terms, in the demo: Customize, "Set up a calculation", or describe the question to the assistant. Say what it looks up, press "Try it with your records": your first ten rows, kept nowhere. Draft, read what it reads in words, approve, activate. Under "Your calculations and queries": Open, Copy, Take off. A person who may not see a field it reads gets one sentence and no rows.

## Not built, and why
- **A report as a read**, and **`conditions` as what narrows a read**: refused in words, or not offered. A program can filter and add up by itself today, within 2,000 rows a list.
- **A list or report made over a query by clicking**: the ordinary list shows, sorts, counts and adds up its rows (proved), but the form that chooses a source for a list is SMART-LIST-1's slice 3.
- **The assistant's own answer about rows**: it is told nothing of them, not even how many.

## Open, for others
0. Not taken from the filed points: 4 (the list block says the words of `CompanyQueryRefusal`: SMART-LIST-1), 5b (whether a stored link leads nowhere is asked for everybody: the shared list engine), 7 (a sum of days), 8, 9, 10, 11. The staff worker must prove queries itself before `saveLogicBlock` is ever opened there.
1. SMART-LIST-1. (a) `engine-rests.ts` refuses every type all companies share (`authorizeOwnOrWholeType` wants a list of one company): a query that links to a contact or an item has rows when it is tried or asked, and none in a list. It fails closed. (b) `prepare` can only say "too many": a page should say the words of `CompanyQueryRefusal`. (c) A source that declares questions. (d) `SOURCE_LIST_CHANGED` and `SOURCE_LIST_TOO_MANY` have no sentence yet (`refusal-words.test.ts` is red for these two), and five kinds of `surfaces[].list` no coverage decision.
2. The process without logins (slice 3 of COMPANY-RULES-1): `runCompanyCode` is its one place. Until then a query answers in the demo and says so on the signed-in server. A release that holds a query runs its examples when it is checked, as calculations do: the same process owes that too.
