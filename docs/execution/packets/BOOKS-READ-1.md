# BOOKS-READ-1: what the assistant reads is whole

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request

Branch `packet/BOOKS-READ-1` from `packet/BOOKS-HANDS-1`; merged: `packet/BOOKS-ASK-1` 3c77403a71 (accepted) and `packet/BOOKS-HANDS-1` e012b682fb (CODE FINAL AGAIN, accepted; since 8920fabe32 only its record and two controls). Design read: `claude/review-BOOKS-READ-1-design`; its four musts and seven rulings are built; the ruling that an example needs the same right as the contract held at first for the contracts only, and since the code read for refusals too. Code read: `claude/review-BOOKS-READ-1-code`, ACCEPT at 78e6e2d89b, no musts; its shoulds 1, 2, 3 and 5 and the two missing tests are built, should 4 is measured. No migration, no grant, no block, no page. A company adds nothing for this and sees nothing new.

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
| A wrong shape | "queryId is required" | the same, with a right example made from the operation or query; it stands in the contract too. Who may not use that operation or query is told "denied", and nothing of its shape |
| A search at its limit | "100", as if that were all | "of at least 100, there may be more" |
| The number of a posted journal (second sitting) | not said, and not to be found | `entryNumber`, in the answer of the post and in the journal's own read |
| A plan too long for one answer (second sitting) | cut, its ID gone, it could not be run | its ID, its yes, what is next and what each step does stand whole; only details go, and `shortened` names them. The same for its carrying out and reading back. Too long even without its details: refused before anybody is asked, "make two plans" |

- **A mark** takes the same words in another order for the same question. **The number** of a journal that cannot be read just now is missing; the journal is told.
- **Too big alone:** a row is refused by name, with its largest fields and the cursor that goes on behind it.
- **The names** count in what a colleague may not see (`used`), stand under their own field so that the black list of the proof finds them, and are told later only to who may read that record then.
- **The ledger in the proof:** then and now, line by line; only for who may read the books today, and the lists it names.

## First step of the assistant
System prompt 4,600 letters, before and after. Tools 5,181, now 5,180; with jobs over many records 7,503, now 7,502.

## Limits
- How many lines the ledger has is said as "more than 50" until its last page: the number needs a migration.
- A mark holds the rows before it, so each further page of a list reads those again, whole rows in portions of 2,000. **Measured once on 10,000 wide records** (this sandbox, 4 cores): names alone, 100 a page: 100 pages, each row once, 24.5 s; one page takes 0.07 s at the start, 0.15 s behind 2,000 rows, 0.29 s behind 5,000 and 0.30 s behind 9,900. Whole rows (14 to 15 a page): 0.32 s behind 4,000; stopped by the measurement after 60 s and 283 pages. A page stays far below the time of one answer of the model, so the check reads whole rows as before.
- The single rows of a source (`rows`) end at the source's own bound: of those 10,000 they were refused in words ("too much") after about 2,300. The list itself goes on to the end.
- The start of the finder (`context`) and a page of its search are not fitted (should 6): with several hundred record types they say "ask for less".
- "Now" of a ledger figure reads at most 40 pages (2,000 lines); of a longer one it says "Cannot be asked again".
- Figures and progress columns of a list come with its saved views, as before; without a view the links and the stored fields.
- An account is asked by its ID, which stands under `behind` in the trial balance and the statements.
- A bank statement as the bank gives it is BANK-LINES-1's.
- `entryNumber` stands by a journal read by itself, not in a list of journals; a read with `selection` leaves it out. It reads the lines of the journal's one day; not measured on a day with very many.

