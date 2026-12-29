# BOOKS-ASK-1: ask the books, or any list

Status: CODE FINAL
CI tier: pull request

Base: packet/AI-JOIN-1 at 24ca2bebca, merged again at e9552dd16f. The design read is on `claude/review-BOOKS-ASK-1-design`: no must for this piece, its shoulds are built. BOOKS-PROOF-1 has its own page, `BOOKS-PROOF-1.md`.

**A company adds this by** adding a report, or a list or part over what an engine lists, in Customize. **It sees then** answers of its assistant with figures and the way down to the entries. **Without it** the assistant has nothing about that source: not its name, not its columns. Taken off, it is gone from the assistant too.

**RULE ZERO.** Which blocks make this, and can a company build the same? The report block and the lists over the shared catalogue, which a company places itself. The assistant became one more reader of the same catalogue; no new block, page, button or kind of change. Nothing in the code names a list, a type, a trade or the books. The ledger only gave its own source more columns.

## For the owner: everything new, before anything lands
| What | In plain words |
|---|---|
| `ledger_source_lines` (changed function, 0412) | It lists the posted lines of the books. It now also says which shop, place or other mark a line has. It is taken off and made anew, because a function cannot get a column otherwise; the one login that could call it can again, and nobody else. It asks the same rights as before. |

No new table, login, right or kind of change. What the assistant may read is what its person may read in reports today; nothing new opens in the real sign-in but this reading.

## What was widened
- **`erp_query`** also takes a report, a source, or the query of a list whose records are added up: `from`, `through`, `compare`, `by` (a day by month too), `figures`, `conditions`, `line`, `rows`, `day`, `days`, `also`, `chosen`. No sixth tool.
- **One reader:** `source-ask.ts` turns the words into the choices of a report; `runSource` in `source-report-run.ts` is the run of a person's report; the step after it (not too much, rights once more) is one function for both. Reports over the fields of a list go through `invokeGrouped`, as their pages do.
- **Fixed code does the sums:** `source-answer.ts`, exact decimals: difference, share, the largest first, the rest added up in "others". A line taken apart is read beside its report and held against it (`partsMakeTheLineOfTheReport`).
- **The way down:** each row says how to ask for it alone, by columns and IDs; a name somebody typed becomes a mark (`sameAs`), so it never stands among what to do. Single rows say which record opens.
- **Posted lines** have the paper an entry came from, which opens, and one column for each mark the company named.
- **Statements** take their days (`inquiry`), and every kind of query says what it did not use (`notUsed`).
- **A question to a colleague** (ASK-PERSON-1) knows figures of reports and sources: one from there is not sent to who may not read all it was worked out from.

## Limits of an answer, said to the assistant
25 rows, at most 100, and 15,000 letters: what does not fit goes to "others". More than 2,000 rows to sort, 2 MB, 2 seconds for a statement or 5 for all: "too much for one answer", and nothing is told. The map names reports and sources only, at most 8,000 letters; their columns are in the contract.

## What is refused or kept back
| When | What is said |
|---|---|
| no right to what it rests on, or a condition or line that goes by a kept column | kept back, with the reason; no figure |
| one figure or name is kept | "Not shown to you" in its place, its name under `keptBack`; the amounts stay |
| a part is left out | the sentence every report has |
| nobody added it | "no query, report or source of this company has this id" |
| a line of a report that sorts by what stands against its rows (cash flow) | it is read whole; the source is asked instead |
| a share of nothing | none is given; the tool says that shares can pass 100 % and need not add up to 100.0 |

## Done when, and where it is proven
- **30 questions, right to the cent:** `test/postgres/books-ask.test.ts`, on units, shops and kettles, types the test makes, with a scripted model. "Why was steel higher in May?": Weir 1,750.50, Moss 110.25, without a job 99.99, together 1,960.74, as the report.
- **Not added, added, taken off; another company; no right; a mark that is kept; a trap in a name; a long answer:** the same file and `test/postgres/books-ask-rights.test.ts`, through Customize.
- Without a database: `test/unit/source-ask.test.ts`.
- Controls: `ba1-kept-condition`, `ba1-not-added`, `ba1-others-lost`, `ba1-told-on`.

## What ran
On Node 22.24.0 (the machine has no 22.22.2) and PostgreSQL 16. No AI service was called.
- On the merged tree: `books-ask` 33 of 33, `books-ask-rights` 11 of 11, `source-ask` and `source-report` 26 of 26, `cash-flow`, `source-report-books` and `ai-five-together` green; the architecture tests, less those of GitHub and Docker; `regen-shared --check`; `check-expected-red`.
- Before the merge, on the same code of this piece: the four controls red as declared; `source-report-sql`, `-clicks`, `-stock`, `source-rights-everywhere`, `books-gaps-money`, `when-paid-real`, `person-ask`, `agent-limits-amount`, `role-choices-source-report`, `monthly-books-clicks`, the governed read of a Today card and `notice-to-a-person` green.
- The control `br1-void-counts-as-in` now points at migration 0412, where the function is live; red as declared.
- Types: none from this piece. One is in the base: `test/helpers/compiled-by-tsx.ts` line 21, `import.meta` (TS1470). It came with main b4d5630f7b; this lane did not touch it.
- `agent-run-worker` is red on the merged tree, and red in the same places on the base alone (e9552dd16f, this lane not in it): the first is "no limit: an order is made at once, and said". Before the merge it was 25 of 25 here. It belongs to AI-JOIN-1.
- Not run: four tests of the matrix script that need Docker, and the full run, which is GitHub's.

## Decisions, one line each
- Migration 0412, not 0425: the loader refuses a gap, so the number of the brief cannot run here; provisional, it follows the four of AI-JOIN-1.
- "What the assistant may read" is what the company's design holds; a second switch beside it would be an on and off setting.
- A source stays readable while any list, report, part or workflow of the company goes by it.

## Test it yourself (local demo, ten minutes)
1. Customize, a report over "Posted lines of the books", by account. Approve it.
2. In the panel: "What did we spend in May, against April, and why?" Then: "Which entries are behind the largest?"
3. Take the report off in Customize and ask again: it says that no report reads the books.
