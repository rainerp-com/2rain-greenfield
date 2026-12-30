# BOOKS-READ-1: what the assistant reads is whole

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request

Branch `packet/BOOKS-READ-1` from `packet/BOOKS-HANDS-1`; merged: `packet/BOOKS-ASK-1` 1573646655 (CODE FINAL AGAIN) and `packet/BOOKS-HANDS-1` e012b682fb (CODE FINAL AGAIN, accepted; since 8920fabe32 only its record and two controls). Design read: `claude/review-BOOKS-READ-1-design`; its four musts and seven rulings are built. No migration, no grant, no block, no page. A company adds nothing for this and sees nothing new.

**RULE ZERO.** Which blocks make this? None is new: the five tools of the assistant read the same lists and reports as a person. Each rule goes by the kind of answer, never by a type, a page or the books. The proof stands on barges, harbours, punts and piers, which only the tests make.

## For the owner
The assistant is told the names of linked records that the person sees on that list, and never more; and of a posted journal its number in the books, if the person may read the books. No new table, login or right, and no new function in the database: the number is read through `ledger_source_days` and `ledger_source_lines`, which are there, by the login that reads them today.

## What changed
| | Before | Now |
|---|---|---|
| A list too big for one answer | cut after its next mark was made: 56 of 62 invoices | the list is asked again for the rows that fit; the mark stands right behind the last one; `given` says "26 to 39 of 62" |
| A mark | a plain number, or the list's own | one kind for every list, search, source, report and contract: the place, and a check over the question and the rows before it. A row that came, went or changed: "begin again" |
| The ledger and the statements | 56,685 letters, each figure twice, the mark out of reach | in the shape of every report: `reads`, `rows` with their figures and currency, `behind`, `given`, `nextCursor` |
| Time and account of a report | dropped without a word beside `recordId` | taken by the words of the report's own form; what it does not know is refused with that form |
| A word nobody knows | `notUsed`, beside an answer to another question | refused, in every kind of query; `notUsed` stays for `selection` |
| A view that goes by a day, by what is open or by a figure | listed every record | the rows of its page; by what the person may not see: refused |
| Whose paper it is | read and thrown away | `links`: ID and name of each linked record, on lists and on the lines of a record |
| What is kept from this person | left out | `keptBack`, by name of the field, never the value; "only their own records" where that holds |
| A wrong shape | "queryId is required" | the same, with a right example made from the operation or query; it stands in the contract too |
| A search at its limit | "100", as if that were all | "of at least 100, there may be more" |
| The number of a posted journal (second sitting) | not said, and not to be found | `entryNumber`, in the answer of the post and in the journal's own read |
| A plan too long for one answer (second sitting) | cut, its ID gone, it could not be run | its ID, its yes, what is next and what each step does stand whole; only details go, and `shortened` names them. The same for its carrying out and reading back |

- **Too big alone:** a row is refused by name, with its largest fields and the cursor that goes on behind it.
- **The names** count in what a colleague may not see (`used`), stand under their own field so that the black list of the proof finds them, and are told later only to who may read that record then.
- **The ledger in the proof:** then and now, line by line; only for who may read the books today, and the lists it names.

## First step of the assistant
System prompt 4,600 letters, before and after. Tools 5,181, now 5,180; with jobs over many records 7,503, now 7,502.

## Limits
- How many lines the ledger has is said as "more than 50" until its last page: the number needs a migration.
- A mark holds the rows before it, so each further page of a list reads those again, their IDs in portions of 2,000. Not measured on 10,000 records.
- "Now" of a ledger figure reads at most 40 pages (2,000 lines); of a longer one it says "Cannot be asked again".
- Figures and progress columns of a list come with its saved views, as before; without a view the links and the stored fields.
- An account is asked by its ID, which stands under `behind` in the trial balance and the statements.
- A bank statement as the bank gives it is BANK-LINES-1's.
- `entryNumber` stands by a journal read by itself, not in a list of journals; a read with `selection` leaves it out. It reads the lines of the journal's one day; not measured on a day with very many.

## Done when, and where
- 300 wide records in pages of 1 to 100: `test/agent/business-map.test.ts`; on PostgreSQL with sizes 1 to 100 and a record with 500 lines: `books-read.test.ts`; a ledger with 500 lines: `books-read-report.test.ts`.
- Rows that came and went, for a list, a source, a report and a search: `books-read-moved.test.ts`. Views: `books-read-views.test.ts`. Rights, colleague and proof: `books-read-proof.test.ts`.
- Every operation's example passes the plan's own check: `business-map.test.ts`.
- The number and the long plan: `books-hands.test.ts` (12 journals in one plan; the number beside the ledger's own; a person without the right to the books).

## Controls (`test/evidence/BOOKS-READ-1.expected-red.json`)
`rd1-moved-rows`, `rd1-view-wider`, `rd1-name-later`, `rd1-name-to-colleague`, `rd1-books-for-all`, `rd1-number-to-colleague`: each red for its declared reason, and restored.

## What ran (30 December, full history, e012b682fb merged)
- **Everything the record owed:** 28 PostgreSQL files (`person-ask`, the ledger, `result-report*`, `staff-chat*`, `workflow-consumer`, `customization-world` and the others), `own-result-doors`, the six that had been red for want of history, architecture `preflight`: green. One case of `document-templates` skips itself: it needs `pnpm build`; CI builds.
- **Again, because BOOKS-HANDS-1's code came in after their last run:** the five controls and 39 files that ask the assistant or touch its session: green but for the sandbox, below.
- **After the two points of the second sitting:** `books-hands*`, `books-read*`, `books-ask*`, `books-proof*`, `agent-run-*`, `agent-tasks`, `agent-limits-amount`, `ai-*`, `bulk-agent`, `person-ask`, seven agent and unit files, `general-blocks`, `refusal-words`, the sixth control, both type projects, eslint and prettier on the touched files, `check-expected-red`, `regen-shared --check`: green but for the sandbox.
- **One red, cured in the test:** three cases of `person-ask`. Its made-up model sent `companyIds`, which the host gives itself; that was dropped in silence before and is refused now, so nothing was read and there was nothing to warn a colleague of. The two calls no longer send it; no expectation changed.
- **One red by chance, cured in the test:** `books-read`, whose it is. Its search finds 18 wide records and one answer holds 12 or 13, in an order that follows random IDs, so Barge 17 stood at times in the second. The test reads to the end now; green twice.
- **Red in this sandbox only:** three cases of `dependency-boundaries` and one of `repository-hygiene` call `docker ps`, which the stand-in for Docker does not know (`POSTGRES_CONTAINER_GUARD_FAILED: docker ps failed`). CI has Docker; they are not known green here.
- **Not run after the two points:** the 28 files and `preflight`, for those lines are not in their way; the full CI run covers them.

## Notes for whoever joins
- `books-ask` and `books-ask-rights`: three expectations follow the ruling on unknown words. `books-hands-walk`: 16 acts stay with a person, because BOOKS-ASK-1 added "Take it back".
- Two refusals of BOOKS-ASK-1's migration had no sentence (`agent.noProof`, `agent.proofKept`), which turned `refusal-words` red; both have one now.

## Test it yourself
In a company with more than 25 invoices ask: "How many invoices do we have, and what do they add up to?" and hold it against the list. Then: "Show me the bank account in the ledger for May", and "Whose are the five oldest open invoices?"