## Done when, and where
- 300 wide records in pages of 1 to 100: `test/agent/business-map.test.ts`; on PostgreSQL with sizes 1 to 100 and a record with 500 lines: `books-read.test.ts`; a ledger with 500 lines: `books-read-report.test.ts`.
- Rows that came and went, for a list, a source, a report and a search: `books-read-moved.test.ts`. Views: `books-read-views.test.ts`. Rights, colleague and proof: `books-read-proof.test.ts`.
- A row that changed, for the same five reads: `books-read-moved.test.ts`. The mark of one person sent by another, the same words in another order, and no example without the right (one list and one operation of the made-up barges): `books-read.test.ts`. A number that cannot be read, and a plan too long without its details: `books-hands.test.ts`.
- Every operation's example passes the plan's own check: `business-map.test.ts`.
- The number and the long plan: `books-hands.test.ts` (12 journals in one plan; the number beside the ledger's own; a person without the right to the books).

## Controls (`test/evidence/BOOKS-READ-1.expected-red.json`)
`rd1-moved-rows`, `rd1-view-wider`, `rd1-name-later`, `rd1-name-to-colleague`, `rd1-books-for-all`, `rd1-number-to-colleague`, `rd1-example-without-right`: each red for its declared reason, and restored.

## What ran after the code read (30 December, 3c77403a71 merged)
- **Together:** `books-proof` (13 cases), `books-read-proof` (4) and `source-ask`: green. Then `books-read` (12), `books-read-moved`, `books-hands` and 30 more PostgreSQL files that ask the assistant (the other `books-*`, `agent-*`, `ai-*`, `staff-chat*`, `staff-assistant*`, `bulk-agent`, `person-ask`, `own-result-doors`, `document-sends`, `money-asks-void` and others), and the agent and unit files: green, none skipped.
- **Controls:** `rd1-example-without-right`, `rd1-moved-rows` and `rd1-number-to-colleague` red as declared and restored; the other four not run again, their lines and tests are as they were.
- **`preflight`:** 18 steps green; its last, `lock-observability`, is NOT green in this sandbox: one case fails ("the matrix refuses to run when it cannot record its lease") and the file did not end in the time given. The same on f4cbe0adbc, before this work, which touches nothing of it; CI has to show it. Two reds in it came with earlier pieces and were cured by a name and a type alone, no behaviour: `namedRecords` in `assistant-endpoint.ts` had no type of its own, which stopped the build; `priceListCurrencies` (BOOKS-HANDS-1) is `lookedUpPriceCurrencies` now, for it reads the design and no price list by name.
- **Not run:** the full run, which is GitHub's.

## What ran before it (30 December, e012b682fb merged)
- **Everything the record owed:** 28 PostgreSQL files (`person-ask`, the ledger, `result-report*`, `staff-chat*`, `workflow-consumer`, `customization-world` and the others), `own-result-doors`, the six that had been red for want of history, architecture `preflight`: green. One case of `document-templates` skips itself: it needs `pnpm build`; CI builds.
- **Again, because BOOKS-HANDS-1's code came in after their last run:** the five controls and 39 files that ask the assistant or touch its session: green but for the sandbox, below.
- **After the two points of the second sitting:** `books-hands*`, `books-read*`, `books-ask*`, `books-proof*`, `agent-run-*`, `agent-tasks`, `agent-limits-amount`, `ai-*`, `bulk-agent`, `person-ask`, seven agent and unit files, `general-blocks`, `refusal-words`, the sixth control, both type projects, eslint and prettier on the touched files, `check-expected-red`, `regen-shared --check`: green but for the sandbox.
- **One red, cured in the test:** three cases of `person-ask`. Its made-up model sent `companyIds`, which the host gives itself; that was dropped in silence before and is refused now, so nothing was read and there was nothing to warn a colleague of. The two calls no longer send it; no expectation changed.
- **One red by chance, cured in the test:** `books-read`, whose it is. Its search finds 18 wide records and one answer holds 12 or 13, in an order that follows random IDs, so Barge 17 stood at times in the second. The test reads to the end now; green twice.
- **Red in this sandbox only:** three cases of `dependency-boundaries` and one of `repository-hygiene` call `docker ps`, which the stand-in for Docker does not know (`POSTGRES_CONTAINER_GUARD_FAILED: docker ps failed`). CI has Docker; they are not known green here.

## Notes for whoever joins
- BOOKS-ASK-1 joined without a clash in the text, but the type check stopped: `seesOnce` in `agent-trail-read.ts` lost its `asks`. One type is widened there; `books-proof` ("The report was changed since") is green.
- `books-ask` and `books-ask-rights`: three expectations follow the ruling on unknown words. `books-hands-walk`: 16 acts stay with a person, because BOOKS-ASK-1 added "Take it back".
- Two refusals of BOOKS-ASK-1's migration had no sentence (`agent.noProof`, `agent.proofKept`), which turned `refusal-words` red; both have one now.

## Test it yourself
In a company with more than 25 invoices ask: "How many invoices do we have, and what do they add up to?" and hold it against the list. Then: "Show me the bank account in the ledger for May", and "Whose are the five oldest open invoices?"
